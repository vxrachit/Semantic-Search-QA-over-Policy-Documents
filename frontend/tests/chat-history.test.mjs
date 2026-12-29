import assert from 'node:assert/strict';
import { test } from 'node:test';

const key = 'chatqa.history.v1';
const turn = {
  id: 'turn-1',
  question: 'How do I apply?',
  askedAt: '2026-12-29T12:00:00Z',
  topK: 3,
  response: {
    answer: 'Apply within **30 days**.',
    sources: [{ doc_name: 'public-policy.pdf', page: 2, score: 1, preview: 'Apply within 30 days.' }],
    pipeline: { rrf_k: 60, retrieval_ms: 12 },
  },
};
let page = 0;

function openPage() {
  return import(`../src/lib/chat-history.ts?page=${++page}`);
}

function setupStorage(t, storage) {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
}

test('restores answers, pipeline parameters, and the selected chat after reload', async (t) => {
  const values = new Map();
  setupStorage(t, { getItem: (name) => values.get(name), setItem: (name, value) => values.set(name, value) });
  const first = await openPage();
  let history = first.appendTurn(first.loadHistory(), 'one', turn);
  history = first.appendTurn(history, 'one', { ...turn, id: 'turn-2' });
  history = first.appendTurn(history, 'two', { ...turn, id: 'turn-3' });
  assert.equal(first.saveHistory(history), true);
  assert.ok(values.has(key));
  const reloaded = (await openPage()).loadHistory();
  assert.deepEqual(reloaded, history);
  assert.deepEqual(reloaded.chats.find(chat => chat.id === 'one').turns[0].response, turn.response);
  assert.equal(first.deleteChat(reloaded, 'two').activeId, 'one');
});

test('keeps history in memory when saving fails', async (t) => {
  setupStorage(t, { getItem: () => null, setItem: () => { throw new DOMException('Storage is full', 'QuotaExceededError'); } });
  const first = await openPage();
  const history = first.appendTurn(first.loadHistory(), 'one', turn);
  assert.equal(first.saveHistory(history), false);
  assert.deepEqual(first.loadHistory(), history);
  assert.deepEqual((await openPage()).loadHistory().chats, []);
});

test('ignores an invalid saved snapshot', async (t) => {
  setupStorage(t, { getItem: () => '{"activeId":"one","chats":[null]}' });
  assert.deepEqual((await openPage()).loadHistory(), { activeId: null, chats: [] });
});

test('formats chat export in markdown and json with safe filenames', async () => {
  const mod = await openPage();
  const chat = {
    id: 'chat-1',
    turns: [
      turn,
      {
        id: 'turn-2',
        question: 'What if the server fails?',
        askedAt: '2026-12-29T12:05:00Z',
        topK: 3,
        error: 'Request timed out.',
      },
    ],
  };

  assert.equal(mod.chatExportFilename(chat, 'md'), 'how-do-i-apply.md');
  assert.equal(mod.chatExportFilename({ id: 'empty', turns: [] }, 'json'), 'chatqa-export.json');

  const md = mod.formatChatAsMarkdown(chat);
  assert.match(md, /^# How do I apply\?/);
  assert.match(md, /Apply within \*\*30 days\*\*\./);
  assert.match(md, /\*\*\[1\] public-policy\.pdf\*\* \(Page 2, score 1\.0000\)/);
  assert.match(md, /### Error\n\nRequest timed out\./);

  const json = JSON.parse(mod.formatChatAsJson(chat, '2026-12-29T12:10:00Z'));
  assert.equal(json.exportedAt, '2026-12-29T12:10:00Z');
  assert.equal(json.chat.id, 'chat-1');
  assert.equal(json.chat.turns.length, 2);
});
