import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { PixelButton } from '../buttons/PixelButton';
import { cn } from '../../lib/utils';

export type CrewBottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** Keep children mounted while closed so Crew run state survives. */
  keepMounted?: boolean;
  /** Primary action in the sticky footer (Start / Download). */
  primaryAction?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    loading?: boolean;
  } | null;
  className?: string;
};

/**
 * Mobile Crew workspace as a bottom sheet.
 * Sticky footer always shows Close; optional primary Start/Download beside it.
 */
export function CrewBottomSheet({
  open,
  onOpenChange,
  title,
  children,
  keepMounted = false,
  primaryAction,
  className,
}: CrewBottomSheetProps) {
  const locale = useLocale();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false);
    }

    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    closeRef.current?.focus();

    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open || !panelRef.current) return;

    const panel = panelRef.current;
    const focusable = panel.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;

    function onTab(event: KeyboardEvent) {
      if (event.key !== 'Tab' || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    panel.addEventListener('keydown', onTab);
    return () => panel.removeEventListener('keydown', onTab);
  }, [open]);

  if (!open && !keepMounted) return null;

  const sheet = (
    <div
      className="crew-bottom-sheet-backdrop"
      data-testid="crew-bottom-sheet-backdrop"
      data-open={open ? 'true' : 'false'}
      hidden={!open}
      onClick={() => onOpenChange(false)}
      role="presentation"
    >
      <div
        ref={panelRef}
        className={cn('crew-bottom-sheet-panel', className)}
        role="dialog"
        aria-modal={open}
        aria-labelledby={titleId}
        data-testid="crew-bottom-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="crew-bottom-sheet-handle" aria-hidden />
        <div className="crew-bottom-sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button
            ref={closeRef}
            type="button"
            className="crew-bottom-sheet-close"
            aria-label={t(locale, 'chat.splitView.closeCrew')}
            data-testid="crew-bottom-sheet-close-icon"
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="crew-bottom-sheet-body">{children}</div>

        <div className="crew-bottom-sheet-footer" data-testid="crew-bottom-sheet-footer">
          <PixelButton
            variant="secondary"
            className="min-h-[45px] flex-1"
            data-testid="crew-bottom-sheet-close"
            onClick={() => onOpenChange(false)}
          >
            {t(locale, 'chat.splitView.closeCrew')}
          </PixelButton>
          {primaryAction ? (
            <PixelButton
              variant="primary"
              className="min-h-[45px] flex-1"
              disabled={primaryAction.disabled || primaryAction.loading}
              data-testid="crew-bottom-sheet-primary"
              onClick={primaryAction.onClick}
            >
              {primaryAction.loading ? '…' : primaryAction.label}
            </PixelButton>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return sheet;
  return createPortal(sheet, document.body);
}
