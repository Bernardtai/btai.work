import { Link, useNavigate } from 'react-router-dom';
import { HighContrastCard } from '../cards/HighContrastCard';
import { PixelButton } from '../buttons/PixelButton';
import { PillButton } from '../buttons/PillButton';
import { Badge } from '../ui/Badge';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { crewPath, crewRunPath, myCrewBuildPath } from '../../lib/routes';
import type { MockUserCrew } from '../../state/myCrewsStore';

export type MyCrewCardProps = {
  crew: MockUserCrew;
};

function statusLabel(locale: ReturnType<typeof useLocale>, status: MockUserCrew['status']): string {
  if (status === 'draft') return t(locale, 'myCrews.statusDraft');
  if (status === 'published') return t(locale, 'myCrews.statusPublished');
  return t(locale, 'myCrews.statusReady');
}

export function MyCrewCard({ crew }: MyCrewCardProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const canShare = crew.visibility === 'public' && crew.status !== 'draft';
  const stepLabel =
    crew.status === 'draft' && crew.steps.length === 0
      ? t(locale, 'myCrews.draftEmpty')
      : t(locale, 'myCrews.stepCount').replace('{n}', String(crew.steps.length));

  return (
    <HighContrastCard variant="elevated" padding="none" className="flex flex-col overflow-hidden">
      <div
        className="flex aspect-[16/9] w-full items-center justify-center bg-[var(--gradient-featured)] text-4xl"
        aria-hidden
      >
        {crew.icon}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-[var(--color-text)]">{crew.name}</h3>
          <Badge variant={crew.visibility === 'public' ? 'accent' : 'muted'}>
            {crew.visibility === 'public'
              ? t(locale, 'myCrews.visibilityPublic')
              : t(locale, 'myCrews.visibilityPrivate')}
          </Badge>
          <Badge variant="muted">{statusLabel(locale, crew.status)}</Badge>
        </div>
        <p className="mb-2 line-clamp-2 flex-1 text-sm text-[var(--color-text-muted)]">{crew.desc}</p>
        <p className="mb-3 font-display text-xs text-[var(--color-text-muted)]">{stepLabel}</p>
        <div className="mt-auto flex flex-wrap gap-2">
          <PixelButton
            className="!min-h-9 !px-3 !py-1.5 !text-xs"
            onClick={() => navigate(myCrewBuildPath(crew.id))}
          >
            {t(locale, 'myCrews.edit')}
          </PixelButton>
          {canShare ? (
            <>
              <PillButton
                className="!min-h-9 !px-3 !py-1.5 !text-xs"
                onClick={() => navigate(crewPath(crew.slug))}
              >
                {t(locale, 'myCrews.viewPublic')}
              </PillButton>
              {(crew.status === 'ready' || crew.status === 'published') ? (
                <Link
                  to={crewRunPath(crew.slug)}
                  className="inline-flex items-center text-xs font-bold text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
                >
                  {t(locale, 'myCrews.run')}
                </Link>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </HighContrastCard>
  );
}
