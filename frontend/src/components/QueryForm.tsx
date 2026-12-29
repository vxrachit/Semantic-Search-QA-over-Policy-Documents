import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
const QueryForm = ({ busy, onSubmit }: {
  busy: boolean;
  onSubmit: (question: string) => Promise<void>;
}) => {
  const [question, setQuestion] = useState('');
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || busy) return;
    setQuestion('');
    await onSubmit(prompt);
  };

  return (
    <Card className="shrink-0 rounded-2xl shadow-sm">
      <CardHeader className="p-4 pb-2 sm:px-5">
        <CardTitle className="text-base font-semibold">
          <Label htmlFor="question" className="text-base font-semibold">Ask a question</Label>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:px-5">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Textarea
            id="question"
            placeholder="What are the main requirements in this document?"
            value={question}
            maxLength={4000}
            onChange={event => setQuestion(event.target.value)}
            disabled={busy}
            rows={2}
            className="min-h-16 resize-y bg-background leading-relaxed"
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || !question.trim()} className="gap-2 rounded-full px-5">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}
              {busy ? 'Searching…' : 'Send question'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default QueryForm;
