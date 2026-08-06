import { cn } from '../../lib/utils';
import {
  MOCK_BASE_WORKERS,
  WORKER_CATEGORIES,
  type MockBaseWorker,
  type WorkerCategory,
} from '../../state/myCrewsStore';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type WorkerPaletteProps = {
  selectedCategory: WorkerCategory;
  onCategoryChange: (category: WorkerCategory) => void;
  onAddWorker: (workerId: string) => void;
  className?: string;
  compact?: boolean;
};

export function WorkerPalette({
  selectedCategory,
  onCategoryChange,
  onAddWorker,
  className,
  compact = false,
}: WorkerPaletteProps) {
  const locale = useLocale();
  const workers = MOCK_BASE_WORKERS.filter(
    (worker) => worker.category === selectedCategory,
  );

  return (
    <div className={cn('crew-build-palette', className)}>
      <p className="ref-screen-kicker mb-2">
        {t(locale, 'myCrews.builder.paletteTitle')}
      </p>
      <div
        className="mb-3 flex flex-wrap gap-1.5"
        role="tablist"
        aria-label={t(locale, 'myCrews.builder.categories')}
      >
        {WORKER_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={selectedCategory === category}
            className={cn(
              'ref-filter !min-h-8 !px-2.5 !py-1 !text-[0.7rem]',
              selectedCategory === category &&
                'border-[var(--ref-purple)] bg-[rgb(138_85_245/0.12)] text-[var(--ref-text)]',
            )}
            onClick={() => onCategoryChange(category)}
          >
            {t(locale, `myCrews.builder.category.${category}`)}
          </button>
        ))}
      </div>

      <ul className={cn('crew-build-palette-list', compact && 'crew-build-palette-list--compact')}>
        {workers.map((worker) => (
          <li key={worker.id}>
            <WorkerPaletteItem worker={worker} onAdd={() => onAddWorker(worker.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function WorkerPaletteItem({
  worker,
  onAdd,
}: {
  worker: MockBaseWorker;
  onAdd: () => void;
}) {
  const locale = useLocale();
  return (
    <button type="button" className="crew-build-palette-item" onClick={onAdd}>
      <span className="crew-build-palette-icon" aria-hidden>
        {worker.icon}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold text-[var(--color-text)]">
          {worker.name}
        </span>
        <span className="block truncate text-xs text-[var(--color-text-muted)]">
          {worker.ability}
        </span>
      </span>
      <span className="crew-build-palette-add" aria-hidden>
        +
      </span>
      <span className="sr-only">
        {t(locale, 'myCrews.builder.addWorker').replace('{name}', worker.name)}
      </span>
    </button>
  );
}
