import { useState, type FormEvent } from 'react';
import { ChevronDown, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GeminiSettings from '@/components/GeminiSettings';
import { emptyGeminiSession, type GeminiSession } from '@/lib/gemini-session';
import {
  defaultSettings, isSearchMode, maxCandidates, maxRrfK, searchModes,
  type RetrievalSettings, type SearchMode,
} from '@/lib/retrieval-settings';

function toDraft(settings: RetrievalSettings) {
  return {
    searchMode: settings.searchMode,
    topK: String(settings.topK),
    denseK: String(settings.denseK ?? ''),
    bm25K: String(settings.bm25K ?? ''),
    rrfK: String(settings.rrfK ?? ''),
  };
}

const advancedFields = [
  { key: 'denseK', label: 'Dense candidates', max: maxCandidates },
  { key: 'bm25K', label: 'BM25 candidates', max: maxCandidates },
  { key: 'rrfK', label: 'RRF k', max: maxRrfK },
] as const;

const modeDescriptions: Record<SearchMode, string> = {
  hybrid: 'Combine semantic and keyword rankings with Reciprocal Rank Fusion.',
  dense: 'Find passages by meaning using vector similarity.',
  bm25: 'Find passages using keyword matches.',
};

const RetrievalSettingsPanel = ({ settings, gemini, canEditGemini, canSendGemini, onSave, onRemoveGeminiKey }: {
  settings: RetrievalSettings;
  gemini: GeminiSession;
  canEditGemini: boolean;
  canSendGemini: boolean;
  onSave: (settings: RetrievalSettings, gemini: GeminiSession) => void;
  onRemoveGeminiKey: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(settings));
  const [geminiDraft, setGeminiDraft] = useState(emptyGeminiSession);

  const changeOpen = (next: boolean) => {
    if (next) setDraft(toDraft(settings));
    setGeminiDraft(next ? gemini : emptyGeminiSession);
    setOpen(next);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({
      searchMode: draft.searchMode,
      topK: Number(draft.topK),
      denseK: draft.denseK === '' ? undefined : Number(draft.denseK),
      bm25K: draft.bm25K === '' ? undefined : Number(draft.bm25K),
      rrfK: draft.rrfK === '' ? undefined : Number(draft.rrfK),
    }, geminiDraft);
    changeOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="shrink-0 gap-2 rounded-full">
          <Settings className="size-4" aria-hidden="true" /> Settings
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="shrink-0 px-5 pb-3 pt-5 pr-10 text-left sm:px-6">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Choose how ChatQA searches and answers your next question.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
          <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-4 pt-1 sm:px-6">
            <div className="space-y-2">
              <Label htmlFor="search-mode">Search mode</Label>
              <select
                id="search-mode"
                value={draft.searchMode}
                onChange={event => {
                  const searchMode = event.target.value;
                  if (isSearchMode(searchMode)) setDraft(previous => ({ ...previous, searchMode }));
                }}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-base focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                aria-describedby="search-mode-description"
              >
                {Object.entries(searchModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <p id="search-mode-description" className="text-xs text-muted-foreground">{modeDescriptions[draft.searchMode]}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="retrieval-top-k">Top K</Label>
              <Input id="retrieval-top-k" type="number" inputMode="numeric" min={1} max={10} required value={draft.topK}
                onChange={event => setDraft(previous => ({ ...previous, topK: event.target.value }))} />
              <p className="text-xs text-muted-foreground">Maximum number of passages to return (1–10).</p>
            </div>
            <details className="group rounded-xl border bg-card open:pb-3">
              <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                Advanced <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-3 px-3">
                <p className="text-xs leading-relaxed text-muted-foreground">Leave fields empty for backend defaults. RRF applies to Hybrid search.</p>
                {advancedFields.map(({ key, label, max }) => (
                  <div key={key} className="space-y-1">
                    <Label htmlFor={`retrieval-${key}`}>{label}</Label>
                    <Input id={`retrieval-${key}`} type="number" inputMode="numeric" min={1} max={max} placeholder={`Default · 1–${max}`} value={draft[key]}
                      onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))}
                      onInvalid={event => { event.currentTarget.closest('details')?.setAttribute('open', ''); }} />
                  </div>
                ))}
              </div>
            </details>
            {open && <GeminiSettings
              value={geminiDraft}
              canEdit={canEditGemini}
              canSend={canSendGemini}
              onChange={setGeminiDraft}
              onRemove={() => {
                setGeminiDraft(emptyGeminiSession);
                onRemoveGeminiKey();
              }}
            />}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-5 py-3 sm:px-6">
            <Button type="button" variant="ghost" className="px-2" onClick={() => setDraft(toDraft(defaultSettings))}>Reset to defaults</Button>
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" onClick={() => changeOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default RetrievalSettingsPanel;
