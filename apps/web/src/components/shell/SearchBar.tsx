import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';
import { SearchIcon } from '../icons/NavIcons';

export type SearchBarProps = {
  /** `header` hides on mobile (desktop shell); `page` is full-width on all viewports. */
  variant?: 'header' | 'page';
};

export function SearchBar({ variant = 'header' }: SearchBarProps) {
  const locale = useLocale();
  const placeholderKey = variant === 'page' ? 'search.marketsPlaceholder' : 'search.placeholder';

  return (
    <label
      className={cn(
        'relative min-w-0',
        variant === 'header' && 'hidden max-w-md flex-1 lg:block',
        variant === 'page' && 'mb-6 block w-full',
      )}
    >
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
      <input
        type="search"
        placeholder={t(locale, placeholderKey)}
        className="w-full min-h-10 rounded-full border border-[var(--ref-line)] bg-[var(--ref-surface-raised)] py-2 pl-10 pr-4 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--ref-purple-light)]"
      />
    </label>
  );
}
