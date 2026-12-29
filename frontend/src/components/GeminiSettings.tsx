import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type GeminiSession } from '@/lib/gemini-session';

interface GeminiSettingsProps {
  value: GeminiSession;
  canEdit: boolean;
  canSend: boolean;
  onChange: (value: GeminiSession) => void;
  onRemove: () => void;
}

const GeminiSettings = ({ value, canEdit, canSend, onChange, onRemove }: GeminiSettingsProps) => {
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const hasKey = Boolean(value.apiKey.trim());

  useEffect(() => {
    if (!hasKey || !canEdit) return;
    const controller = new AbortController();
    fetch(`${import.meta.env.VITE_API_URL ?? ''}/gemini/models`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Model choices are unavailable.');
        const data = await response.json();
        if (!Array.isArray(data.models)) throw new Error('Model choices are unavailable.');
        setModels(data.models);
        setCatalogError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogError(true);
      });
    return () => controller.abort();
  }, [hasKey, canEdit]);

  return (
    <section className="space-y-3 border-t pt-4" aria-labelledby="gemini-settings-title">
      <h3 id="gemini-settings-title" className="text-sm font-semibold">Gemini</h3>
      <p id="gemini-key-note" className="text-xs leading-relaxed text-muted-foreground">
        Optional. Your key passes through this app’s server to Google for each query.
        The browser keeps it for this tab’s session.
      </p>
      {!canEdit && <p className="text-xs text-muted-foreground">Open ChatQA on HTTPS or localhost to enter a key.</p>}
      {canEdit && !canSend && (
        <p id="gemini-https-note" className="text-xs text-muted-foreground">
          You can save a key here. Queries use the server’s Gemini settings until the API URL uses HTTPS.
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="gemini-api-key">Gemini API key</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="gemini-api-key" type="password" autoComplete="off" spellCheck={false} autoCapitalize="none"
            maxLength={512} value={value.apiKey} placeholder="Enter a key"
            aria-describedby={canEdit && !canSend ? 'gemini-key-note gemini-https-note' : 'gemini-key-note'}
            disabled={!canEdit} className="min-w-32 flex-1"
            onChange={event => {
              const apiKey = event.target.value.trim();
              onChange({ apiKey, model: apiKey ? value.model : '' });
            }} />
          <Button type="button" variant="outline" disabled={!hasKey} onClick={onRemove}>Remove key</Button>
        </div>
      </div>
      {hasKey && (
        <div className="space-y-1.5">
          <Label htmlFor="gemini-model">Gemini model</Label>
          <select
            id="gemini-model"
            value={value.model}
            disabled={!canEdit}
            onChange={event => onChange({ ...value, model: event.target.value })}
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-base focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          >
            <option value="">Default (server setting)</option>
            {value.model && !models.some(model => model.id === value.model) && (
              <option value={value.model} disabled>{value.model}</option>
            )}
            {models.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
          </select>
          {catalogError && <p className="text-xs text-muted-foreground">Couldn’t load model choices. You can still select Default.</p>}
        </div>
      )}
    </section>
  );
};

export default GeminiSettings;
