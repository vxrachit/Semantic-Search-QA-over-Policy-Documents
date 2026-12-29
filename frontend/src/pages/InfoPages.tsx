import { useEffect, type ReactNode } from 'react';
import { ArrowUpRight, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const repository = 'https://github.com/vxrachit/Semantic-Search-QA-over-Policy-Documents';

function InfoPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} | ChatQA`;
    return () => { document.title = previous; };
  }, [title]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-14">
      <header className="mb-7 border-b border-border pb-6">
        <h1 className="display-serif text-4xl leading-none tracking-[-0.055em] sm:text-6xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">{intro}</p>
      </header>
      <div className="space-y-6 rounded-2xl border bg-card p-5 text-sm leading-relaxed text-muted-foreground sm:p-7">
        {children}
      </div>
    </main>
  );
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function About() {
  return (
    <InfoPage title="About ChatQA" intro="ChatQA is an open-source workspace for asking questions about public PDFs and checking the pages behind an answer.">
      <Topic title="How it works">
        <p>Upload a PDF with selectable text. ChatQA indexes its passages, finds matches by meaning and keywords, and shows citations with an excerpt and page number.</p>
      </Topic>
      <Topic title="Working with answers">
        <p>Use the Pipeline tab to see retrieval settings and the Raw JSON tab to inspect the API response. Previous chats stay in your browser, and each question runs a fresh document search.</p>
      </Topic>
      <Button asChild className="gap-2 rounded-full"><Link to="/workspace">Open workspace <ArrowUpRight className="size-4" aria-hidden="true" /></Link></Button>
    </InfoPage>
  );
}

export function Contact() {
  return (
    <InfoPage title="Contact" intro="Use the project’s GitHub repository or email to report bugs, ask questions, or suggest improvements.">
      <Topic title="Report a problem">
        <p>Include the page or feature you used, what you expected, and what happened. GitHub issues are public. Leave out private documents, browser IDs, credentials, and personal information.</p>
      </Topic>
      <Topic title="Email">
        <p>
          For direct inquiries or feedback, reach out at{' '}
          <a href="mailto:mail@vxrachit.is-a.dev" className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">
            mail@vxrachit.is-a.dev
          </a>
          .
        </p>
      </Topic>
      <div className="flex flex-wrap gap-3">
        <Button asChild className="gap-2 rounded-full">
          <a href={`${repository}/issues`}>Open GitHub issues <ArrowUpRight className="size-4" aria-hidden="true" /></a>
        </Button>
        <Button asChild variant="outline" className="gap-2 rounded-full">
          <a href="mailto:mail@vxrachit.is-a.dev"><Mail className="size-4" aria-hidden="true" /> Email</a>
        </Button>
      </div>
    </InfoPage>
  );
}

export function Privacy() {
  return (
    <InfoPage title="Privacy Policy" intro="ChatQA is a public demo. Upload documents that are already public.">
      <Topic title="Browser data">
        <p>The site stores a browser ID and chat history in local storage. You can delete chats in the workspace or clear site storage. Clearing storage changes your browser ID on the next visit and does not delete previously indexed passages.</p>
      </Topic>
      <Topic title="Uploads and search">
        <p>The backend discards the original PDF after processing. Extracted passages, filenames, page numbers, and vectors are stored in the configured search services. Anyone with the browser ID can query its indexed passages.</p>
      </Topic>
      <Topic title="Answer generation">
        <p>If Gemini is enabled, the question and retrieved passages are sent to Google for generation. Otherwise, ChatQA can show relevant excerpts from the indexed text.</p>
        <p>If you enter your own Gemini key, it stays in this browser tab’s session and passes through the ChatQA server to Google on each query. The server uses it for that request and does not retain it. You can remove it in Settings.</p>
      </Topic>
    </InfoPage>
  );
}

export function UsagePolicy() {
  return (
    <InfoPage title="Usage Policy" intro="Use ChatQA to explore public documents you have permission to share.">
      <Topic title="Keep uploads public">
        <p>Use files with selectable text. Keep personal data, private records, confidential material, and credentials out of uploads, questions, and public issue reports.</p>
      </Topic>
      <Topic title="Check important answers">
        <p>Answers may be incomplete or incorrect. Compare them with the cited passage and page before relying on them.</p>
      </Topic>
      <Topic title="Respect demo limits">
        <p>File size, document length, and request rate limits keep the demo usable. Split large uploads into smaller batches and wait before retrying rate-limited requests.</p>
      </Topic>
    </InfoPage>
  );
}
