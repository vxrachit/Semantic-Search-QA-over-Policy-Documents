import { ArrowUpRight, Files, Search, Quote } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const features = [
  { icon: Files, title: 'Bring your PDFs', description: 'Use policy documents, handbooks, or research notes.' },
  { icon: Search, title: 'Search by meaning', description: 'Ask in plain language. ChatQA matches meaning and keywords.' },
  { icon: Quote, title: 'Check the source', description: 'See the page number and excerpt behind each citation.' },
];

const Index = () => (
  <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-5 pb-10 sm:px-8 lg:px-12">
    <section className="grid items-center gap-10 pb-12 pt-12 sm:gap-14 sm:pb-16 sm:pt-16 lg:grid-cols-[1.04fr_1fr] lg:pb-20 lg:pt-14">
      <div>
        <p className="mb-6 flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.19em] text-muted-foreground">
          <span className="h-px w-7 bg-primary" aria-hidden="true" />
          Document research
        </p>
        <h1 className="display-serif max-w-[12ch] text-[clamp(3.35rem,6.4vw,6rem)] leading-[0.95] tracking-[-0.062em]">
          Find answers in <em className="font-normal text-primary">your PDFs.</em>
        </h1>
        <p className="mt-7 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
          Ask a question about your documents and get an answer you can trace back to the page it came from.
        </p>
        <Button asChild size="lg" className="mt-8 h-12 gap-3 rounded-full px-6">
          <Link to="/workspace">Go to workspace <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
        </Button>
      </div>
      <div className="relative isolate aspect-[6/5] overflow-hidden rounded-[1.5rem] bg-[#2a222b] shadow-[0_22px_55px_-35px_rgba(51,29,39,0.65)] lg:aspect-[7/6]">
        <img
          src="/document-study.webp"
          alt="A stack of research papers with a burnt-orange page marker"
          className="absolute inset-0 size-full object-cover"
          fetchPriority="high"
        />
      </div>
    </section>
    <section aria-label="How ChatQA works" className="grid gap-7 border-y border-border py-8 sm:grid-cols-3 sm:gap-8 sm:py-9">
      {features.map(({ icon: Icon, title, description }) => (
        <article key={title} className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary">
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
            <p className="mt-1 max-w-[29ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
        </article>
      ))}
    </section>
  </main>
);

export default Index;
