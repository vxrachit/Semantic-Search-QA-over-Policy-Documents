import assert from 'node:assert/strict';
import { test } from 'node:test';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const storageKey = 'chatqa.user_id';
let page = 0;

async function openPage(t, storage) {
  t.mock.method(globalThis.crypto, 'randomUUID', globalThis.crypto.randomUUID.bind(globalThis.crypto));
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: storage });
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
  return importPage();
}

function importPage() {
  return import(`../src/lib/browser-user-id.ts?page=${++page}`);
}

test('generates a UUID once and reuses it across page loads with localStorage', async (t) => {
  const values = new Map();
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const firstPage = await openPage(t, { localStorage });
  const id = firstPage.getBrowserUserId();
  assert.match(id, uuidV4);
  assert.equal(firstPage.getBrowserUserId(), id);
  assert.equal(values.get(storageKey), id);
  assert.equal((await importPage()).getBrowserUserId(), id);
  assert.equal(globalThis.crypto.randomUUID.mock.callCount(), 1);
});

test('keeps one ID per page when localStorage access is denied', async (t) => {
  const firstPage = await openPage(t, {
    get localStorage() {
      throw new DOMException('Storage is blocked', 'SecurityError');
    },
  });
  const id = firstPage.getBrowserUserId();
  assert.match(id, uuidV4);
  assert.equal(firstPage.getBrowserUserId(), id);
  assert.notEqual((await importPage()).getBrowserUserId(), id);
});

test('keeps the generated ID if a localStorage write fails', async (t) => {
  const firstPage = await openPage(t, {
    localStorage: {
      getItem: () => null,
      setItem: () => { throw new DOMException('Storage is full', 'QuotaExceededError'); },
    },
  });
  const id = firstPage.getBrowserUserId();
  assert.match(id, uuidV4);
  assert.equal(firstPage.getBrowserUserId(), id);
  assert.equal(globalThis.crypto.randomUUID.mock.callCount(), 1);
});
