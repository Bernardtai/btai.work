import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PixelButton } from '../components/buttons/PixelButton';
import { ShowcaseBackButton } from '../components/showcase/ShowcaseBackButton';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import {
  WorkerRunSequence,
  RunResultPanel,
  downloadArtifacts,
  fetchArtifactBytes,
  humanizeArtifactFilename,
  selectFinalArtifactIds,
  type RunArtifactView,
  type WorkerRunStep,
} from '../components/run';
import { useLocale } from '../hooks/useLocale';
import { api, type Task, type TaskStatus } from '../lib/api';
import { t } from '../i18n';
import {
  APP_CHATS_PATH,
  APP_HOME_PATH,
  APP_MARKETS_PATH,
  APP_TASKS_PATH,
  crewRunPath,
} from '../lib/routes';
import { mapTaskStepStatus } from '../components/chat/crewRunHelpers';
import {
  NeedsRequotePanel,
  buildNeedsRequoteView,
} from '../components/tasks/NeedsRequotePanel';

const POLL_MS = 2000;
const TERMINAL: TaskStatus[] = ['succeeded', 'failed', 'cancelled'];

function taskWorkers(task: Task): WorkerRunStep[] {
  const mapped = task.steps.map((step, index) => {
    const role = step.worker_id || `Worker ${index + 1}`;
    return {
      id: step.id,
      name: role,
      role,
      description: role,
      status: mapTaskStepStatus(step.status),
    };
  });
  // While task is active but steps still pending, show Step 1 as running.
  if (
    (task.status === 'queued' || task.status === 'running') &&
    mapped.length > 0 &&
    !mapped.some((w) => w.status === 'running' || w.status === 'done' || w.status === 'failed')
  ) {
    mapped[0] = { ...mapped[0]!, status: 'running' };
  }
  return mapped;
}

function sequenceMode(task: Task): 'plan' | 'running' | 'done' {
  if (task.status === 'queued' || task.status === 'running') return 'running';
  return 'done';
}

export function TaskPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { id: taskId } = useParams<{ id: string }>();
  const { toast } = useShowcaseToast();

  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [artifacts, setArtifacts] = useState<RunArtifactView[]>([]);
  const objectUrlsRef = useRef<string[]>([]);
  const finalArtifactIds = useMemo(
    () =>
      selectFinalArtifactIds({
        outputArtifactIds: task?.output_artifact_ids ?? [],
        checkpoints: task?.checkpoints,
      }),
    [task?.checkpoints, task?.output_artifact_ids],
  );

  useEffect(() => {
    if (!taskId) return;

    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const next = await api.getTask(taskId);
        if (cancelled) return;
        setTask(next);
        setError(null);
        setLoading(false);

        if (!TERMINAL.includes(next.status)) {
          timer = window.setTimeout(() => void poll(), POLL_MS);
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load task');
        setLoading(false);
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [taskId]);

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
      objectUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const ids = finalArtifactIds;
    if (task?.status !== 'succeeded' || ids.length === 0) {
      setArtifacts([]);
      return;
    }

    let cancelled = false;
    void (async () => {
      for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
      objectUrlsRef.current = [];
      const views: RunArtifactView[] = [];
      for (const id of ids) {
        try {
          const file = await fetchArtifactBytes(id);
          const objectUrl = URL.createObjectURL(file.blob);
          objectUrlsRef.current.push(objectUrl);
          views.push({
            id,
            mime: file.mime,
            title: humanizeArtifactFilename(
              file.filename,
              id,
              task.crew_title,
              file.mime,
            ),
            objectUrl,
          });
        } catch {
          views.push({
            id,
            mime: null,
            title: task.crew_title ?? t(locale, 'tasks.finalReady'),
          });
        }
      }
      if (!cancelled) setArtifacts(views);
    })();

    return () => {
      cancelled = true;
    };
  }, [finalArtifactIds, locale, task?.crew_title, task?.status]);

  const workers = useMemo(() => (task ? taskWorkers(task) : []), [task]);
  const mode = task ? sequenceMode(task) : 'plan';
  const isSucceeded = task?.status === 'succeeded';
  const isFailed = task?.status === 'failed';
  const needsRequoteView = task
    ? buildNeedsRequoteView({
        locale: locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW',
        error_code: task.error_code,
        error_message: task.error_message,
        failure_envelope: task.failure_envelope,
        checkpoints: task.checkpoints,
      })
    : null;

  const handleDownload = () => {
    const ids = finalArtifactIds;
    if (ids.length === 0) {
      toast({ variant: 'warning', title: t(locale, 'task.downloadPending') });
      return;
    }

    setDownloading(true);
    void downloadArtifacts(ids)
      .then(() => {
        toast({ variant: 'success', title: t(locale, 'task.downloadReady') });
      })
      .catch((err) => {
        toast({
          variant: 'error',
          title: t(locale, 'task.downloadFailed'),
          message: err instanceof Error ? err.message : undefined,
        });
      })
      .finally(() => setDownloading(false));
  };

  if (loading) {
    return (
      <section className="mx-auto max-w-lg">
        <ShowcaseSkeleton className="h-6 w-24" />
        <ShowcaseSkeleton className="mt-4 h-10 w-56" />
        <ShowcaseSkeleton className="mt-6 h-32 w-full" />
      </section>
    );
  }

  if (error || !task) {
    return (
      <section className="mx-auto max-w-lg">
        <p className="ref-type-muted">{error ?? t(locale, 'task.notFound')}</p>
        <PixelButton type="button" className="mt-4" onClick={() => navigate(APP_MARKETS_PATH)}>
          {t(locale, 'nav.markets')}
        </PixelButton>
      </section>
    );
  }

  const sequenceLabels = {
    preparing: t(locale, 'run.preparing'),
    inProgress: t(locale, 'run.inProgress'),
    upNext: t(locale, 'run.upNext'),
    noPending: t(locale, 'run.noPending'),
    finished: t(locale, 'run.finished'),
    failedCrew: t(locale, 'run.failedCrew'),
    status: {
      waiting: t(locale, 'run.status.waiting'),
      running: t(locale, 'run.status.running'),
      done: t(locale, 'run.status.done'),
      failed: t(locale, 'run.status.failed'),
    },
  };

  const resultLabels = {
    crewResult: t(locale, 'tasks.crewResult'),
    finalReady: t(locale, 'tasks.finalReady'),
    download: t(locale, 'task.download'),
    downloadZip: t(locale, 'run.downloadZip'),
    openFile: t(locale, 'run.openFile'),
    downloadFile: t(locale, 'run.downloadFile'),
    file: t(locale, 'run.file'),
    pdfFile: t(locale, 'run.pdfFile'),
    previewImage: t(locale, 'run.previewImage'),
    previewVideo: t(locale, 'run.previewVideo'),
    previewAudio: t(locale, 'run.previewAudio'),
  };

  return (
    <section className="mx-auto max-w-lg">
      <ShowcaseBackButton
        label={t(locale, 'common.back')}
        className="mb-4"
        onClick={() => navigate(APP_HOME_PATH)}
      />
      <p className="ref-screen-kicker">{t(locale, 'nav.tasks')}</p>
      <h1 className="ref-type-h2">{task.crew_title ?? task.crew_id}</h1>

      <div className="mt-6">
        <WorkerRunSequence
          workers={workers}
          mode={mode}
          planKicker={t(locale, 'chat.readyToRun').replace('{n}', String(workers.length))}
          queuedLabel={t(locale, 'chat.workerQueued')}
          labels={sequenceLabels}
        />
      </div>

      {isFailed && needsRequoteView ? (
        <NeedsRequotePanel
          view={needsRequoteView}
          onRequote={() => navigate(crewRunPath(task.crew_id))}
          onEdit={() => navigate(APP_CHATS_PATH)}
          onBack={() => navigate(APP_TASKS_PATH)}
        />
      ) : isFailed ? (
        <p className="ref-type-muted mt-3 text-sm text-[var(--color-danger,#ef4444)]" role="status">
          {task.error_message ?? t(locale, 'task.failed')}
        </p>
      ) : null}

      {!isFailed &&
      !isSucceeded &&
      task.generation &&
      (task.generation.user_phase === 'processing' ||
        task.generation.user_phase === 'delayed' ||
        task.generation.user_phase === 'review') ? (
        <div className="ref-type-muted mt-3 space-y-1 text-sm" role="status" aria-live="polite">
          <p>
            {task.generation.user_phase === 'delayed'
              ? t(locale, 'task.generationDelayed')
              : task.generation.user_phase === 'review'
                ? t(locale, 'task.generationReview')
                : t(locale, 'task.generationProcessing')}
          </p>
          {task.generation.next_check_at ? (
            <p>
              {t(locale, 'task.generationNextCheck').replace(
                '{time}',
                new Date(task.generation.next_check_at).toLocaleString(
                  locale === 'zh-CN' ? 'zh-CN' : locale === 'zh-TW' ? 'zh-TW' : 'en',
                ),
              )}
            </p>
          ) : null}
        </div>
      ) : null}

      {isSucceeded && finalArtifactIds.length > 0 ? (
        <RunResultPanel
          artifacts={artifacts}
          downloading={downloading}
          onDownload={handleDownload}
          labels={resultLabels}
        />
      ) : null}

      <div className="mt-4 flex flex-wrap gap-3">
        <PixelButton variant="secondary" type="button" onClick={() => navigate(APP_MARKETS_PATH)}>
          {t(locale, 'nav.markets')}
        </PixelButton>
        <Link to="/wallet" className="ref-secondary-button inline-flex items-center">
          {t(locale, 'nav.wallet')}
        </Link>
      </div>
    </section>
  );
}
