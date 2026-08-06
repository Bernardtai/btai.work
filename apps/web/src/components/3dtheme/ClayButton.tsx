import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

type ClayButtonVariant = 'primary' | 'secondary' | 'ghost';

const variantClass: Record<ClayButtonVariant, string> = {
  primary:
    'bg-gradient-to-br from-clay-accent-light to-clay-accent-deep text-white shadow-clay-soft hover:brightness-105',
  secondary:
    'bg-clay-raised text-clay-text border border-clay-line hover:bg-clay-soft',
  ghost: 'bg-transparent text-clay-accent hover:bg-clay-accent/10',
};

export function ClayButton({
  children,
  variant = 'primary',
  className,
  type = 'button',
  disabled,
  onClick,
}: {
  children: ReactNode;
  variant?: ClayButtonVariant;
  className?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-clay-pill px-4 py-2.5 text-sm font-bold transition',
        'disabled:cursor-not-allowed disabled:opacity-40',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-accent-light',
        variantClass[variant],
        className,
      )}
    >
      {children}
    </button>
  );
}
