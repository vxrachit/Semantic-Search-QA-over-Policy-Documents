export interface GeminiSession {
  apiKey: string;
  model: string;
}

export const emptyGeminiSession: GeminiSession = { apiKey: '', model: '' };
const storageKey = 'chatqa.gemini.session.v1';
let memorySession: GeminiSession | undefined;

export function loadGeminiSession(): GeminiSession {
  if (memorySession) return memorySession;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw) {
      const saved = JSON.parse(raw);
      if (typeof saved?.apiKey === 'string' && saved.apiKey.trim()) {
        return { apiKey: saved.apiKey.trim(), model: typeof saved.model === 'string' ? saved.model : '' };
      }
    }
  } catch {
    // Invalid JSON or unavailable session storage can be left empty.
  }
  return emptyGeminiSession;
}

export function saveGeminiSession(session: GeminiSession): boolean {
  const apiKey = session.apiKey.trim();
  const value = apiKey ? { apiKey, model: session.model } : emptyGeminiSession;
  try {
    if (apiKey) window.sessionStorage.setItem(storageKey, JSON.stringify(value));
    else window.sessionStorage.removeItem(storageKey);
    memorySession = undefined;
    return true;
  } catch {
    memorySession = value;
    return false;
  }
}

export function canEditGeminiKey(pageUrl: string): boolean {
  try {
    const page = new URL(pageUrl);
    return page.protocol === 'https:' || (
      page.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)
    );
  } catch {
    return false;
  }
}

export function canUseGeminiKey(queryUrl: string, pageUrl: string): boolean {
  try {
    return canEditGeminiKey(pageUrl) && new URL(queryUrl, pageUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

export function geminiQueryOptions(session: GeminiSession, queryUrl: string, pageUrl: string) {
  if (!session.apiKey || !canUseGeminiKey(queryUrl, pageUrl)) return { headers: {}, fields: {}, redirect: undefined };
  return {
    headers: { 'X-Gemini-Api-Key': session.apiKey },
    fields: session.model ? { gemini_model: session.model } : {},
    redirect: 'error' as const,
  };
}
