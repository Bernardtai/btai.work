import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

const paddingMap = { none: '', sm: 'ref-panel-pad !p-3', md: 'ref-panel-pad', lg: 'ref-panel-pad !p-6' } as const;

export type HighContrastCardProps = {
  variant?: 'elevated' | 'muted' | 'inset';
  padding?: keyof typeof paddingMap;
  shadow?: 'pixel' | 'pixel-sm' | 'none';
  border?: 'default' | 'strong';
  interactive?: boolean;
  children: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'children'>;

export function HighContrastCard({
  padding = 'md',
  interactive = false,
  children,
  className,
  ...rest
}: HighContrastCardProps) {
  return (
    <div
      className={cn(
        'ref-panel',
        paddingMap[padding],
        interactive && 'transition-transform motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
