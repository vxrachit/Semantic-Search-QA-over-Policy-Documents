import type { SearchMode } from './retrieval-settings';

export interface Source {
  citation?: number;
  chunk_id?: string;
  doc_name: string;
  page: number;
  score: number;
  preview: string;
}

export interface Pipeline {
  search_mode?: SearchMode;
  embedding_model: string | null;
  embedding_dimensions: number | null;
  vector_store: string | null;
  vector_metric: string | null;
  keyword_backend: string | null;
  keyword_algorithm: string | null;
  candidates_per_retriever: number | null;
  dense_k?: number | null;
  bm25_k?: number | null;
  fusion: string | null;
  rrf_k: number | null;
  score_type?: 'rrf' | 'cosine' | 'bm25';
  top_k: number;
  passages_returned: number;
  retrieval_ms: number;
  answer_mode: 'generated' | 'extractive' | 'no_context';
  answer_model: string | null;
  answer_ms: number;
}

export interface QueryResponse {
  answer: string;
  sources: Source[];
  pipeline?: Pipeline;
}

export interface QueryTurn {
  id: string;
  question: string;
  topK: number;
  askedAt: string;
}

export type ChatTurn = QueryTurn & (
  { response: QueryResponse; error?: never } | { error: string; response?: never }
);

export interface Chat {
  id: string;
  turns: ChatTurn[];
}

export interface ChatHistory {
  activeId: string | null;
  chats: Chat[];
}

const historyKey = 'chatqa.history.v1';
const emptyHistory: ChatHistory = { activeId: null, chats: [] };
let memoryHistory: ChatHistory | undefined;

export function loadHistory(): ChatHistory {
  if (memoryHistory) return memoryHistory;
  try {
    const raw = window.localStorage.getItem(historyKey);
    if (raw) {
      const saved: ChatHistory = JSON.parse(raw);
      if (Array.isArray(saved?.chats) && saved.chats.every(chat =>
        typeof chat?.id === 'string' && Array.isArray(chat.turns) && chat.turns.length > 0 &&
        chat.turns.every(turn => typeof turn?.id === 'string' && typeof turn.question === 'string' &&
          Number.isFinite(Date.parse(turn.askedAt)) && (typeof turn.error === 'string' ||
            (typeof turn.response?.answer === 'string' && Array.isArray(turn.response.sources))))
      )) return saved;
    }
  } catch {
    // The browser may block storage or the saved value may be invalid.
  }
  return emptyHistory;
}

export function saveHistory(history: ChatHistory): boolean {
  try {
    window.localStorage.setItem(historyKey, JSON.stringify(history));
    memoryHistory = undefined;
    return true;
  } catch {
    memoryHistory = history;
    return false;
  }
}

export function appendTurn(history: ChatHistory, chatId: string, turn: ChatTurn): ChatHistory {
  const previous = history.chats.find(chat => chat.id === chatId);
  const updated = { id: chatId, turns: [...(previous?.turns ?? []), turn] };
  return { activeId: chatId, chats: [updated, ...history.chats.filter(chat => chat.id !== chatId)] };
}

export function deleteChat(history: ChatHistory, chatId: string): ChatHistory {
  const chats = history.chats.filter(chat => chat.id !== chatId);
  return { activeId: history.activeId === chatId ? chats[0]?.id ?? null : history.activeId, chats };
}
