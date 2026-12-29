import assert from 'node:assert/strict';
import { test } from 'node:test';

const key = 'test-session-key';
const model = 'gemini-3.5-flash-lite';
let page = 0;

function openPage() {
  return import(`../src/lib/gemini-session.ts?page=${++page}`);
}

function installWindow(t, browser) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
}

test('keeps a Gemini key in session storage and removes it immediately', async (t) => {
  const session = new Map();
  installWindow(t, {
    sessionStorage: {
      getItem: name => session.get(name),
      setItem: (name, value) => session.set(name, value),
      removeItem: name => session.delete(name),
    },
    get localStorage() { assert.fail('Gemini must not use localStorage'); },
  });
  const firstPage = await openPage();
  assert.equal(firstPage.saveGeminiSession({ apiKey: key, model }), true);
  const reload = await openPage();
  assert.deepEqual(reload.loadGeminiSession(), { apiKey: key, model });
  assert.equal(reload.saveGeminiSession({ apiKey: '', model }), true);
  assert.equal(session.size, 0);
  assert.deepEqual((await openPage()).loadGeminiSession(), { apiKey: '', model: '' });
});

test('handles blocked or corrupt sessionStorage without another persistent store', async (t) => {
  installWindow(t, {
    sessionStorage: {
      getItem: () => '{corrupt',
      setItem: () => { throw new DOMException('Blocked', 'SecurityError'); },
      removeItem: () => { throw new DOMException('Blocked', 'SecurityError'); },
    },
    get localStorage() { assert.fail('Gemini must not use localStorage'); },
  });
  const { loadGeminiSession, saveGeminiSession } = await openPage();
  assert.deepEqual(loadGeminiSession(), { apiKey: '', model: '' });
  assert.equal(saveGeminiSession({ apiKey: key, model }), false);
  assert.deepEqual(loadGeminiSession(), { apiKey: key, model });
  assert.equal(saveGeminiSession({ apiKey: '', model }), false);
  assert.deepEqual(loadGeminiSession(), { apiKey: '', model: '' });
});

test('sends a Gemini key only as an HTTPS header and rejects redirects', async () => {
  const { geminiQueryOptions } = await openPage();
  const pageUrl = 'https://app.example.test';
  assert.deepEqual(geminiQueryOptions({ apiKey: key, model }, 'https://api.example.test/query', pageUrl), {
    headers: { 'X-Gemini-Api-Key': key },
    fields: { gemini_model: model },
    redirect: 'error',
  });
  assert.deepEqual(geminiQueryOptions({ apiKey: key, model: '' }, '/query', pageUrl).fields, {});
  assert.deepEqual(geminiQueryOptions({ apiKey: '', model }, 'http://localhost/query', 'http://localhost'), {
    headers: {}, fields: {}, redirect: undefined,
  });
  const withoutKey = { headers: {}, fields: {}, redirect: undefined };
  assert.deepEqual(geminiQueryOptions({ apiKey: key, model }, 'http://api.example.test/query', pageUrl), withoutKey);
  assert.deepEqual(geminiQueryOptions({ apiKey: key, model }, 'http://localhost:8000/query', 'http://localhost:5173'), withoutKey);
  assert.deepEqual(geminiQueryOptions({ apiKey: key, model }, 'https://api.example.test/query', 'http://app.example.test'), withoutKey);
  assert.equal(geminiQueryOptions({ apiKey: key, model }, 'https://localhost:8000/query', 'http://localhost:5173')
    .headers['X-Gemini-Api-Key'], key);
});

test('allows entering a key on HTTPS and localhost, independently of the API URL', async () => {
  const { canEditGeminiKey } = await openPage();
  assert.equal(canEditGeminiKey('https://app.example.test'), true);
  assert.equal(canEditGeminiKey('http://localhost:5173/workspace'), true);
  assert.equal(canEditGeminiKey('http://127.0.0.1:5173/workspace'), true);
  assert.equal(canEditGeminiKey('http://[::1]:5173/workspace'), true);
  assert.equal(canEditGeminiKey('http://localhost.example.test'), false);
  assert.equal(canEditGeminiKey('not a URL'), false);
});
