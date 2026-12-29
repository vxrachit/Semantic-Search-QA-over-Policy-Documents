import { useState } from 'react';
import { Braces, ChevronDown, Clipboard, GitFork, Sparkles } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Link, Root, Text } from 'mdast';
import type { Parent } from 'unist';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SourcesList from '@/components/SourcesList';
import type { Pipeline, QueryResponse } from '@/lib/chat-history';
import { searchModes } from '@/lib/retrieval-settings';

function linkCitations(turnId: string, citations: Set<number>) {
  return () => (tree: Root) => {
    const visit = (parent: Parent) => {
      if (parent.type === 'link' || parent.type === 'linkReference') return;
      parent.children = parent.children.flatMap(node => {
        if (node.type === 'text') {
          return (node as Text).value.split(/(\[\d+\])/g).filter(Boolean).map((part): Link | Text => {
            const match = /^\[(\d+)\]$/.exec(part);
            if (match && citations.has(Number(match[1]))) {
              return {
                type: 'link',
                url: `#${turnId}-source-${Number(match[1])}`,
                children: [{ type: 'text', value: part }],
              };
            }
            return { type: 'text', value: part };
          });
        }
        if ('children' in node) visit(node as Parent);
        return [node];
      });
    };
    visit(tree);
  };
}

const modes: Record<Pipeline['answer_mode'], string> = {
  generated: 'Generated answer',
  extractive: 'Document excerpts',
  no_context: 'No matching context',
};

const scoreLabels = {
  rrf: 'Normalized RRF',
  cosine: 'Cosine similarity',
  bm25: 'BM25 score',
};

function PipelineDetails({ pipeline, topK, sources }: { pipeline?: Pipeline; topK: number; sources: number }) {
  if (!pipeline) {
    return <p className="text-sm text-muted-foreground">This response has no server pipeline data. The request asked for {topK} results and returned {sources} source passages.</p>;
  }

  const mode = pipeline.search_mode ?? 'hybrid';
  const usesDense = mode !== 'bm25';
  const usesBm25 = mode !== 'dense';
  const details: [string, string | number][] = [
    ['Search mode', searchModes[mode]],
    ['Dense search', usesDense ? `${pipeline.vector_store} · ${pipeline.vector_metric}` : 'Skipped'],
    ['BM25 search', usesBm25 ? `${pipeline.keyword_backend === 'opensearch' ? 'OpenSearch' : 'Elasticsearch'} · BM25` : 'Skipped'],
  ];
  if (usesDense) details.push(
    ['Embedding model', pipeline.embedding_model ?? 'Unavailable'],
    ['Embedding dimensions', pipeline.embedding_dimensions ?? 'Unavailable'],
    ['Dense candidate limit', pipeline.dense_k ?? pipeline.candidates_per_retriever ?? 'Unavailable'],
  );
  if (usesBm25) details.push(['BM25 candidate limit', pipeline.bm25_k ?? pipeline.candidates_per_retriever ?? 'Unavailable']);
  if (mode === 'hybrid') details.push(['Fusion', pipeline.fusion ?? 'Reciprocal Rank Fusion'], ['RRF k', pipeline.rrf_k ?? 'Unavailable']);
  details.push(
    ['Source score', scoreLabels[pipeline.score_type ?? 'rrf']],
    ['Top K requested', pipeline.top_k], ['Passages returned', pipeline.passages_returned],
    ['Retrieval and ranking time', `${pipeline.retrieval_ms} ms`],
  );
  const steps: { label: string; details: [string, string | number][] }[] = [
    { label: 'Retrieve and rank passages', details },
    { label: 'Build the answer', details: [
      ['Mode', modes[pipeline.answer_mode]],
      ['Model used or attempted', pipeline.answer_model ?? 'None'],
      ['Answer time', `${pipeline.answer_ms} ms`],
    ] },
  ];

  return (
    <ol className="divide-y divide-border">
      {steps.map(step => (
        <li key={step.label} className="py-4 first:pt-0 last:pb-0">
          <h4 className="mb-2 text-sm font-semibold">{step.label}</h4>
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-xs leading-relaxed sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:text-sm">
            {step.details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ol>
  );
}

function answerPreview(answer: string) {
  const text = answer
    .replace(/^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[^\n]*/gm, '')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/^\s*(?:[-*+>]|\d+\.)\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\d+\]|[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return 'Open to read the full answer.';
  if (text.length <= 220) return text;
  const start = text.slice(0, 220);
  const lastSpace = start.lastIndexOf(' ');
  return `${lastSpace > 160 ? start.slice(0, lastSpace) : start}…`;
}

interface AnswerCardProps {
  response: QueryResponse;
  turnId: string;
  topK: number;
  expanded: boolean;
  onToggle: () => void;
}

const AnswerCard = ({ response, turnId, topK, expanded, onToggle }: AnswerCardProps) => {
  const [copyState, setCopyState] = useState('');
  const citations = new Set(expanded ? response.sources.map((source, index) => source.citation ?? index + 1) : []);
  const raw = expanded ? JSON.stringify(response, null, 2) : '';

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      setCopyState('Copied');
    } catch {
      setCopyState('Select the JSON below to copy it manually.');
    }
  };

  return (
    <Card className={`min-w-0 overflow-hidden rounded-2xl ${expanded ? 'shadow-sm' : 'shadow-none'}`}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={`answer-${turnId}`}
        onClick={onToggle}
        className="group flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
            ChatQA
            {response.pipeline && <span className="text-xs font-normal text-muted-foreground">{modes[response.pipeline.answer_mode]}</span>}
          </span>
          {!expanded && <span className="mt-0.5 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">{answerPreview(response.answer)}</span>}
        </span>
        <ChevronDown className={`mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:text-primary ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id={`answer-${turnId}`} hidden={!expanded}>
        {expanded && <Tabs defaultValue="answer">
          <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-y border-border bg-muted/50 px-3 py-1.5 sm:px-5">
            <TabsTrigger value="answer" className="px-3 text-xs sm:text-sm">Answer</TabsTrigger>
            <TabsTrigger value="pipeline" className="gap-1.5 px-3 text-xs sm:text-sm"><GitFork className="size-3.5" aria-hidden="true" /> Pipeline</TabsTrigger>
            <TabsTrigger value="json" className="gap-1.5 px-3 text-xs sm:text-sm"><Braces className="size-3.5" aria-hidden="true" /> Raw JSON</TabsTrigger>
          </TabsList>
          <CardContent className="p-4 sm:p-5">
            <TabsContent value="answer" className="mt-0 min-w-0">
              <div className="answer-markdown text-sm leading-relaxed sm:text-[0.9375rem]">
                <Markdown remarkPlugins={[remarkGfm, linkCitations(turnId, citations)]} skipHtml disallowedElements={['img']}>
                  {response.answer}
                </Markdown>
              </div>
              {response.sources.length > 0 && <SourcesList sources={response.sources} turnId={turnId}
                scoreLabel={response.pipeline?.score_type ? scoreLabels[response.pipeline.score_type] : undefined} />}
            </TabsContent>
            <TabsContent value="pipeline" className="mt-0">
              <PipelineDetails pipeline={response.pipeline} topK={topK} sources={response.sources.length} />
            </TabsContent>
            <TabsContent value="json" className="mt-0">
              <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
                <span role="status" className="text-xs text-muted-foreground">{copyState}</span>
                <Button size="sm" variant="outline" onClick={copyJson} className="gap-1.5"><Clipboard className="size-3.5" aria-hidden="true" /> Copy JSON</Button>
              </div>
              <pre tabIndex={0} aria-label="Raw response JSON" className="max-h-96 overflow-auto rounded-xl bg-foreground p-4 text-xs leading-relaxed text-background"><code>{raw}</code></pre>
            </TabsContent>
          </CardContent>
        </Tabs>}
      </div>
    </Card>
  );
};

export default AnswerCard;
