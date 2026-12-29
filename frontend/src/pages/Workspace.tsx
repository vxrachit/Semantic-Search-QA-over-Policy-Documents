import { useEffect, useRef, useState } from 'react';
import { BookOpen, Download, FileJson, FileText, Loader2, MessageSquare, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import AnswerCard from '@/components/AnswerCard';
import FileIngestForm from '@/components/FileIngestForm';
import QueryForm from '@/components/QueryForm';
import RetrievalSettingsPanel from '@/components/RetrievalSettingsPanel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { getBrowserUserId } from '@/lib/browser-user-id';
import {
  appendTurn,
  chatExportFilename,
  deleteChat,
  formatChatAsJson,
  formatChatAsMarkdown,
  loadHistory,
  saveHistory,
  type ChatTurn,
  type QueryTurn,
} from '@/lib/chat-history';
import { canEditGeminiKey, canUseGeminiKey, emptyGeminiSession, geminiQueryOptions, loadGeminiSession, saveGeminiSession, type GeminiSession } from '@/lib/gemini-session';
import { loadRetrievalSettings, queryParameters, saveRetrievalSettings, searchModes } from '@/lib/retrieval-settings';

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const queryUrl = `${import.meta.env.VITE_API_URL ?? ''}/query`;

function QuestionBubble({ turn }: { turn: QueryTurn }) {
  return (
    <div className="ml-auto w-fit max-w-[94%] sm:max-w-[82%]">
      <div className="mb-1.5 flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">You</span>
        <time dateTime={turn.askedAt}>{timeFormat.format(new Date(turn.askedAt))}</time>
      </div>
      <p className="whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-accent px-4 py-3 text-sm leading-relaxed text-accent-foreground">{turn.question}</p>
    </div>
  );
}

const Workspace = () => {
  const [history, setHistory] = useState(loadHistory);
  const [saved, setSaved] = useState(true);
  const [pending, setPending] = useState<QueryTurn | null>(null);
  const [retrievalSettings, setRetrievalSettings] = useState(loadRetrievalSettings);
  const [settingsSaved, setSettingsSaved] = useState(true);
  const [gemini, setGemini] = useState(loadGeminiSession);
  const [geminiNotice, setGeminiNotice] = useState('');
  const canSendGemini = canUseGeminiKey(queryUrl, window.location.href);
  const [answerSelection, setAnswerSelection] = useState<{ chatId: string; turnId: string | null } | null>(null);
  const transcript = useRef<HTMLElement>(null);
  const request = useRef<AbortController | null>(null);
  const activeChat = history.chats.find(chat => chat.id === history.activeId);
  const turns = activeChat?.turns;
  const latest = turns?.[turns.length - 1];
  const defaultExpandedId = !pending && latest?.response ? latest.id : null;
  const expandedId = answerSelection && answerSelection.chatId === activeChat?.id
    ? answerSelection.turnId
    : defaultExpandedId;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Workspace | ChatQA';
    return () => {
      request.current?.abort();
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    setSaved(saveHistory(history));
  }, [history]);

  useEffect(() => {
    const container = transcript.current;
    const turnId = expandedId ?? pending?.id ?? (answerSelection ? null : latest?.id);
    const turn = turnId ? document.getElementById(`turn-${turnId}`) : null;
    if (container && turn) {
      container.scrollTop += turn.getBoundingClientRect().top - container.getBoundingClientRect().top - 12;
    }
  }, [answerSelection, expandedId, latest?.id, pending]);

  const updateGemini = (session: GeminiSession) => {
    const apiKey = session.apiKey.trim();
    const next = apiKey ? { apiKey, model: session.model } : emptyGeminiSession;
    setGemini(next);
    const savedInSession = saveGeminiSession(next);
    if (savedInSession) setGeminiNotice('');
    else if (apiKey) setGeminiNotice('Session storage is unavailable. Your key stays in this page until reload.');
    else setGeminiNotice('ChatQA stopped using your key. Close this tab to clear its session storage.');
  };

  const askQuestion = async (question: string) => {
    if (request.current) return;
    const parameters = queryParameters(retrievalSettings);
    const fallbackId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const chatId = history.activeId ?? (globalThis.crypto?.randomUUID?.() ?? fallbackId());
    const prompt = { id: globalThis.crypto?.randomUUID?.() ?? fallbackId(), question, topK: parameters.top_k, askedAt: new Date().toISOString() };
    const controller = new AbortController();
    request.current = controller;
    setAnswerSelection(null);
    setPending(prompt);

    let turn: ChatTurn;
    try {
      const options = geminiQueryOptions(gemini, queryUrl, window.location.href);
      const response = await fetch(queryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...options.headers },
        body: JSON.stringify({ user_id: getBrowserUserId(), question, ...parameters, ...options.fields }),
        redirect: options.redirect,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.answer !== 'string' || !Array.isArray(data.sources)) {
        throw new Error(typeof data?.detail === 'string' ? data.detail : 'Unable to search your documents.');
      }
      turn = { ...prompt, response: data };
    } catch (error) {
      turn = { ...prompt, error: error instanceof Error ? error.message : 'Unable to search your documents.' };
    }
    if (!controller.signal.aborted) {
      setAnswerSelection(null);
      setHistory(current => appendTurn(current, chatId, turn));
      setPending(null);
    }
    request.current = null;
  };

  const exportActiveChat = (format: 'md' | 'json') => {
    if (!activeChat) return;
    const isMarkdown = format === 'md';
    const content = isMarkdown ? formatChatAsMarkdown(activeChat) : formatChatAsJson(activeChat);
    const filename = chatExportFilename(activeChat, format);
    const blob = new Blob([content], { type: isMarkdown ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filename}`);
  };

  return (
    <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-5 pb-10 pt-7 sm:px-8 lg:px-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="display-serif text-4xl leading-none tracking-[-0.055em] sm:text-5xl">Workspace</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Ask your documents a question and review the answer, sources, and retrieval settings.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-xs text-muted-foreground">{searchModes[retrievalSettings.searchMode]} · Top {retrievalSettings.topK}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 rounded-full px-3"
                disabled={!activeChat || Boolean(pending)}
                aria-label="Export active chat"
              >
                <Download className="size-3.5" aria-hidden="true" />
                Export chat
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => exportActiveChat('md')} className="gap-2">
                <FileText className="size-4 text-primary" aria-hidden="true" />
                Markdown (.md)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportActiveChat('json')} className="gap-2">
                <FileJson className="size-4 text-primary" aria-hidden="true" />
                JSON (.json)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <RetrievalSettingsPanel
            settings={retrievalSettings}
            gemini={gemini}
            canEditGemini={canEditGeminiKey(window.location.href)}
            canSendGemini={canSendGemini}
            onSave={(settings, geminiSession) => {
              setRetrievalSettings(settings);
              setSettingsSaved(saveRetrievalSettings(settings));
              if (gemini.apiKey !== geminiSession.apiKey || gemini.model !== geminiSession.model) updateGemini(geminiSession);
            }}
            onRemoveGeminiKey={() => updateGemini(emptyGeminiSession)}
          />
          {!settingsSaved && <p role="status" className="basis-full text-xs text-muted-foreground">Settings will reset when you reload.</p>}
          {geminiNotice && <p role="status" className="basis-full text-xs text-muted-foreground">{geminiNotice}</p>}
          {gemini.apiKey && !canSendGemini && (
            <p className="basis-full text-xs text-muted-foreground">Your key is saved. Queries use the server’s Gemini settings until a secure API connection is available.</p>
          )}
        </div>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)] lg:gap-7">
        <aside aria-label="Chats and documents" className="min-w-0 space-y-4">
          <Card className="rounded-2xl p-3.5 shadow-none">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <MessageSquare className="size-4 text-primary" aria-hidden="true" />
                Chat history
              </h2>
              <Button
                size="sm"
                variant="outline"
                className="gap-1 rounded-full px-2.5"
                disabled={Boolean(pending)}
                onClick={() => {
                  setAnswerSelection(null);
                  setHistory(current => ({ ...current, activeId: null }));
                }}
              >
                <Plus className="size-3.5" aria-hidden="true" /> New chat
              </Button>
            </div>
            {history.chats.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">Questions you ask will appear here.</p>
            ) : (
              <ul className="mt-2 max-h-44 space-y-0.5 overflow-y-auto lg:max-h-56">
                {history.chats.map(chat => {
                  const current = history.activeId === chat.id;
                  const title = chat.turns[0].question;
                  return (
                    <li key={chat.id} className={`flex items-center gap-0.5 rounded-lg ${current ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}`}>
                      <button
                        type="button"
                        title={title}
                        aria-current={current ? 'true' : undefined}
                        disabled={Boolean(pending)}
                        onClick={() => {
                          setAnswerSelection(null);
                          setHistory(previous => ({ ...previous, activeId: chat.id }));
                        }}
                        className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-2 text-left text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                      >
                        {title}
                      </button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="mr-0.5 size-7 shrink-0 text-muted-foreground"
                        aria-label={`Delete chat: ${title}`}
                        disabled={Boolean(pending)}
                        onClick={() => {
                          if (window.confirm('Remove this chat from this browser?')) {
                            if (current) setAnswerSelection(null);
                            setHistory(previous => deleteChat(previous, chat.id));
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!saved && <p role="status" className="mt-2 text-xs text-muted-foreground">History is available until you close or reload this page.</p>}
          </Card>
          <FileIngestForm />
          <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            Public demo. Upload public documents only. Anyone with your browser ID can search the indexed text.
          </p>
        </aside>
        <div className="min-w-0 space-y-3">
          <section
            ref={transcript}
            aria-label="Conversation"
            tabIndex={0}
            className="max-h-[60dvh] min-h-44 space-y-4 overflow-y-auto rounded-2xl border border-border bg-card/40 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4 lg:h-[clamp(20rem,calc(100dvh-25.5rem),46rem)] lg:max-h-none"
          >
            {turns?.map(turn => (
              <article key={turn.id} id={`turn-${turn.id}`} className="space-y-3">
                <QuestionBubble turn={turn} />
                {turn.response ? (
                  <AnswerCard
                    response={turn.response}
                    turnId={turn.id}
                    topK={turn.topK}
                    expanded={expandedId === turn.id}
                    onToggle={() => setAnswerSelection({ chatId: activeChat.id, turnId: expandedId === turn.id ? null : turn.id })}
                  />
                ) : (
                  <p role="alert" className="rounded-xl border border-destructive/25 bg-card px-4 py-3 text-sm text-destructive">{turn.error}</p>
                )}
              </article>
            ))}
            {pending && (
              <div id={`turn-${pending.id}`} className="space-y-3">
                <QuestionBubble turn={pending} />
                <p role="status" className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                  Searching your documents…
                </p>
              </div>
            )}
            {!turns?.length && !pending && (
              <div className="grid min-h-36 place-content-center justify-items-center px-4 py-6 text-center lg:h-full">
                <span className="mb-3 grid size-10 place-items-center rounded-xl bg-accent text-primary"><BookOpen className="size-5" aria-hidden="true" /></span>
                <h2 className="text-sm font-semibold">Start a chat with your documents</h2>
                <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">Add a PDF or ask a question about documents you’ve already indexed.</p>
              </div>
            )}
          </section>
          <QueryForm key={history.activeId ?? 'new'} busy={Boolean(pending)} onSubmit={askQuestion} />
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">Each question searches your PDFs independently. Previous turns are saved in this browser.</p>
        </div>
      </div>
    </main>
  );
};

export default Workspace;
