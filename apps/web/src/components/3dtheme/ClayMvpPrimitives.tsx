import { useState } from 'react';
import { Eye, LoaderCircle, Send, XCircle } from 'lucide-react';
import { ClayButton } from './ClayButton';
import { ClayPanel } from './ClayPanel';
import { ClayProgress } from './ClayProgress';
import { clayEyebrow } from './clayStyles';

export function ClayMvpPrimitives() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <section className="mb-8" aria-labelledby="clay-mvp-title">
      <div className="mb-4">
        <p className={clayEyebrow}>Theme foundations</p>
        <h2 id="clay-mvp-title" className="mt-2 text-2xl font-extrabold text-clay-text">
          MVP primitives
        </h2>
        <p className="mt-1 text-sm text-clay-muted leading-relaxed">
          Core Orange Clay atoms — type, buttons, progress, dialogs — the smallest theme building blocks.
        </p>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ClayPanel padded>
          <h3 className="mb-3 text-sm font-bold text-clay-text">Typography</h3>
          <p className="text-2xl font-extrabold tracking-tight text-clay-text">Clay display</p>
          <p className="mt-1 text-sm text-clay-muted">Body copy with warm muted tone for supporting text.</p>
        </ClayPanel>

        <ClayPanel padded>
          <h3 className="mb-3 text-sm font-bold text-clay-text">Buttons</h3>
          <div className="flex flex-wrap gap-2">
            <ClayButton>Primary</ClayButton>
            <ClayButton variant="secondary">Secondary</ClayButton>
            <ClayButton variant="ghost">Ghost</ClayButton>
          </div>
          <div className="mt-3 flex gap-2">
            <span className="flex h-9 w-12 items-center justify-center rounded-clay-pill bg-clay-success text-white">
              <Eye className="h-4 w-4" />
            </span>
            <span className="flex h-9 w-12 items-center justify-center rounded-clay-pill bg-clay-warning text-white">
              <LoaderCircle className="h-4 w-4 animate-spin" />
            </span>
            <span className="flex h-9 w-12 items-center justify-center rounded-clay-pill bg-clay-error text-white">
              <XCircle className="h-4 w-4" />
            </span>
          </div>
        </ClayPanel>

        <ClayPanel padded>
          <h3 className="mb-3 text-sm font-bold text-clay-text">Progress</h3>
          <ClayProgress value={68} />
          <p className="mt-2 text-xs text-clay-muted">68% complete</p>
        </ClayPanel>

        <ClayPanel padded>
          <h3 className="mb-3 text-sm font-bold text-clay-text">Dialog & sheet</h3>
          <div className="flex flex-wrap gap-2">
            <ClayButton variant="secondary" onClick={() => setDialogOpen(true)}>
              Open dialog
            </ClayButton>
            <ClayButton variant="secondary" onClick={() => setSheetOpen(true)}>
              Open sheet / dialog
            </ClayButton>
          </div>
          {dialogOpen ? (
            <div
              className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="clay-dialog-title"
            >
              <ClayPanel padded className="max-w-sm w-full">
                <p id="clay-dialog-title" className={clayEyebrow}>Clay dialog</p>
                <p className="mt-2 text-sm text-clay-text">Rounded surfaces and orange accent actions.</p>
                <div className="mt-4 flex justify-end gap-2">
                  <ClayButton variant="ghost" onClick={() => setDialogOpen(false)}>Cancel</ClayButton>
                  <ClayButton onClick={() => setDialogOpen(false)}>Confirm</ClayButton>
                </div>
              </ClayPanel>
            </div>
          ) : null}
          {sheetOpen ? (
            <div
              className="fixed inset-0 z-modal flex flex-col justify-end bg-black/50 md:items-center md:justify-center md:p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="clay-sheet-title"
              onClick={() => setSheetOpen(false)}
            >
              <div
                className="flex max-h-[80vh] w-full max-w-none flex-col overflow-hidden rounded-t-clay border border-b-0 border-clay-line/80 bg-clay-surface shadow-clay pb-[max(1rem,env(safe-area-inset-bottom))] md:max-w-md md:rounded-clay md:border md:pb-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 justify-center pt-3 pb-1 md:hidden" aria-hidden>
                  <span className="h-1 w-10 rounded-full bg-clay-line" />
                </div>
                <div className="shrink-0 border-b border-clay-line px-4 py-3">
                  <p
                    id="clay-sheet-title"
                    className="flex items-center gap-2 text-sm font-bold text-clay-text"
                  >
                    <Send className="h-4 w-4 text-clay-accent" aria-hidden />
                    Clay sheet / dialog
                  </p>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  <p className="text-sm text-clay-muted">
                    Mobile bottom sheet / desktop centered dialog — max 80vh with scrollable body.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {[
                      'Mobile: bottom-anchored, rounded top + drag handle',
                      'Desktop (md+): centered popup, rounded all sides',
                      'Plain surface header (no orange band)',
                      'Scrollable content when taller than 80vh',
                      'Safe-area padding on mobile; backdrop tap dismisses',
                    ].map((line) => (
                      <li
                        key={line}
                        className="rounded-clay-sm border border-clay-line bg-clay-soft px-3 py-2 text-xs font-bold text-clay-text"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 justify-end gap-2 border-t border-clay-line px-4 py-3">
                  <ClayButton variant="ghost" onClick={() => setSheetOpen(false)}>
                    Cancel
                  </ClayButton>
                  <ClayButton onClick={() => setSheetOpen(false)}>Done</ClayButton>
                </div>
              </div>
            </div>
          ) : null}
          <p className="mt-3 rounded-clay-sm border border-clay-success/30 bg-clay-success/10 px-3 py-2 text-xs font-bold text-clay-success">
            Toast: Crew plan saved
          </p>
        </ClayPanel>
      </div>
    </section>
  );
}
