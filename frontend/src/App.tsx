import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import { About, Contact, Privacy, UsagePolicy } from "./pages/InfoPages";
import NotFound from "./pages/NotFound";
import SiteLayout from "@/components/SiteLayout";

const Workspace = lazy(() => import("./pages/Workspace"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<Index />} />
            <Route
              path="/workspace"
              element={
                <Suspense fallback={<main id="main-content" className="mx-auto w-full max-w-7xl flex-1 p-6"><p role="status">Loading workspace…</p></main>}>
                  <Workspace />
                </Suspense>
              }
            />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/usage-policy" element={<UsagePolicy />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
