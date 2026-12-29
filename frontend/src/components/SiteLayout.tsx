import { useEffect } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';

const SiteLayout = () => {
  const { pathname } = useLocation();
  const workspace = useMatch('/workspace');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <SiteHeader workspace={Boolean(workspace)} />
      <Outlet />
      <SiteFooter />
    </div>
  );
};

export default SiteLayout;
