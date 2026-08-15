import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { FileUploadZone } from '../components/forms/FileUploadZone';
import { TextArea } from '../components/forms/FormFields';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { PixelButton } from '../components/buttons/PixelButton';
import { CreditEstimateChip } from '../components/crew/CreditEstimateChip';
import { CrewSubpageHeader } from '../components/crew/CrewSubpageHeader';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import { useBootstrap } from '../hooks/useBootstrap';
import { useLocale } from '../hooks/useLocale';
import { ApiError, api, uploadFile, type CrewSummary, type Quote } from '../lib/api';
import { resolveCrewTitle } from '../lib/crewDisplay';
import { crewPath, liveTaskPath } from '../lib/routes';
import { formatCredits, t } from '../i18n';
import { track } from '../lib/crewRunRegistry';
import { ensureCrewNotificationPermission } from '../lib/crewFinishNotification';
import {
  getMyCrewBySlug,
  mockUserCrewToSummary,
} from '../state/myCrewsStore';
import { resolveCrewRunInputMode } from '../lib/crewRunInput';

export function RunPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { id: crewId } = useParams<{ id: string }>();
  const { toast } = useShowcaseToast();
  const { refresh: refreshBootstrap } = useBootstrap();

  const [crew, setCrew] = useState<CrewSummary | null>(null);
  const [brief, setBrief] = useState('');
  const [assetId, setAssetId] = useState<string | null>(null);
  const [audioAssetId, setAudioAssetId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loadingCrew, setLoadingCrew] = useState(true);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const mockCrew = crewId ? getMyCrewBySlug(crewId) : undefined;
  // Local seed prototypes (non-API) stay blocked; hydrated API My Crews (`crew_*`) can Quote/Task.
  const isApiMyCrew = Boolean(mockCrew?.id.startsWith('crew_'));
  const isLocalOnlyMockCrew = Boolean(mockCrew && !isApiMyCrew);
  const quoteSourceId = mockCrew && isApiMyCrew ? mockCrew.id : crewId;
  const uploadConfig = (() => {
    try {
      return resolveCrewRunInputMode(crewId ?? '', {
        textOnly: isApiMyCrew || Boolean(crewId?.startsWith('crew_') || crewId?.startsWith('user.')),
      });
    } catch {
      // My-crew / unknown: fall back to text_brief mode via a known official key (official map itself stays fail-closed).
      return resolveCrewRunInputMode('official.structured-pdf-studio');
    }
  })();

  useEffect(() => {
    if (!crewId) return;
    setLoadingCrew(true);
    const mock = getMyCrewBySlug(crewId);
    if (mock) {
      setCrew(mockUserCrewToSummary(mock));
      setLoadingCrew(false);
      return;
    }
    api
      .getCrew(crewId)
      .then(setCrew)
      .catch(() => setCrew(null))
      .finally(() => setLoadingCrew(false));
  }, [crewId]);

  const refreshQuote = useCallback(async () => {
    if (!quoteSourceId || isLocalOnlyMockCrew) return;
    setLoadingQuote(true);
    try {
      const assetIds = [assetId, audioAssetId].filter(Boolean) as string[];
      const nextQuote = await api.createQuote({
        source_type: 'crew',
        source_id: quoteSourceId,
        input: {
          asset_ids: assetIds.length ? assetIds : undefined,
          text: brief.trim() || undefined,
          locale,
        },
      });
      setQuote(nextQuote);
    } catch (err) {
      setQuote(null);
      if (err instanceof ApiError && err.status === 402) {
        toast({ variant: 'warning', title: t(locale, 'errors.insufficient_credits') });
      }
    } finally {
      setLoadingQuote(false);
    }
  }, [assetId, audioAssetId, brief, quoteSourceId, isLocalOnlyMockCrew, locale, toast]);

  useEffect(() => {
    if (!quoteSourceId || loadingCrew || isLocalOnlyMockCrew) return;
    const timer = window.setTimeout(() => {
      void refreshQuote();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [quoteSourceId, isLocalOnlyMockCrew, loadingCrew, refreshQuote]);

  const handleFileSelect = async (file: File) => {
    setUploading(true);
    setFileName(file.name);
    try {
      const asset = await uploadFile(file, uploadConfig.purpose);
      setAssetId(asset.id);
      toast({ variant: 'success', title: t(locale, 'run.uploaded') });
    } catch (err) {
      setFileName(null);
      setAssetId(null);
      toast({
        variant: 'error',
        title: t(locale, 'run.uploadFailed'),
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleAudioSelect = async (file: File) => {
    setUploading(true);
    setAudioFileName(file.name);
    try {
      const asset = await uploadFile(file, uploadConfig.purpose);
      setAudioAssetId(asset.id);
      toast({ variant: 'success', title: t(locale, 'run.uploaded') });
    } catch (err) {
      setAudioFileName(null);
      setAudioAssetId(null);
      toast({
        variant: 'error',
        title: t(locale, 'run.uploadFailed'),
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!quote || !crewId) return;
    try {
      await ensureCrewNotificationPermission();
    } catch {
      // Permission prompt failure must not block the run.
    }
    setSubmitting(true);
    try {
      const assetIds = [assetId, audioAssetId].filter(Boolean) as string[];
      const task = await api.createTask({
        quote_id: quote.id,
        input: {
          asset_ids: assetIds.length ? assetIds : undefined,
          text: brief.trim() || undefined,
        },
      });
      track({
        taskId: task.id,
        url: liveTaskPath(task.id),
        crewTitle: crew ? resolveCrewTitle(locale, crew) : undefined,
      });
      await refreshBootstrap();
      toast({ variant: 'success', title: t(locale, 'run.started') });
      navigate(liveTaskPath(task.id));
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t(locale, 'run.startFailed');
      toast({
        variant: 'error',
        title: t(locale, 'run.startFailed'),
        message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCrew) {
    return (
      <section className="app-run w-full min-w-0">
        <ShowcaseSkeleton className="h-11 w-full" />
        <ShowcaseSkeleton className="mt-6 h-40 w-full" />
      </section>
    );
  }

  const title = crew ? resolveCrewTitle(locale, crew) : t(locale, 'nav.create');

  if (isLocalOnlyMockCrew) {
    return (
      <section className="app-run w-full min-w-0">
        <CrewSubpageHeader
          title={title}
          left={{
            icon: <ChevronLeft aria-hidden />,
            label: t(locale, 'crewDetail.backToCrew'),
            onClick: () => {
              if (crewId) navigate(crewPath(crewId));
              else navigate(-1);
            },
          }}
        />
        <HighContrastCard variant="elevated" className="mt-4 ref-panel-pad">
          <p className="ref-type-h3">{t(locale, 'myCrews.runSoonTitle')}</p>
          <p className="ref-type-muted mt-2">{t(locale, 'myCrews.runSoonDesc')}</p>
        </HighContrastCard>
      </section>
    );
  }

  return (
    <section className="app-run w-full min-w-0">
      <CrewSubpageHeader
        title={title}
        left={{
          icon: <ChevronLeft aria-hidden />,
          label: t(locale, 'crewDetail.backToCrew'),
          onClick: () => {
            if (crewId) navigate(crewPath(crewId));
            else navigate(-1);
          },
        }}
        right={
          <CreditEstimateChip
            credits={quote?.estimated_credits ?? crew?.estimated_credits_min ?? 0}
            loading={loadingQuote}
          />
        }
      />

      {uploadConfig.needsText ? (
        <HighContrastCard variant="inset" className="ref-panel-pad">
          <TextArea
            label={t(locale, 'run.brief')}
            placeholder={t(locale, 'run.briefPlaceholder')}
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
          />
        </HighContrastCard>
      ) : null}

      {uploadConfig.showUpload ? (
        <HighContrastCard
          variant="inset"
          className={`${uploadConfig.needsText ? 'mt-4 ' : ''}ref-panel-pad`}
        >
          <p className="ref-type-h3">
            {uploadConfig.needsVideo
              ? t(locale, 'run.uploadVideo')
              : uploadConfig.needsDocument
                ? t(locale, 'run.uploadDocument')
                : uploadConfig.needsImage
                  ? t(locale, 'run.upload')
                  : t(locale, 'run.uploadOptional')}
          </p>
          <p className="ref-type-muted mt-2">
            {uploadConfig.needsVideo
              ? t(locale, 'run.uploadVideoHint')
              : uploadConfig.needsDocument
                ? t(locale, 'run.uploadDocumentHint')
                : uploadConfig.needsImage
                  ? t(locale, 'run.uploadHint')
                  : t(locale, 'run.uploadOptionalHint')}
          </p>
          <div className="mt-4">
            <FileUploadZone
              accept={uploadConfig.accept}
              hint={t(locale, 'run.dropHint')}
              disabled={uploading}
              fileName={fileName}
              onFileSelect={(file) => void handleFileSelect(file)}
              onClear={() => {
                setFileName(null);
                setAssetId(null);
              }}
            />
          </div>
        </HighContrastCard>
      ) : null}

      {uploadConfig.purpose === 'video_audio_mux' ? (
        <HighContrastCard variant="inset" className="mt-4 ref-panel-pad">
          <p className="ref-type-h3">{t(locale, 'run.uploadAudioOptional')}</p>
          <p className="ref-type-muted mt-2">{t(locale, 'run.uploadAudioOptionalHint')}</p>
          <div className="mt-4">
            <FileUploadZone
              accept={uploadConfig.acceptAudio ?? 'audio/mpeg,.mp3'}
              hint={t(locale, 'run.dropHint')}
              disabled={uploading}
              fileName={audioFileName}
              onFileSelect={(file) => void handleAudioSelect(file)}
              onClear={() => {
                setAudioFileName(null);
                setAudioAssetId(null);
              }}
            />
          </div>
        </HighContrastCard>
      ) : null}

      {uploadConfig.needsImage && !uploadConfig.needsText ? (
        <HighContrastCard variant="inset" className="mt-4 ref-panel-pad">
          <TextArea
            label={t(locale, 'run.brief')}
            placeholder={t(locale, 'run.briefOptional')}
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
          />
        </HighContrastCard>
      ) : null}

      <HighContrastCard variant="elevated" className="mt-4 hidden ref-panel-pad lg:block">
        <p className="ref-type-muted">{t(locale, 'run.quote')}</p>
        {loadingQuote ? (
          <ShowcaseSkeleton className="mt-2 h-8 w-40" />
        ) : (
          <p className="ref-type-h2 mt-2">
            {formatCredits(locale, quote?.estimated_credits ?? 0)} {t(locale, 'credits.unit')}
          </p>
        )}
      </HighContrastCard>

      <PixelButton
        type="button"
        className="mt-6"
        loading={submitting}
        disabled={
          !quote ||
          loadingQuote ||
          uploading ||
          (uploadConfig.needsImage && !assetId) ||
          (uploadConfig.needsDocument && !assetId) ||
          (uploadConfig.needsVideo && !assetId) ||
          (uploadConfig.needsText && !brief.trim())
        }
        onClick={() => void handleSubmit()}
      >
        {t(locale, 'run.start')}
      </PixelButton>
    </section>
  );
}
