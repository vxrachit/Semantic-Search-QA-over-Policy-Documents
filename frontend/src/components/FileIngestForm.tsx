import { useRef, useState, type FormEvent } from 'react';
import { Archive, CheckCircle2, FileText, Loader2, UploadCloud, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getBrowserUserId } from '@/lib/browser-user-id';

const FileIngestForm = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [indexed, setIndexed] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const addFiles = (selection: FileList) => {
    const chosen = Array.from(selection);
    const pdfs = chosen.filter(file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    setError(pdfs.length < chosen.length ? 'Only PDF files can be added.' : '');
    if (pdfs.length > 0) {
      setIndexed('');
      setFiles(current => [...current, ...pdfs]);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!files.length || isUploading) return;
    setIsUploading(true);
    setError('');
    setIndexed('');

    try {
      const body = new FormData();
      body.append('user_id', getBrowserUserId());
      files.forEach(file => body.append('files', file));
      const response = await fetch(`${import.meta.env.VITE_API_URL ?? ''}/ingest`, { method: 'POST', body });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.status !== 'ingested') {
        throw new Error(typeof data?.detail === 'string' ? data.detail : 'Unable to index the selected files.');
      }
      setIndexed(`Indexed ${files.length} ${files.length === 1 ? 'PDF' : 'PDFs'} · ${data.chunks} passages`);
      setFiles([]);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to index the selected files.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Card className="rounded-2xl shadow-none">
      <CardHeader className="p-5 pb-4">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Archive className="size-[17px] text-primary" aria-hidden="true" />
          Documents
        </CardTitle>
        <CardDescription>Up to 3 PDFs, 3 MB each, 5 MB total, and 20 pages per file.</CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <form onSubmit={handleSubmit} className="space-y-4">
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInput.current?.click()}
            onDragOver={event => {
              event.preventDefault();
              if (!isUploading) setDragActive(true);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setDragActive(false);
              }
            }}
            onDrop={event => {
              event.preventDefault();
              setDragActive(false);
              if (!isUploading) addFiles(event.dataTransfer.files);
            }}
            className={`flex min-h-32 w-full flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${
              dragActive ? 'border-primary bg-accent' : 'border-border bg-background hover:border-primary/60 hover:bg-accent'
            }`}
          >
            <UploadCloud className="mb-2 size-5 text-primary" aria-hidden="true" />
            <span className="text-sm font-semibold">Drop PDFs here</span>
            <span className="mt-1 text-xs text-muted-foreground">or browse files</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".pdf,application/pdf"
            className="hidden"
            disabled={isUploading}
            onChange={event => {
              if (event.currentTarget.files) addFiles(event.currentTarget.files);
              event.currentTarget.value = '';
            }}
          />
          {files.length > 0 && (
            <ul aria-label="Selected PDFs" className="space-y-2">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg border bg-background p-2.5">
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium" title={file.name}>{file.name}</p>
                    <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={`Remove ${file.name}`}
                    disabled={isUploading}
                    onClick={() => setFiles(current => current.filter((_, position) => index !== position))}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button type="submit" variant="secondary" disabled={isUploading || !files.length} className="w-full gap-2">
            {isUploading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {isUploading ? 'Indexing PDFs…' : 'Index PDFs'}
          </Button>
          {error && <p role="alert" className="text-sm leading-relaxed text-destructive">{error}</p>}
          {indexed && (
            <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-success">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              {indexed}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
};

export default FileIngestForm;
