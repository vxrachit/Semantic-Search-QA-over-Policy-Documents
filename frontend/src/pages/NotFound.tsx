import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const NotFound = () => (
  <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 py-16 sm:px-8">
    <h1 className="display-serif text-5xl leading-none tracking-tight sm:text-6xl">Page not found</h1>
    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Check the address or return to the home page.</p>
    <Button asChild className="mt-6 gap-2 rounded-full">
      <Link to="/"><ArrowLeft className="size-4" aria-hidden="true" /> Return home</Link>
    </Button>
  </main>
);

export default NotFound;
