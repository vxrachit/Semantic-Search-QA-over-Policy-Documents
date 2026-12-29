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
      <div className="grid gap-8 py-8 sm:grid-cols-[minmax(12rem,1.4fr)_1fr_1fr] sm:py-10">
        <div>
          <Link to="/" aria-label="ChatQA home" className="inline-flex items-center gap-2 rounded-md text-lg font-semibold">
            <Files className="size-5 text-[#ff9671]" aria-hidden="true" />
            ChatQA
          </Link>
          <p className="mt-2.5 max-w-[30ch] text-sm leading-relaxed text-[#e6dcd8]">
            Ask questions about public PDFs and verify answers against the source.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-6 sm:contents">
          <nav aria-label="Explore ChatQA" className="flex flex-col gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e6dcd8]/65">Explore</span>
            {siteLinks
              .filter(link => link.to !== '/')
              .map(({ to, label }) => (
                <Link key={to} to={to} className={footerLink}>
                  {label}
                </Link>
              ))}
          </nav>

          <nav aria-label="Policies" className="flex flex-col gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e6dcd8]/65">Policies</span>
            {policyLinks.map(({ to, label }) => (
              <Link key={to} to={to} className={footerLink}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-background/20 py-4 text-xs text-[#e6dcd8]">
        <span>© vxRachit</span>
        <a
          href="https://github.com/vxrachit/Semantic-Search-QA-over-Policy-Documents"
          className="inline-flex items-center gap-1 rounded-sm hover:text-white hover:underline"
        >
          Source code <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  </footer>
);

export default SiteFooter;
