import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type BadgeProps = {
  variant?: 'accent' | 'muted';
  children: ReactNode;
  className?: string;
};

export function Badge({ variant = 'muted', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold',
        variant === 'accent'
          ? 'bg-[var(--ref-purple)] text-white'
          : 'bg-[var(--ref-surface-soft)] text-[var(--color-text-muted)]',
        className,
      )}
    >
      {children}
    </span>
  );
}
