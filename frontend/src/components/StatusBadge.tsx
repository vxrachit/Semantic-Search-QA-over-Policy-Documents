import { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

const StatusBadge = () => {
  const [status, setStatus] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const checkHealth = async () => {
      try {
        const response = await fetch(`${import.meta.env.VITE_API_URL ?? ''}/ready`, { signal: controller.signal });
        const data = await response.json();
        if (!controller.signal.aborted) setStatus(response.ok && data.status === 'ok' ? 'ready' : 'unavailable');
      } catch {
        if (!controller.signal.aborted) setStatus('unavailable');
      }
    };
    void checkHealth();
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="flex items-center gap-1">
      <span aria-live="polite" className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium">
        {status === 'checking' ? (
          <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <span className={`size-2 rounded-full ${status === 'ready' ? 'bg-success' : 'bg-warning'}`} aria-hidden="true" />
        )}
        {status === 'checking' ? 'Checking API' : status === 'ready' ? 'API ready' : 'API unavailable'}
      </span>
      {status === 'unavailable' && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8 rounded-full"
          aria-label="Retry API status"
          onClick={() => {
            setStatus('checking');
            setAttempt(count => count + 1);
          }}
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
};

export default StatusBadge;
