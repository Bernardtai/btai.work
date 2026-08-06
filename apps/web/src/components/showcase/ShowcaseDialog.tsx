import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { cn } from '../../lib/utils';

export type ShowcaseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Optional control aligned top-right of the title row (e.g. rate button). */
  headerAside?: ReactNode;
  children?: ReactNode;
  /** Sticky Cancel / Save row — use with `variant="sheet"` for scrollable body. */
  footer?: ReactNode;
  /**
   * `modal` — centered narrow dialog (default).
   * `sheet` — mobile bottom sheet + desktop wide panel; scrollable body + sticky footer.
   */
  variant?: 'modal' | 'sheet';
  className?: string;
};

export function ShowcaseDialog({
  open,
  onOpenChange,
  title,
  description,
  headerAside,
  children,
  footer,
  variant = 'modal',
  className,
}: ShowcaseDialogProps) {
  const titleId = useId();
  const isDesktop = useIsDesktop();
  const isSheet = variant === 'sheet';
  const sheetMobile = isSheet && !isDesktop;
  const structured = isSheet || Boolean(footer);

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

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className={cn(
            'ref-dialog-backdrop',
            isSheet && 'ref-dialog-backdrop--sheet',
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            className={cn(
              'ref-dialog-panel',
              isSheet && 'ref-dialog-panel--sheet',
              structured && 'ref-dialog-panel--structured',
              className,
            )}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={
              sheetMobile
                ? { y: '100%' }
                : { opacity: 0, y: 12, scale: 0.98 }
            }
            animate={
              sheetMobile ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              sheetMobile
                ? { y: '100%' }
                : { opacity: 0, y: 8, scale: 0.98 }
            }
            transition={
              sheetMobile
                ? { type: 'spring', damping: 28, stiffness: 320 }
                : undefined
            }
            onClick={(event) => event.stopPropagation()}
          >
            {sheetMobile ? (
              <div className="ref-dialog-sheet-handle" aria-hidden />
            ) : null}
            {structured ? (
              <>
                <div className="ref-dialog-head">
                  <div className="ref-dialog-head-row">
                    <div className="ref-dialog-head-main">
                      <h2 id={titleId}>{title}</h2>
                      {description ? <p>{description}</p> : null}
                    </div>
                    {headerAside ? (
                      <div className="ref-dialog-head-aside">{headerAside}</div>
                    ) : null}
                  </div>
                </div>
                <div className="ref-dialog-body">{children}</div>
                {footer ? (
                  <div className="ref-dialog-footer">{footer}</div>
                ) : null}
              </>
            ) : (
              <>
                <h2 id={titleId}>{title}</h2>
                {description ? <p>{description}</p> : null}
                {children}
              </>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
