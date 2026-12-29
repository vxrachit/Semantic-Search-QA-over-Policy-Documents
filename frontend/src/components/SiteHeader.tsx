import { useEffect, useState } from 'react';
import { ArrowUpRight, Files, Menu, X } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import StatusBadge from '@/components/StatusBadge';

export const siteLinks = [
  { to: '/', label: 'Home' },
  { to: '/workspace', label: 'Workspace' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const SiteHeader = ({ workspace = false }: { workspace?: boolean }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:px-12 lg:py-0">
        <Link
          to="/"
          aria-label="ChatQA home"
          className="flex w-fit items-center gap-2.5 rounded-md font-bold tracking-tight lg:py-3.5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground text-[#ff9671]">
            <Files className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="text-xl">ChatQA</span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-x-7 text-sm lg:flex lg:justify-self-center"
        >
          {siteLinks.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `border-b-2 px-0.5 py-5 font-medium transition-colors ${
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2 lg:justify-self-end">
          {workspace ? (
            <StatusBadge />
          ) : (
            <Button asChild size="sm" className="hidden gap-2 rounded-full px-4 sm:inline-flex">
              <Link to="/workspace">
                Open workspace <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          )}

          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-9 rounded-full lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen(open => !open)}
          >
            {menuOpen ? <X className="size-4" aria-hidden="true" /> : <Menu className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-navigation" className="border-t border-border bg-card px-4 pb-4 pt-3 sm:px-8 lg:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {siteLinks.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-accent text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          {!workspace && (
            <Button asChild size="sm" className="mt-3 w-full gap-2 rounded-full sm:hidden">
              <Link to="/workspace">
                Open workspace <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      )}
    </header>
  );
};

export default SiteHeader;
