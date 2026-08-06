import { useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronRight, Mic, Paperclip } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ClayButton } from './ClayButton';
import { ClayPanel } from './ClayPanel';
import { ClayUserAvatar } from './ClayAvatar';

export function ClayAiTaskPromptCard() {
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim()) return;
    setSubmitted(true);
  }

  return (
    <ClayPanel padded className="h-full">
      <div className="flex items-center gap-3">
        <ClayUserAvatar char="char01" />
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-clay-muted">Studio Creator</p>
          <p className="font-bold text-clay-text">What do you want me to do?</p>
        </div>
      </div>
      <form className="mt-4" onSubmit={handleSubmit}>
        <textarea
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setSubmitted(false);
          }}
          placeholder="Describe your goal, for example: create a 10-second product video, or write an 800-word brand story."
          aria-label="Describe what you want the AI to do"
          rows={3}
          className="w-full resize-none rounded-clay-sm border border-clay-line bg-clay-raised px-3 py-2 text-sm text-clay-text outline-none focus:border-clay-accent/50 focus:ring-2 focus:ring-clay-accent/15"
        />
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Attach a file"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-clay-line bg-clay-soft text-clay-muted"
            >
              <Paperclip className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              onClick={() => setListening((c) => !c)}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full border border-clay-line bg-clay-soft text-clay-muted',
                listening && 'border-clay-accent text-clay-accent',
              )}
            >
              <Mic className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <ClayButton type="submit" disabled={!prompt.trim()} className="text-xs">
            Start planning <ChevronRight className="h-4 w-4" aria-hidden />
          </ClayButton>
        </div>
      </form>
      {submitted ? (
        <p className="mt-3 flex items-center gap-2 rounded-clay-sm border border-clay-success/30 bg-clay-success/10 px-3 py-2 text-xs font-bold text-clay-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          Brief received. AI is preparing the plan.
        </p>
      ) : null}
    </ClayPanel>
  );
}