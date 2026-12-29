import {
  ArrowDown,
  ArrowUpRight,
  Braces,
  Download,
  FileSearch,
  Files,
  GitFork,
  KeyRound,
  Layers,
  Quote,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ScrollReveal } from '@/components/ScrollReveal';
import { Button } from '@/components/ui/button';

const features = [
  {
    icon: Files,
    title: 'Bring your PDFs',
    description: 'Upload policy documents, handbooks, or research notes with selectable text.',
  },
  {
    icon: Search,
    title: 'Search by meaning',
    description: 'Ask in plain language. ChatQA combines dense embeddings with BM25 keywords.',
  },
  {
    icon: Quote,
    title: 'Check the source',
    description: 'Verify every claim against the exact page number and passage excerpt.',
  },
];

const pipelineSteps = [
  {
    step: '01',
    icon: Layers,
    title: 'Ingest & chunk with page metadata',
    description:
      'PDFs are parsed page by page into overlapping passages so every vector and keyword entry keeps its filename and page number.',
  },
  {
    step: '02',
    icon: GitFork,
    title: 'Fuse semantic & keyword matches',
    description:
      'Queries run through dense vector search and BM25 in parallel, then Reciprocal Rank Fusion (RRF) surfaces the strongest passages.',
  },
  {
    step: '03',
    icon: FileSearch,
    title: 'Answer with traceable citations',
    description:
      'Responses link inline markers directly to source excerpts—or fall back to clean document excerpts when generation is off.',
  },
];

const capabilities = [
  {
    icon: Quote,
    title: 'Clickable inline citations',
    description: 'Jump from any [1] marker in an answer straight to the matching source card, similarity score, and highlighted page.',
  },
  {
    icon: Braces,
    title: 'Pipeline & Raw JSON inspector',
    description: 'Inspect retrieval latency, embedding model, RRF k, and full API payloads right inside every answer card.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Flexible search modes & Top-K',
    description: 'Switch between Hybrid, Dense-only, and BM25-only retrieval and tune how many passages inform each answer.',
  },
  {
    icon: KeyRound,
    title: 'Optional Gemini key & chat export',
    description: 'Use your own Gemini API key for the current browser tab and export any conversation as Markdown or JSON.',
  },
];

const highlights = ['Hybrid Retrieval', 'Page-Level Citations', 'Markdown & JSON Export'];

const Index = () => (
  <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 overflow-x-hidden px-5 pb-16 sm:px-8 lg:px-12">
    <section className="grid min-h-[calc(100svh-7rem)] items-center gap-10 pb-14 pt-12 sm:gap-14 sm:pb-20 sm:pt-16 lg:grid-cols-[1.08fr_1fr] lg:pb-24 lg:pt-16">
      <div className="animate-fade-in-up">
        <p className="mb-6 flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.19em] text-muted-foreground">
          <span className="h-px w-7 bg-primary" aria-hidden="true" />
          Document research
        </p>
        <h1 className="display-serif max-w-[12ch] text-[clamp(2.75rem,6.8vw,6.4rem)] leading-[0.95] tracking-[-0.06em]">
          Find answers in <em className="font-normal text-primary">your PDFs.</em>
        </h1>
        <p className="mt-7 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Ask a question about your policy documents, handbooks, or research papers and get an answer you can trace back to the exact page it came from.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {highlights.map(item => (
            <span
              key={item}
              className="rounded-full border border-border bg-card/80 px-3 py-1 text-xs font-medium text-foreground"
            >
              {item}
            </span>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Button asChild size="lg" className="h-12 gap-3 rounded-full px-7">
            <Link to="/workspace">
              Go to workspace <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-12 gap-2.5 rounded-full bg-card/70 px-6">
            <a href="#how-it-works">
              See how it works <ArrowDown className="size-4" aria-hidden="true" />
            </a>
          </Button>
        </div>
      </div>

      <div className="animate-fade-in-right relative">
        <div className="relative isolate aspect-[6/5] overflow-hidden rounded-[1.75rem] bg-[#2a222b] shadow-[0_22px_55px_-35px_rgba(51,29,39,0.65)] lg:aspect-[10/9]">
          <img
            src="/document-study.webp"
            alt="A stack of research papers with a burnt-orange page marker"
            className="absolute inset-0 size-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#2a222b]/75 to-transparent" aria-hidden="true" />
        </div>

        <div className="animate-float mt-4 rounded-2xl border border-border bg-card/95 p-4 shadow-[0_18px_40px_-24px_rgba(51,29,39,0.45)] backdrop-blur-sm sm:absolute sm:-bottom-6 sm:left-6 sm:right-6 sm:mt-0">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
              <span className="rounded bg-accent px-1.5 py-0.5">[1]</span>
              policy-handbook.pdf · Page 4
            </span>
            <span className="text-muted-foreground">Hybrid RRF · Top 3</span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            “Requests for reimbursement must be submitted within 30 calendar days with itemized receipts attached.”
          </p>
        </div>
      </div>
    </section>

    <ScrollReveal>
      <section
        aria-label="Core benefits"
        className="grid gap-6 border-y border-border py-10 sm:grid-cols-3 sm:gap-8 sm:py-12"
      >
        {features.map(({ icon: Icon, title, description }) => (
          <article key={title} className="hover-lift flex items-start gap-3.5 rounded-2xl border border-transparent p-3 transition-colors hover:border-border hover:bg-card/70">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary">
              <Icon className="size-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">{title}</h2>
              <p className="mt-1 max-w-[30ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
          </article>
        ))}
      </section>
    </ScrollReveal>

    <section id="how-it-works" className="scroll-mt-8 py-16 sm:py-20">
      <ScrollReveal>
        <div className="max-w-2xl">
          <p className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.19em] text-muted-foreground">
            <span className="h-px w-7 bg-primary" aria-hidden="true" />
            Retrieval pipeline
          </p>
          <h2 className="display-serif mt-4 text-3xl leading-[1.05] tracking-[-0.045em] sm:text-5xl">
            From raw PDF to <em className="font-normal text-primary">verified answer.</em>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every question runs a transparent, three-stage search across your indexed pages so nothing is hidden behind a black box.
          </p>
        </div>
      </ScrollReveal>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {pipelineSteps.map(({ step, icon: Icon, title, description }, index) => (
          <ScrollReveal key={step} delayMs={index * 110}>
            <article className="hover-lift flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent text-primary">
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <span className="display-serif text-2xl text-muted-foreground/70">{step}</span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
              </div>
            </article>
          </ScrollReveal>
        ))}
      </div>
    </section>

    <section aria-label="Workspace capabilities" className="border-t border-border py-16 sm:py-20">
      <ScrollReveal>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.19em] text-muted-foreground">
              <span className="h-px w-7 bg-primary" aria-hidden="true" />
              Inside the workspace
            </p>
            <h2 className="display-serif mt-4 text-3xl leading-[1.05] tracking-[-0.045em] sm:text-5xl">
              Built for <em className="font-normal text-primary">careful reading.</em>
            </h2>
          </div>
          <Button asChild variant="outline" className="gap-2 rounded-full bg-card">
            <Link to="/about">
              Read documentation <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </ScrollReveal>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {capabilities.map(({ icon: Icon, title, description }, index) => (
          <ScrollReveal key={title} delayMs={index * 90}>
            <article className="hover-lift flex h-full items-start gap-4 rounded-2xl border border-border bg-card p-6">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-foreground">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
              </div>
            </article>
          </ScrollReveal>
        ))}
      </div>
    </section>

    <ScrollReveal>
      <section className="rounded-[1.75rem] border border-border bg-card p-7 sm:p-10 lg:p-12">
        <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              <Download className="size-3.5" aria-hidden="true" />
              Ready when you are
            </p>
            <h2 className="display-serif mt-3 text-3xl leading-[1.06] tracking-[-0.045em] sm:text-4xl">
              Upload a PDF and test your first query.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Keep your chat history in this browser, inspect retrieval timings, and export conversations to Markdown or JSON anytime.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 gap-2.5 rounded-full px-7">
              <Link to="/workspace">
                Open workspace <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </ScrollReveal>
  </main>
);

export default Index;
