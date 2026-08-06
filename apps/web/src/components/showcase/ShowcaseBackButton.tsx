import { ChevronLeft } from 'lucide-react';
import { cn } from '../../lib/utils';

export type ShowcaseBackButtonProps = {
  label?: string;
  /** Icon-only control; `label` is used as accessible name. */
  iconOnly?: boolean;
  variant?: 'panel' | 'gradient';
  onClick?: () => void;
  className?: string;
};

export function ShowcaseBackButton({
  label = 'Back',
  iconOnly = false,
  variant = 'panel',
  onClick,
  className,
}: ShowcaseBackButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'ref-back-button',
        iconOnly && 'ref-back-button-icon-only',
        variant === 'gradient' && 'ref-back-button-gradient',
        className,
      )}
      onClick={onClick}
      aria-label={iconOnly ? label : undefined}
    >
      <ChevronLeft aria-hidden />
      {iconOnly ? null : label}
    </button>
  );
}
