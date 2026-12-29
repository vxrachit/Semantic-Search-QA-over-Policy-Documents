import { ArrowUpRight, Files } from 'lucide-react';
import { Link } from 'react-router-dom';
import { siteLinks } from '@/components/SiteHeader';

const policyLinks = [
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/usage-policy', label: 'Usage Policy' },
];

const footerLink = 'w-fit rounded-sm text-sm text-[#e6dcd8] underline-offset-4 transition-colors hover:text-white hover:underline';

const SiteFooter = () => (
  <footer className="mt-auto bg-foreground text-background">
    <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
      <div className="grid gap-x-8 gap-y-6 py-7 sm:grid-cols-[minmax(12rem,1.35fr)_1fr_1fr] sm:py-8">
        <div>
          <Link to="/" aria-label="ChatQA home" className="inline-flex items-center gap-2 rounded-md text-lg font-semibold">
            <Files className="size-5 text-[#ff9671]" aria-hidden="true" />
            ChatQA
          </Link>
          <p className="mt-2 max-w-[30ch] text-sm leading-relaxed text-[#e6dcd8]">Ask questions about public PDFs and verify answers against the source.</p>
        </div>
        <nav aria-label="Explore ChatQA" className="flex flex-wrap content-start gap-x-4 gap-y-2 sm:flex-col">
          {siteLinks.filter(link => link.to !== '/').map(({ to, label }) => <Link key={to} to={to} className={footerLink}>{label}</Link>)}
        </nav>
        <nav aria-label="Policies" className="flex flex-wrap content-start gap-x-4 gap-y-2 sm:flex-col">
          {policyLinks.map(({ to, label }) => <Link key={to} to={to} className={footerLink}>{label}</Link>)}
        </nav>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-background/20 py-4 text-xs text-[#e6dcd8]">
        <span>© vxRachit</span>
        <a href="https://github.com/vxrachit/Semantic-Search-QA-over-Policy-Documents" className="inline-flex items-center gap-1 rounded-sm hover:underline">
          Source code <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  </footer>
);

export default SiteFooter;
