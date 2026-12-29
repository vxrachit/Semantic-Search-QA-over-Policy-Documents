export const searchModes = {
  hybrid: 'Hybrid',
  dense: 'Dense only',
  bm25: 'BM25 only',
} as const;

export type SearchMode = keyof typeof searchModes;

export interface RetrievalSettings {
  searchMode: SearchMode;
  topK: number;
  denseK?: number;
  bm25K?: number;
  rrfK?: number;
}

export const maxCandidates = 200;
export const maxRrfK = 1000;
export const defaultSettings: RetrievalSettings = { searchMode: 'hybrid', topK: 5 };
const storageKey = 'chatqa.retrieval.v1';
let memorySettings: RetrievalSettings | undefined;

export function isSearchMode(value: unknown): value is SearchMode {
  return value === 'hybrid' || value === 'dense' || value === 'bm25';
}

function boundedInteger(value: unknown, max: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max ? value : undefined;
}

export function loadRetrievalSettings(): RetrievalSettings {
  if (memorySettings) return memorySettings;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const saved = JSON.parse(raw);
      return {
        searchMode: isSearchMode(saved?.searchMode) ? saved.searchMode : defaultSettings.searchMode,
        topK: boundedInteger(saved?.topK, 10) ?? defaultSettings.topK,
        denseK: boundedInteger(saved?.denseK, maxCandidates),
        bm25K: boundedInteger(saved?.bm25K, maxCandidates),
        rrfK: boundedInteger(saved?.rrfK, maxRrfK),
      };
    }
  } catch {
    // Invalid JSON or blocked storage falls back to defaults.
  }
  return { ...defaultSettings };
}

export function saveRetrievalSettings(settings: RetrievalSettings): boolean {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
    memorySettings = undefined;
    return true;
  } catch {
    memorySettings = settings;
    return false;
  }
}

export function queryParameters(settings: RetrievalSettings) {
  return {
    search_mode: settings.searchMode,
    top_k: settings.topK,
    ...(settings.searchMode !== 'bm25' && settings.denseK !== undefined && { dense_k: settings.denseK }),
    ...(settings.searchMode !== 'dense' && settings.bm25K !== undefined && { bm25_k: settings.bm25K }),
    ...(settings.searchMode === 'hybrid' && settings.rrfK !== undefined && { rrf_k: settings.rrfK }),
  };
}
