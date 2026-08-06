import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { ChevronRightIcon } from '../icons/NavIcons';

export type ListRowProps = {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  showChevron?: boolean;
  onClick?: () => void;
  className?: string;
};

export function ListRow({
  leading,
  title,
  subtitle,
  meta,
  trailing,
  showChevron = true,
  onClick,
  className,
}: ListRowProps) {
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 text-left',
        onClick && [
          'cursor-pointer transition-colors motion-reduce:transition-none',
          'hover:bg-[var(--color-bg-inset)]',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]',
        ],
        className,
      )}
    >
      {leading ? (
        <div className="size-12 shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-inset)] lg:rounded-[var(--radius-sm)]">
          {leading}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-[var(--color-text)]">{title}</p>
        {subtitle ? (
          <p className="truncate text-sm text-[var(--color-text-muted)]">{subtitle}</p>
        ) : null}
        {meta ? <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">{meta}</div> : null}
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
      {showChevron && !trailing ? (
        <ChevronRightIcon className="size-5 shrink-0 text-[var(--color-text-muted)]" />
      ) : null}
    </Wrapper>
  );
}
