import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type PixelButtonVariant = 'primary' | 'secondary' | 'ghost';

export type PixelButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: PixelButtonVariant;
  loading?: boolean;
  children: ReactNode;
};

const variantClass: Record<PixelButtonVariant, string> = {
  primary: 'ref-white-button ref-inline',
  secondary: 'ref-secondary-button',
  ghost: 'ref-dialog-ghost',
};

export function PixelButton({
  variant = 'primary',
  loading,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: PixelButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(variantClass[variant], className)}
      {...props}
    >
      {loading ? (
        <span className="ref-spinning-icon inline-block size-3.5 rounded-full border-2 border-current/30 border-t-current" />
      ) : null}
      {children}
    </button>
  );
}
