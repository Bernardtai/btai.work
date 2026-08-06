import { Plus } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { PixelButton } from '../buttons/PixelButton';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';
import type { MockUserCrew } from '../../state/myCrewsStore';
import { partitionMyCrewsByFavorite } from './partitionMyCrews';

export type MyCrewFilterId = 'all' | 'public' | 'private';

type MyCrewListPanelProps = {
  crews: MockUserCrew[];
  selectedCrewId?: string;
  filter: MyCrewFilterId;
  onFilterChange: (filter: MyCrewFilterId) => void;
  onSelectCrew: (crewId: string) => void;
  onAddCrew: () => void;
  bare?: boolean;
  className?: string;
};

function statusLabel(
  locale: ReturnType<typeof useLocale>,
  status: MockUserCrew['status'],
): string {
  if (status === 'draft') return t(locale, 'myCrews.statusDraft');
  if (status === 'published') return t(locale, 'myCrews.statusPublished');
  return t(locale, 'myCrews.statusReady');
}

function CrewListItem({
  crew,
  selected,
  onSelect,
}: {
  crew: MockUserCrew;
  selected: boolean;
  onSelect: () => void;
}) {
  const locale = useLocale();
  const stepLabel =
    crew.status === 'draft' && crew.steps.length === 0
      ? t(locale, 'myCrews.draftEmpty')
      : t(locale, 'myCrews.stepCount').replace('{n}', String(crew.steps.length));

  return (
    <li>
      <button
        type="button"
        className={cn('ref-activity w-full', selected && 'ref-activity-selected')}
        onClick={onSelect}
        data-crew-id={crew.id}
        data-favorite={crew.isFavorite ? 'true' : 'false'}
      >
        <div className="ref-activity-thumb ref-activity-thumb-plain text-xl" aria-hidden>
          {crew.icon}
        </div>
        <div>
          <h3>{crew.name}</h3>
          <p>{stepLabel}</p>
          <div className="ref-activity-meta">
            <Badge variant={crew.visibility === 'public' ? 'accent' : 'muted'}>
              {crew.visibility === 'public'
                ? t(locale, 'myCrews.visibilityPublic')
                : t(locale, 'myCrews.visibilityPrivate')}
            </Badge>
            <Badge variant="muted">{statusLabel(locale, crew.status)}</Badge>
          </div>
        </div>
      </button>
    </li>
  );
}

export function MyCrewListPanel({
  crews,
  selectedCrewId,
  filter,
  onFilterChange,
  onSelectCrew,
  onAddCrew,
  bare = false,
  className,
}: MyCrewListPanelProps) {
  const locale = useLocale();
  const { favorites, regular } = partitionMyCrewsByFavorite(crews);

  const filters: { id: MyCrewFilterId; label: string }[] = [
    { id: 'all', label: t(locale, 'myCrews.filterAll') },
    { id: 'public', label: t(locale, 'myCrews.filterPublic') },
    { id: 'private', label: t(locale, 'myCrews.filterPrivate') },
  ];

  const list = (
    <>
      <div className="mycrews-list-toolbar">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label={t(locale, 'myCrews.filters')}
        >
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={cn(
                'ref-filter !min-h-8 !px-2.5 !py-1 !text-[0.7rem]',
                filter === item.id &&
                  'border-[var(--ref-purple)] bg-[rgb(138_85_245/0.12)] text-[var(--ref-text)]',
              )}
              onClick={() => onFilterChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <PixelButton
          className="mycrews-add-crew-btn !min-h-8 !px-2.5 !py-1 !text-[0.7rem]"
          type="button"
          onClick={onAddCrew}
        >
          <Plus className="mycrews-add-crew-icon size-3.5 shrink-0" aria-hidden />
          <span>{t(locale, 'myCrews.add')}</span>
        </PixelButton>
      </div>

      {crews.length === 0 ? (
        <p className="ref-type-muted mycrews-list-empty px-2 py-6 text-center text-sm">
          {t(locale, 'myCrews.empty')}
        </p>
      ) : (
        <div className="mycrews-list-sections">
          {favorites.length > 0 ? (
            <section
              className="mycrews-list-section"
              aria-labelledby="mycrews-fav-heading"
              data-testid="mycrews-fav-section"
            >
              <h3 id="mycrews-fav-heading" className="mycrews-list-section-title">
                {t(locale, 'myCrews.favSection')}
              </h3>
              <ul className="ref-activity-list ref-my-crews-list">
                {favorites.map((crew) => (
                  <CrewListItem
                    key={crew.id}
                    crew={crew}
                    selected={crew.id === selectedCrewId}
                    onSelect={() => onSelectCrew(crew.id)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          <section
            className="mycrews-list-section"
            aria-labelledby="mycrews-regular-heading"
            data-testid="mycrews-regular-section"
          >
            {favorites.length > 0 ? (
              <h3 id="mycrews-regular-heading" className="mycrews-list-section-title">
                {t(locale, 'myCrews.title')}
              </h3>
            ) : (
              <h3 id="mycrews-regular-heading" className="sr-only">
                {t(locale, 'myCrews.title')}
              </h3>
            )}
            {regular.length === 0 && favorites.length > 0 ? null : (
              <ul className="ref-activity-list ref-my-crews-list">
                {regular.map((crew) => (
                  <CrewListItem
                    key={crew.id}
                    crew={crew}
                    selected={crew.id === selectedCrewId}
                    onSelect={() => onSelectCrew(crew.id)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );

  if (bare) {
    return (
      <div
        className={cn('app-mycrews-list-inner', className)}
        aria-label={t(locale, 'myCrews.title')}
      >
        {list}
      </div>
    );
  }

  return (
    <section className={cn('ref-panel ref-panel-pad', className)} aria-label={t(locale, 'myCrews.title')}>
      {list}
    </section>
  );
}
