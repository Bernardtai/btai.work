import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type MyCrewPanelDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children?: ReactNode;
  className?: string;
};

/** Mobile side drawer for panel-2 content (crew list or worker edit list). No enter/exit motion. */
export function MyCrewPanelDrawer({
  open,
  onOpenChange,
  title,
  children,
  className,
}: MyCrewPanelDrawerProps) {
  const locale = useLocale();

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
    <div className="mycrews-panel-drawer">
      <button
        type="button"
        className="mycrews-panel-drawer-backdrop"
        aria-label={t(locale, 'common.close')}
        onClick={() => onOpenChange(false)}
      />
      <aside
        className={cn('mycrews-panel-drawer-panel', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mycrews-panel-drawer-title"
      >
        <div className="mycrews-panel-drawer-head">
          <h2 id="mycrews-panel-drawer-title">{title}</h2>
          <button
            type="button"
            className="mycrews-panel-drawer-close"
            aria-label={t(locale, 'common.close')}
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mycrews-panel-drawer-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
