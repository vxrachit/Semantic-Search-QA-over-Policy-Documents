const storageKey = 'chatqa.user_id';
let browserUserId: string | undefined;

export function getBrowserUserId(): string {
  if (browserUserId) return browserUserId;

  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
    const storedId = storage?.getItem(storageKey);
    if (storedId) {
      browserUserId = storedId;
      return browserUserId;
    }
  } catch {
    // The browser can deny access to storage.
  }

  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Open ChatQA over HTTPS or localhost to generate a browser ID.');
  }

  browserUserId = crypto.randomUUID();
  try {
    storage?.setItem(storageKey, browserUserId);
  } catch {
    // Both forms can reuse the in-memory ID for the lifetime of the page.
  }
  return browserUserId;
}
