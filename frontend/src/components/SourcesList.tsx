import { BookOpen } from 'lucide-react';
import type { Source } from '@/lib/chat-history';

const SourcesList = ({ sources, turnId, scoreLabel = 'Score' }: { sources: Source[]; turnId: string; scoreLabel?: string }) => (
  <section className="mt-7 border-t border-border pt-4" aria-label="Source citations">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <BookOpen className="size-[17px] text-primary" aria-hidden="true" />
        Sources
        <span className="ml-auto text-xs font-normal text-muted-foreground">{sources.length} {sources.length === 1 ? 'passage' : 'passages'}</span>
      </h3>
      <ol className="divide-y divide-border">
        {sources.map((source, index) => {
          const citation = source.citation ?? index + 1;
          return (
            <li
              key={source.chunk_id ?? index}
              id={`${turnId}-source-${citation}`}
              tabIndex={-1}
              className="flex scroll-mt-4 items-start gap-3 py-4 first:pt-1 last:pb-0 target:bg-accent/60"
            >
              <span className="grid min-w-7 place-items-center rounded-md bg-accent px-1.5 py-1 text-xs font-semibold text-primary">
                {citation}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="break-words text-sm font-semibold">{source.doc_name}</h4>
                <p className="mt-1 text-xs text-muted-foreground">Page {source.page} · {scoreLabel} {source.score.toFixed(2)}</p>
                <p className="mt-2 break-words text-sm leading-relaxed text-muted-foreground">{source.preview}</p>
              </div>
            </li>
          );
        })}
      </ol>
  </section>
);

export default SourcesList;
