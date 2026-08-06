import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CircleDashed,
  Download,
  Eye,
  Gem,
  LoaderCircle,
  Play,
  RotateCcw,
  Square,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PixelButton } from '../buttons/PixelButton';
import { HighContrastCard } from '../cards/HighContrastCard';
import { ShowcaseWorkerAvatar } from '../avatars/MiniavsAvatar';
import { ShowcaseSequenceChipButton } from '../avatars/ShowcaseSequenceChipButton';
import { ShowcaseBackButton } from '../showcase/ShowcaseBackButton';
import { ShowcasePromptInput } from '../showcase/ShowcasePromptInput';
import { useShowcaseToast } from '../showcase/ShowcaseToast';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type { MockTask, MockWorkerStatus, MockWorkerStep } from '../../lib/mockTasks';
import { crewPath, taskPath } from '../../lib/routes';
import { cn } from '../../lib/utils';
import {
  downloadTaskResult,
  rerunTask,
  runTask,
  setTaskRunInput,
  stopTask,
} from '../../state/tasksStore';

const workerPreviewSamples: Record<string, { title: string; body: string }> = {
  'pdf-ai-format': {
    title: 'structured.md',
    body: '# Q3 Strategy Brief\n## Executive summary\nRevenue grew 18% with margin expansion in core segments.',
  },
  'pdf-illustrate': {
    title: 'cover.png + section illus',
    body: 'Cover: flat modern gradient with title lockup.\nSection 1–4: 1200×800 PNG, flat icons + accent panels.',
  },
  'snow-animate': {
    title: 'snow-scene.mp4',
    body: '5s MP4 — dynamic snowfall with portrait limb reaction and music overlay.',
  },
};

function sortWorkersForProgress(workers: MockWorkerStep[]) {
  const running = workers.filter((worker) => worker.status === 'running');
  const waiting = workers.filter((worker) => worker.status === 'waiting');
  const failed = workers.filter((worker) => worker.status === 'failed');
  const done = workers.filter((worker) => worker.status === 'done');
  return [...running, ...waiting, ...failed, ...done];
}

function workerRowClassName(status: MockWorkerStatus) {
  return `ref-activity-worker-${status}`;
}

function workerProgressKicker(locale: ReturnType<typeof useLocale>, workers: MockWorkerStep[]) {
  const running = workers.find((worker) => worker.status === 'running');
  const waiting = workers.filter((worker) => worker.status === 'waiting');
  if (!running) return t(locale, 'tasks.workerTapDone');

  const runningSeq = workers.indexOf(running) + 1;
  const upNext = waiting.map((worker) => workers.indexOf(worker) + 1);
  const upNextLabel = upNext.length
    ? `${t(locale, 'tasks.workerUpNext')}: step ${upNext.join(', step ')}`
    : t(locale, 'tasks.workerNoPending');

  return `${t(locale, 'tasks.workerInProgress')}: step ${runningSeq} · ${upNextLabel}`;
}

function WorkerStatusBadge({ status }: { status: MockWorkerStatus }) {
  const locale = useLocale();
  return (
    <span className={`ref-worker-status ref-worker-${status}`}>
      {t(locale, `tasks.workerStatus.${status}`)}
    </span>
  );
}

function WorkerResultInline({ worker }: { worker: MockWorkerStep }) {
  const locale = useLocale();
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = workerPreviewSamples[worker.id];

  return (
    <motion.div
      className="ref-worker-result-inline"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
    >
      <p className="ref-worker-result-copy">{worker.result}</p>
      <div className="ref-result-preview">
        <CheckCircle2 aria-hidden />
        <span>{t(locale, 'tasks.resultReady')}</span>
        <PixelButton
          variant="primary"
          type="button"
          aria-expanded={previewOpen}
          onClick={() => setPreviewOpen((open) => !open)}
        >
          <Eye aria-hidden /> {t(locale, 'tasks.viewResult')}
        </PixelButton>
      </div>
      <AnimatePresence>
        {previewOpen ? (
          <motion.div
            className="ref-worker-result-dialog"
            role="dialog"
            aria-label={`${worker.name} result preview`}
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -4, height: 0 }}
          >
            <div className="ref-worker-result-dialog-head">
              <div>
                <p className="ref-screen-kicker">{t(locale, 'tasks.samplePreview')}</p>
                <h4>{preview?.title ?? `${worker.name} output`}</h4>
              </div>
              <button
                className="ref-worker-result-dialog-close"
                type="button"
                aria-label={t(locale, 'common.close')}
                onClick={() => setPreviewOpen(false)}
              >
                <XCircle aria-hidden />
              </button>
            </div>
            <pre className="ref-worker-result-dialog-body">{preview?.body ?? worker.result}</pre>
            <div className="ref-worker-result-dialog-actions">
              <PixelButton variant="primary" type="button">
                <Download aria-hidden /> {t(locale, 'tasks.downloadArtifact')}
              </PixelButton>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}

function TaskStatusBadge({ status }: { status: MockTask['status'] }) {
  const locale = useLocale();
  const config = {
    idle: { icon: CircleDashed, label: t(locale, 'task.queued') },
    running: { icon: LoaderCircle, label: t(locale, 'task.running') },
    done: { icon: CheckCircle2, label: t(locale, 'task.succeeded') },
    failed: { icon: XCircle, label: t(locale, 'task.failed') },
  } as const;
  const { icon: Icon, label } = config[status];

  return (
    <span
      className={`ref-status-badge ref-status-${status === 'done' ? 'done' : status}`}
    >
      <Icon className={status === 'running' ? 'ref-spinning-icon' : undefined} aria-hidden />
      {label}
    </span>
  );
}

type WorkerResultsPanelProps = {
  task: MockTask;
  /** Flat detail area without ref-panel wrapper (split layout right column). */
  bare?: boolean;
  className?: string;
  /** Mobile: icon-only back on the leftmost of the header row. */
  onBack?: () => void;
};

export function WorkerResultsPanel({
  task,
  bare = false,
  className,
  onBack,
}: WorkerResultsPanelProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const { toast } = useShowcaseToast();
  const pipelineWorkers = task.workers;
  const displayWorkers = sortWorkersForProgress(pipelineWorkers);
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);

  const isRunning = task.status === 'running';
  const isDone = task.status === 'done';
  const promptDisabled = isRunning || isDone;
  const crewIntroPath = task.crewSlug ? crewPath(task.crewSlug) : null;

  useEffect(() => {
    setExpandedWorkerId(null);
  }, [task.id]);

  function handleWorkerClick(worker: MockWorkerStep) {
    if (worker.status !== 'done') return;
    setExpandedWorkerId((current) => (current === worker.id ? null : worker.id));
  }

  function handleCrewIntro() {
    if (!crewIntroPath) return;
    navigate(crewIntroPath);
  }

  function handleRun() {
    runTask(task.id);
  }

  function handleStop() {
    stopTask(task.id);
  }

  function handleRerun() {
    const next = rerunTask(task.id);
    if (!next) return;
    navigate(taskPath(next.id));
  }

  function handleDownload() {
    // Prototype mock only — live UUID tasks redirect to TaskPage → GET /artifacts/:id/download.
    const ok = downloadTaskResult(task.id);
    if (!ok) return;
    toast({
      variant: 'success',
      title: t(locale, 'tasks.downloadReady'),
      message: t(locale, 'tasks.prototypeNote'),
    });
  }

  const runTrailingActions = (
    <>
      {isRunning ? (
        <PixelButton
          variant="secondary"
          type="button"
          className="tasks-run-btn"
          onClick={handleStop}
        >
          <Square aria-hidden />
          {t(locale, 'tasks.stop')}
        </PixelButton>
      ) : null}
      {isDone ? (
        <>
          <PixelButton
            variant="secondary"
            type="button"
            className="tasks-run-btn"
            onClick={handleRerun}
          >
            <RotateCcw aria-hidden />
            {t(locale, 'tasks.rerun')}
          </PixelButton>
          <PixelButton
            variant="primary"
            type="button"
            className="tasks-run-btn"
            onClick={handleDownload}
          >
            <Download aria-hidden />
            {t(locale, 'tasks.downloadResult')}
          </PixelButton>
        </>
      ) : null}
      {!isRunning && !isDone ? (
        <PixelButton
          variant="primary"
          type="button"
          className="tasks-run-btn"
          disabled={pipelineWorkers.length === 0}
          onClick={handleRun}
        >
          <Play aria-hidden />
          {t(locale, 'tasks.run')}
        </PixelButton>
      ) : null}
    </>
  );

  const content = (
    <>
      <header className="ref-detail-header tasks-detail-header">
        <div className="ref-detail-heading tasks-detail-heading">
          {onBack ? (
            <ShowcaseBackButton
              iconOnly
              label={t(locale, 'common.back')}
              className="tasks-detail-back"
              onClick={onBack}
            />
          ) : null}
          {crewIntroPath ? (
            <button
              type="button"
              className="ref-detail-icon ref-detail-icon-plain tasks-detail-icon tasks-detail-crew-link"
              aria-label={`${task.crew} — ${t(locale, 'tasks.openCrewIntro')}`}
              onClick={handleCrewIntro}
            >
              <task.icon />
            </button>
          ) : (
            <span className="ref-detail-icon ref-detail-icon-plain tasks-detail-icon" aria-hidden>
              <task.icon />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="ref-screen-kicker">{task.crew}</p>
            {crewIntroPath ? (
              <button
                type="button"
                className="tasks-detail-title-link"
                onClick={handleCrewIntro}
              >
                <span id="worker-results-title" className="tasks-detail-title truncate">
                  {task.title}
                </span>
              </button>
            ) : (
              <h2 id="worker-results-title" className="truncate">
                {task.title}
              </h2>
            )}
          </div>
        </div>
        <TaskStatusBadge status={task.status} />
      </header>

      <div className="tasks-run-block">
        <HighContrastCard padding="md" className="tasks-run-card">
          <ShowcasePromptInput
            value={task.runInput}
            onChange={(value) => setTaskRunInput(task.id, value)}
            disabled={promptDisabled}
            placeholder={t(locale, 'tasks.runPlaceholder')}
            aria-label={t(locale, 'tasks.runPlaceholder')}
            trailingActions={runTrailingActions}
          />
        </HighContrastCard>
      </div>

      <div className="ref-panel-section-head">
        <h3 className="ref-section-title">
          <span>{t(locale, 'tasks.workerSequence')}</span>
          <span className="ref-kicker">{workerProgressKicker(locale, pipelineWorkers)}</span>
        </h3>
      </div>

      <div className="ref-activity-list ref-worker-progress-list">
        {displayWorkers.map((worker) => {
          const sequence = pipelineWorkers.indexOf(worker) + 1;
          const isExpanded = expandedWorkerId === worker.id && worker.status === 'done';
          return (
            <div className="ref-worker-step" key={worker.id}>
              <button
                type="button"
                className={cn(
                  'ref-activity w-full',
                  isExpanded && 'ref-activity-selected',
                  workerRowClassName(worker.status),
                )}
                onClick={() => handleWorkerClick(worker)}
              >
                <ShowcaseWorkerAvatar seed={worker.id} alt={worker.name} />
                <div>
                  <h3>{worker.name} · {worker.role}</h3>
                  <p>{worker.description}</p>
                  <div className="ref-activity-meta">
                    {worker.credits ? (
                      <span>
                        <Gem aria-hidden /> {new Intl.NumberFormat(locale).format(worker.credits)}
                      </span>
                    ) : null}
                    <WorkerStatusBadge status={worker.status} />
                  </div>
                </div>
                <ShowcaseSequenceChipButton
                  sequence={sequence}
                  status={worker.status}
                />
              </button>
              <AnimatePresence>
                {isExpanded ? <WorkerResultInline key={worker.id} worker={worker} /> : null}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </>
  );

  if (bare) {
    return (
      <section
        className={cn('ref-worker-detail-bare', className)}
        aria-labelledby="worker-results-title"
      >
        {content}
      </section>
    );
  }

  return (
    <section className="ref-panel" aria-labelledby="worker-results-title">
      {content}
    </section>
  );
}
