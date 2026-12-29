import assert from 'node:assert/strict';
import { test } from 'node:test';

let page = 0;

function openPage() {
  return import(`../src/lib/retrieval-settings.ts?page=${++page}`);
}

function installStorage(t, localStorage) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
}

test('uses Hybrid and Top K 5 for corrupted or missing settings', async (t) => {
  installStorage(t, { getItem: () => '{bad JSON' });
  const { loadRetrievalSettings, defaultSettings, queryParameters } = await openPage();
  assert.deepEqual(loadRetrievalSettings(), defaultSettings);
  assert.deepEqual(queryParameters(loadRetrievalSettings()), { search_mode: 'hybrid', top_k: 5 });
});

test('persists settings across reload and only sends options for the active mode', async (t) => {
  const storage = new Map();
  installStorage(t, { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) });
  const settings = { searchMode: 'dense', topK: 4, denseK: 22, bm25K: 12, rrfK: 35 };
  assert.equal((await openPage()).saveRetrievalSettings(settings), true);
  const { loadRetrievalSettings, queryParameters } = await openPage();
  assert.deepEqual(loadRetrievalSettings(), settings);
  assert.deepEqual(queryParameters(settings), { search_mode: 'dense', top_k: 4, dense_k: 22 });
  assert.deepEqual(queryParameters({ ...settings, searchMode: 'bm25' }), { search_mode: 'bm25', top_k: 4, bm25_k: 12 });
  assert.deepEqual(queryParameters({ ...settings, searchMode: 'hybrid' }), {
    search_mode: 'hybrid', top_k: 4, dense_k: 22, bm25_k: 12, rrf_k: 35,
  });
});

test('rejects invalid stored values and keeps settings in memory when storage is blocked', async (t) => {
  const raw = JSON.stringify({ searchMode: 'unknown', topK: 11, denseK: 201, bm25K: 21, rrfK: false });
  installStorage(t, {
    getItem: () => raw,
    setItem: () => { throw new DOMException('Storage is blocked', 'SecurityError'); },
  });
  const { loadRetrievalSettings, saveRetrievalSettings } = await openPage();
  const settings = loadRetrievalSettings();
  assert.equal(settings.searchMode, 'hybrid');
  assert.equal(settings.topK, 5);
  assert.equal(settings.denseK, undefined);
  assert.equal(settings.bm25K, 21);
  assert.equal(settings.rrfK, undefined);
  assert.equal(saveRetrievalSettings({ searchMode: 'bm25', topK: 6 }), false);
  assert.deepEqual(loadRetrievalSettings(), { searchMode: 'bm25', topK: 6 });
});
