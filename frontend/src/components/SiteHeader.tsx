import { ArrowUpRight, Files } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import StatusBadge from '@/components/StatusBadge';

export const siteLinks = [
  { to: '/', label: 'Home' },
  { to: '/workspace', label: 'Workspace' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const SiteHeader = ({ workspace = false }: { workspace?: boolean }) => (
  <header className="border-b border-border bg-card">
    <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 px-5 sm:px-8 lg:grid-cols-[1fr_auto_1fr] lg:px-12">
      <Link to="/" aria-label="ChatQA home" className="col-start-1 row-start-1 flex w-fit items-center gap-2.5 rounded-md py-3.5 font-bold tracking-tight">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground text-[#ff9671]">
          <Files className="size-[18px]" aria-hidden="true" />
        </span>
        <span className="text-xl">ChatQA</span>
      </Link>
      <nav aria-label="Main navigation" className="col-span-2 col-start-1 row-start-2 flex min-w-0 flex-wrap items-center gap-x-5 border-t border-border/70 text-sm lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:gap-x-7 lg:border-0">
        {siteLinks.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `border-b-2 px-0.5 py-2.5 font-medium transition-colors lg:py-5 ${
              isActive ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="col-start-2 row-start-1 justify-self-end lg:col-start-3">
        {workspace ? <StatusBadge /> : (
          <Button asChild size="sm" className="gap-2 rounded-full px-3.5 sm:px-4">
            <Link to="/workspace">Open workspace <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
          </Button>
        )}
      </div>
    </div>
  </header>
);

export default SiteHeader;
