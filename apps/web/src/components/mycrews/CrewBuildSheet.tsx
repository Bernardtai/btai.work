import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export type CrewBuildSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children?: ReactNode;
  className?: string;
};

/** Mobile bottom sheet for worker palette / test status. No enter/exit motion. */
export function CrewBuildSheet({
  open,
  onOpenChange,
  title,
  children,
  className,
}: CrewBuildSheetProps) {
  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false);
    }

    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  return createPortal(
    <div className="crew-build-sheet-backdrop" onClick={() => onOpenChange(false)} role="presentation">
      <div
        className={cn('crew-build-sheet-panel', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="crew-build-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="crew-build-sheet-handle" aria-hidden />
        <div className="crew-build-sheet-head">
          <h2 id="crew-build-sheet-title">{title}</h2>
          <button
            type="button"
            className="crew-build-sheet-close"
            aria-label="Close"
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="crew-build-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
