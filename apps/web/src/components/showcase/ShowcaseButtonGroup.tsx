import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function ShowcaseButtonGroup({
  children,
  tight,
  className,
}: {
  children: ReactNode;
  tight?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('ref-button-group', tight && 'ref-button-group-tight', className)}>
      {children}
    </div>
  );
}
