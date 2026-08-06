import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { clayPanel, clayPanelPad } from './clayStyles';

export function ClayPanel({
  children,
  className,
  padded = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={cn(clayPanel, padded && clayPanelPad, className)}>
      {children}
    </section>
  );
}
