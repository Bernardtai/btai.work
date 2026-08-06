import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type PillButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  children: ReactNode;
};

export function PillButton({
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: PillButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn('ref-credit', className)}
      {...props}
    >
      {loading ? (
        <span className="ref-spinning-icon inline-block size-3.5 rounded-full border-2 border-white/30 border-t-white" />
      ) : null}
      {children}
    </button>
  );
}
