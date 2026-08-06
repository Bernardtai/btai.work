import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, LoaderCircle } from 'lucide-react';
import { useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { PixelButton } from '../components/buttons/PixelButton';
import { createCrewChatSession } from '../components/chat/chatSessions';
import { CrewActionsMenu } from '../components/crew/CrewActionsMenu';
import { CrewSubpageHeader } from '../components/crew/CrewSubpageHeader';
import { FeaturedCarousel } from '../components/patterns/FeaturedCarousel';
import { SectionHeader } from '../components/patterns/SectionHeader';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import { Badge } from '../components/ui/Badge';
import { useLocale } from '../hooks/useLocale';
import { api } from '../lib/api';
import {
  buildCrewInputQuestion,
  resolveCrewDetailBackTarget,
} from '../lib/crewChatLaunch';
import { resolveCrewTitle } from '../lib/crewDisplay';
import { getCrewDetailCopy, getCrewPreviewSlides } from '../lib/crewMarketing';
import {
  formatIoLabel,
  pickLocalized,
  resolveCrewDescription,
  resolveCrewMarketStatus,
  sampleArtifactKindLabel,
  type MarketsCrew,
} from '../lib/marketsCrews';
import { APP_MARKETS_PATH, chatSessionPath } from '../lib/routes';
import { t } from '../i18n';
import {
  getMyCrewBySlug,
  mockUserCrewToSummary,
} from '../state/myCrewsStore';
import { cn } from '../lib/utils';

export function CrewDetailPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const location = useLocation();
  const { toast } = useShowcaseToast();
  const { id: crewId } = useParams<{ id: string }>();
  const [crew, setCrew] = useState<MarketsCrew | null>(null);
  const [loading, setLoading] = useState(true);
  const [creatingChat, setCreatingChat] = useState(false);
  const creatingChatRef = useRef(false);

  useEffect(() => {
    if (!crewId) return;
    setLoading(true);
    const mock = getMyCrewBySlug(crewId);
    if (mock) {
      setCrew(mockUserCrewToSummary(mock));
      setLoading(false);
      return;
    }
    api
      .getCrew(crewId)
      .then((row) => setCrew(row as MarketsCrew))
      .catch(() => setCrew(null))
      .finally(() => setLoading(false));
  }, [crewId]);

  if (loading) {
    return (
      <section className="app-crew-detail w-full min-w-0" aria-busy="true">
        <ShowcaseSkeleton className="h-11 w-full" />
        <ShowcaseSkeleton className="mt-4 h-48 w-full" />
        <ShowcaseSkeleton className="mt-6 h-6 w-40" />
        <ShowcaseSkeleton className="mt-3 h-20 w-full" />
      </section>
    );
  }

  if (!crew || !crewId) {
    return (
      <section className="app-crew-detail w-full min-w-0">
        <p className="ref-type-muted">{t(locale, 'task.notFound')}</p>
      </section>
    );
  }

  const mockCrew = getMyCrewBySlug(crewId);
  const selectedCrewId = crewId;
  const title = resolveCrewTitle(locale, crew);
  const detailCopy = mockCrew
    ? {
        description: mockCrew.desc || t(locale, 'crewDetail.genericDescription'),
        expectations: [
          t(locale, 'crewDetail.genericExpect1'),
          t(locale, 'crewDetail.genericExpect2'),
          t(locale, 'crewDetail.genericExpect3'),
        ],
      }
    : getCrewDetailCopy(locale, crewId);
  const description =
    resolveCrewDescription(locale, crew, '') || detailCopy.description;
  const slides = getCrewPreviewSlides(locale, crew);
  const io = formatIoLabel(locale, crew, '→');
  const duration = pickLocalized(locale, crew.duration_label);
  const inputLabel = pickLocalized(locale, crew.input_label);
  const isOfficial = crewId.startsWith('official.');
  const marketStatus = resolveCrewMarketStatus(crew);
  const statusLabel =
    marketStatus === 'live_executable'
      ? t(locale, 'crews.statusLive')
      : marketStatus === 'sample_verified'
        ? t(locale, 'crews.statusSample')
        : t(locale, 'crews.statusBlocked');

  function handleBack() {
    const from = (location.state as { from?: unknown } | null)?.from;
    const target = resolveCrewDetailBackTarget(
      navigationType,
      typeof from === 'string' ? from : undefined,
    );
    if (target === -1) navigate(-1);
    else navigate(target);
  }

  async function handleBuild() {
    if (creatingChatRef.current) return;
    creatingChatRef.current = true;
    setCreatingChat(true);
    try {
      const chat = await createCrewChatSession({
        title,
        crewId: selectedCrewId,
        crewDescription: description,
        inputQuestion: buildCrewInputQuestion(locale, { title, inputLabel }),
      });
      navigate(chatSessionPath(chat.id), {
        state: {
          from: APP_MARKETS_PATH,
          crewId: selectedCrewId,
          crewTitle: title,
          crewDescription: description,
        },
      });
    } catch (error) {
      toast({
        variant: 'error',
        title: t(locale, 'run.startFailed'),
        message: error instanceof Error ? error.message : undefined,
      });
    } finally {
      creatingChatRef.current = false;
      setCreatingChat(false);
    }
  }

  return (
    <section className="app-crew-detail w-full min-w-0">
      <CrewSubpageHeader
        title={title}
        left={{
          icon: <ChevronLeft aria-hidden />,
          label: t(locale, 'common.back'),
          onClick: handleBack,
        }}
        right={isOfficial ? undefined : <CrewActionsMenu crewId={selectedCrewId} />}
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {isOfficial ? <Badge variant="accent">{t(locale, 'crew.official')}</Badge> : null}
        <Badge variant={marketStatus === 'live_executable' ? 'accent' : 'muted'}>
          {statusLabel}
        </Badge>
        {crew.trial_eligible ? (
          <Badge variant="muted">{t(locale, 'crews.trialBadge')}</Badge>
        ) : null}
        {io ? <Badge variant="muted">{io}</Badge> : null}
        {duration ? (
          <Badge variant="muted">
            {t(locale, 'crews.durationApprox')}: {duration}
          </Badge>
        ) : null}
      </div>

      <div className="mt-4 lg:mt-6">
        <SectionHeader title={t(locale, 'crewDetail.samplesTitle')} />
        <FeaturedCarousel
          bare
          slidesPerView={{ default: 1 }}
          items={slides.map((slide) => (
            <HighContrastCard
              key={slide.id}
              variant="elevated"
              padding="none"
              className="overflow-hidden"
            >
              {slide.url && !slide.is_scaffold ? (
                <div className="flex flex-col">
                  {slide.kind === 'video' ? (
                    <video
                      className="aspect-video w-full object-cover motion-safe:transition-opacity"
                      src={slide.url}
                      poster={slide.poster_url}
                      muted
                      playsInline
                      controls
                      preload="metadata"
                      aria-label={slide.label}
                    />
                  ) : (
                    <img
                      src={slide.url}
                      alt={slide.label}
                      className="aspect-video w-full object-cover"
                    />
                  )}
                  <div className="flex flex-col gap-2 px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="muted">{sampleArtifactKindLabel(locale, slide.kind)}</Badge>
                      {!slide.is_scaffold ? (
                        <Badge variant="muted">{t(locale, 'crews.statusSample')}</Badge>
                      ) : (
                        <Badge variant="muted">{t(locale, 'crews.statusBlocked')}</Badge>
                      )}
                      {slide.kind === 'video' && slide.audio_status === 'silent' ? (
                        <Badge variant="muted">{t(locale, 'crewDetail.sampleAudioSilent')}</Badge>
                      ) : null}
                      {slide.kind === 'video' && slide.audio_status === 'with_audio' ? (
                        <Badge variant="muted">{t(locale, 'crewDetail.sampleAudioPresent')}</Badge>
                      ) : null}
                    </div>
                    {slide.label ? (
                      <p className="text-xs text-[var(--color-text-muted)]" role="note">
                        {slide.label}
                      </p>
                    ) : null}
                    {slide.caption ? (
                      <p className="text-xs text-[var(--color-text-muted)]" role="note">
                        {slide.caption}
                      </p>
                    ) : null}
                    {slide.download_url ? (
                      <a
                        href={slide.download_url}
                        download
                        className="inline-flex w-fit items-center text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
                      >
                        {t(locale, 'crewDetail.downloadSample')}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    'flex aspect-video w-full flex-col items-center justify-center gap-2 p-4 text-center',
                    slide.surfaceClass,
                  )}
                >
                  <p className="text-sm font-semibold text-[var(--color-text)]">{slide.label}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {t(locale, 'crews.scaffoldNote')}
                  </p>
                </div>
              )}
            </HighContrastCard>
          ))}
        />
      </div>

      <div className="mt-6">
        <SectionHeader title={t(locale, 'crewDetail.description')} />
        <p className="ref-type-muted">{description}</p>
      </div>

      <div className="mt-6">
        <SectionHeader title={t(locale, 'crewDetail.whatToExpect')} />
        <ul className="crew-detail-expect-list">
          {detailCopy.expectations.map((item) => (
            <li key={item} className="ref-type-muted">
              {item}
            </li>
          ))}
        </ul>
      </div>

      {crew.executable ? (
        <>
          <div className="crew-detail-run-cta lg:hidden">
            <PixelButton className="w-full" disabled={creatingChat} onClick={handleBuild}>
              {creatingChat ? <LoaderCircle className="ref-spinning-icon" aria-hidden /> : null}
              {creatingChat ? t(locale, 'chat.planning') : t(locale, 'crewDetail.runCta')}
            </PixelButton>
          </div>
          <PixelButton
            className="crew-detail-run-cta-desktop mt-6"
            disabled={creatingChat}
            onClick={handleBuild}
          >
            {creatingChat ? <LoaderCircle className="ref-spinning-icon" aria-hidden /> : null}
            {creatingChat ? t(locale, 'chat.planning') : t(locale, 'crewDetail.runCta')}
          </PixelButton>
        </>
      ) : (
        <p className="mt-6 text-sm text-[var(--color-text-muted)]">{t(locale, 'crew.comingSoon')}</p>
      )}
    </section>
  );
}
