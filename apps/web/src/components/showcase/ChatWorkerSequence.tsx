import { Gem, Pencil, Play } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';
import { getWaitingCopy } from '../../lib/waitingCopy';
import { ClayWorkerAvatar } from '../3dtheme/ClayAvatar';
import { workerSequenceSkin, type ChatSkin } from '../3dtheme/clayChatSkin';
import { ShowcaseWorkerAvatar } from '../avatars/MiniavsAvatar';
import { ShowcaseSequenceChipButton } from '../avatars/ShowcaseSequenceChipButton';

/** Deduped "Name · Role" — identical strings render once. */
function formatWorkerHeading(name: string, role: string): string {
  const n = name.trim();
  const r = role.trim();
  if (!n) return r || 'Worker';
  if (!r || n === r) return n;
  return `${n} · ${r}`;
}

export type ChatWorkerStatus = 'waiting' | 'running' | 'done' | 'failed';

export type ChatWorkerStep = {
  id: string;
  name: string;
  role: string;
  /** Detailed model prompt shown under the worker row */
  description: string;
  status: ChatWorkerStatus;
  credits?: number;
  /** Human-readable activity label for the current phase (e.g. 組裝文件). */
  phaseLabel?: string | null;
  /** Waiting sub-state: geo_denied = role unavailable, geo_remapped = auto-remapped, capacity = system busy queue. */
  waitingReason?: 'geo_denied' | 'geo_remapped' | 'capacity' | null;
};

export type ChatWorkerSequenceMode = 'plan' | 'running' | 'done';

export type ChatWorkerSequenceLabels = {
  preparing?: string;
  inProgress?: string;
  upNext?: string;
  noPending?: string;
  finished?: string;
  failedCrew?: string;
  status?: Partial<Record<ChatWorkerStatus, string>>;
};

const DEFAULT_LABELS = {
  preparing: 'Preparing Crew…',
  inProgress: 'In progress: step {n} · {upNext}',
  upNext: 'Up next: step {steps}',
  noPending: 'No pending steps',
  finished: 'Crew finished · {n} Workers',
  failedCrew: 'Crew failed · {n} Workers',
  status: {
    waiting: 'Waiting',
    running: 'In progress',
    done: 'Done',
    failed: 'Failed',
  } satisfies Record<ChatWorkerStatus, string>,
};

function workerKicker(
  workers: ChatWorkerStep[],
  mode: ChatWorkerSequenceMode,
  planKicker?: string,
  labels?: ChatWorkerSequenceLabels,
) {
  const L = { ...DEFAULT_LABELS, ...labels, status: { ...DEFAULT_LABELS.status, ...labels?.status } };

  if (mode === 'plan') {
    return planKicker ?? `Ready to run · ${workers.length} Workers`;
  }

  const running = workers.find((worker) => worker.status === 'running');
  if (!running) {
    if (workers.some((worker) => worker.status === 'failed')) {
      return L.failedCrew.replace('{n}', String(workers.length));
    }
    const allDone = workers.every((worker) => worker.status === 'done');
    return allDone
      ? L.finished.replace('{n}', String(workers.length))
      : L.preparing;
  }

  const runningSeq = workers.indexOf(running) + 1;
  const total = workers.length;
  const kOverN = total > 0 ? `${runningSeq}/${total}` : String(runningSeq);
  const waiting = workers
    .filter((worker) => worker.status === 'waiting')
    .map((worker) => workers.indexOf(worker) + 1);

  const upNext = waiting.length
    ? L.upNext.replace('{steps}', waiting.join(', step '))
    : L.noPending;

  return L.inProgress
    .replace('{n}', kOverN)
    .replace('{upNext}', upNext);
}

function clayBadgeClass(status: ChatWorkerStatus, mode: ChatWorkerSequenceMode) {
  if (mode === 'plan') {
    return 'bg-clay-blue/20 text-clay-blue border-clay-blue/25';
  }

  switch (status) {
    case 'running':
      return 'bg-clay-warning/25 text-clay-warning border-clay-warning/30';
    case 'done':
      return 'bg-clay-success/20 text-clay-success border-clay-success/30';
    case 'failed':
      return 'bg-clay-danger/20 text-clay-danger border-clay-danger/30';
    default:
      return 'bg-clay-soft text-clay-muted border-clay-line/60';
  }
}

function clayStepTone(status: ChatWorkerStatus) {
  switch (status) {
    case 'done':
      return 'border-clay-success/35 bg-clay-success/10 text-clay-success';
    case 'running':
      return 'border-clay-warning/40 bg-clay-warning/12 text-clay-warning';
    case 'failed':
      return 'border-clay-danger/40 bg-clay-danger/12 text-clay-danger';
    default:
      return 'border-clay-line/70 bg-clay-soft/80 text-clay-accent';
  }
}

function WorkerStatusBadge({
  status,
  mode,
  queuedLabel = 'Queued',
  skin = 'showcase',
  statusLabels,
}: {
  status: ChatWorkerStatus;
  mode: ChatWorkerSequenceMode;
  queuedLabel?: string;
  skin?: ChatSkin;
  statusLabels?: Partial<Record<ChatWorkerStatus, string>>;
}) {
  const resolved = { ...DEFAULT_LABELS.status, ...statusLabels };

  if (skin === 'clay') {
    const c = workerSequenceSkin('clay');
    const label = mode === 'plan' ? queuedLabel : resolved[status];

    const isPulsing = mode !== 'plan' && status === 'running';

    return (
      <motion.span
        className={cn(c.badge, clayBadgeClass(status, mode))}
        animate={isPulsing ? { scale: [1, 1.045, 1], opacity: [1, 0.88, 1] } : { scale: 1, opacity: 1 }}
        transition={
          isPulsing
            ? { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
            : { type: 'spring', stiffness: 420, damping: 24 }
        }
      >
        {label}
      </motion.span>
    );
  }

  if (mode === 'plan') {
    return <span className="ref-worker-status ref-worker-waiting">{queuedLabel}</span>;
  }

  return (
    <span className={`ref-worker-status ref-worker-${status}`}>{resolved[status]}</span>
  );
}

function ClayStepChip({
  sequence,
  status,
}: {
  sequence: number;
  status: ChatWorkerStatus;
}) {
  const c = workerSequenceSkin('clay');
  const isRunning = status === 'running';

  return (
    <motion.span
      className={cn(c.stepChip, clayStepTone(status))}
      aria-label={`Step ${sequence}`}
      animate={
        isRunning
          ? { scale: [1, 1.06, 1], y: [0, -1, 0] }
          : status === 'done'
            ? { scale: [0.92, 1.08, 1] }
            : { scale: 1 }
      }
      transition={
        isRunning
          ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 420, damping: 18 }
      }
    >
      <span className={c.stepLabel}>Step</span>
      <span className={c.stepNum}>{sequence}</span>
    </motion.span>
  );
}

const clayRowVariants = {
  hidden: { opacity: 0, y: 12, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 380, damping: 22 },
  },
};

export type ChatQuoteDisplayStatus = 'idle' | 'loading' | 'ready' | 'error';

export function ChatWorkerSequence({
  workers,
  mode = 'plan',
  estimatedCredits,
  quoteStatus = 'idle',
  quoteEstimateLabel,
  quoteMaxLabel,
  quoteError,
  onRetryQuote,
  retryQuoteLabel = 'Retry quote',
  showActions = false,
  startDisabled = false,
  onEdit,
  onStart,
  editLabel = 'Edit the Crew',
  startLabel = 'Start',
  queuedLabel = 'Queued',
  planKicker,
  labels,
  skin = 'showcase',
  geoRemapNotice,
  geoRemapNoticeLabel,
  geoRemapNoticeRequoteLabel,
  waitingStatusCopy,
}: {
  workers: ChatWorkerStep[];
  mode?: ChatWorkerSequenceMode;
  estimatedCredits?: number | null;
  /** Quote preview state — Credits only (never rate/model/provider). */
  quoteStatus?: ChatQuoteDisplayStatus;
  /** e.g. "預估 3,333 Credits" — must use tabular nums via CSS */
  quoteEstimateLabel?: string | null;
  /** Optional secondary "最高預留 N Credits" */
  quoteMaxLabel?: string | null;
  quoteError?: string | null;
  onRetryQuote?: () => void;
  retryQuoteLabel?: string;
  showActions?: boolean;
  startDisabled?: boolean;
  onEdit?: () => void;
  onStart?: () => void;
  editLabel?: string;
  startLabel?: string;
  queuedLabel?: string;
  planKicker?: string;
  labels?: ChatWorkerSequenceLabels;
  skin?: ChatSkin;
  /** Role-forward notice when auto-remap happened on this quote. */
  geoRemapNotice?: Array<{ original_worker_ref: string; remapped_worker_ref: string; capability_class?: string }> | null;
  /** i18n label for geo remap notice (e.g. t('geo.remapAlternative')). */
  geoRemapNoticeLabel?: string | null;
  /** Optional re-quote CTA appended to the remap notice when a re-quote path exists. */
  geoRemapNoticeRequoteLabel?: string | null;
  /** Optional per-worker waiting status copy (overrides the default status label). */
  waitingStatusCopy?: Record<string, string> | null;
}) {
  const c = workerSequenceSkin(skin);
  const reducedMotion = useReducedMotion();
  const isClay = skin === 'clay';
  const animateClay = isClay && !reducedMotion;
  const showQuoteBlock = mode === 'plan' || quoteStatus === 'ready' || quoteStatus === 'loading' || quoteStatus === 'error';
  const resolvedEstimate =
    quoteEstimateLabel ??
    (estimatedCredits != null ? `${estimatedCredits.toLocaleString()} Credits` : null);

  return (
    <motion.div
      className={c.root}
      initial={animateClay ? { opacity: 0, y: 10, scale: 0.98 } : undefined}
      animate={animateClay ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={animateClay ? { type: 'spring', stiffness: 340, damping: 24 } : undefined}
      data-testid="crew-plan-card"
    >
      {showQuoteBlock ? (
        <div className="ref-chat-quote-top" data-testid="crew-quote-top">
          {quoteStatus === 'loading' ? (
            <div
              className="ref-chat-quote-skeleton"
              data-testid="crew-quote-skeleton"
              aria-busy="true"
              aria-label="Loading quote"
            />
          ) : null}
          {quoteStatus === 'ready' && resolvedEstimate ? (
            <motion.div
              className={c.estimate}
              initial={animateClay ? { opacity: 0, scale: 0.9 } : undefined}
              animate={animateClay ? { opacity: 1, scale: 1 } : undefined}
              transition={
                animateClay
                  ? { type: 'spring', stiffness: 420, damping: 20, delay: 0.08 }
                  : undefined
              }
            >
              <Gem className={c.estimateIcon || undefined} aria-hidden />
              <span className="tabular-nums" data-testid="crew-quote-estimated">
                {resolvedEstimate}
              </span>
              {quoteMaxLabel ? (
                <span className="ref-chat-quote-max tabular-nums" data-testid="crew-quote-max">
                  {quoteMaxLabel}
                </span>
              ) : null}
            </motion.div>
          ) : null}
          {quoteStatus === 'error' ? (
            <div className="ref-chat-quote-error" role="alert">
              <p className="ref-type-muted text-xs">{quoteError}</p>
              {onRetryQuote ? (
                <button
                  type="button"
                  className="ref-secondary-button ref-inline min-h-11"
                  onClick={onRetryQuote}
                  data-testid="crew-quote-retry"
                >
                  {retryQuoteLabel}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {geoRemapNotice && geoRemapNotice.length > 0 && geoRemapNoticeLabel ? (
        <div
          className="ref-geo-remap-notice text-xs ref-type-muted mt-2"
          data-testid="geo-remap-notice"
          role="status"
        >
          {geoRemapNoticeLabel}
          {geoRemapNoticeRequoteLabel ? (
            <button
              type="button"
              className="ml-1 underline text-xs ref-type-accent"
              data-testid="geo-remap-requote-btn"
            >
              {geoRemapNoticeRequoteLabel}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={c.head}>
        <p className={c.kicker}>{workerKicker(workers, mode, planKicker, labels)}</p>
      </div>

      <motion.div
        className={c.list}
        initial={animateClay ? 'hidden' : undefined}
        animate={animateClay ? 'visible' : undefined}
        variants={
          animateClay
            ? {
                hidden: {},
                visible: { transition: { staggerChildren: 0.07, delayChildren: 0.06 } },
              }
            : undefined
        }
      >
        {workers.map((worker, index) => {
          const rowStatus = mode === 'plan' ? 'waiting' : worker.status;
          const rowClass =
            skin === 'clay'
              ? cn(
                  c.row,
                  rowStatus === 'done' && c.rowDone,
                  rowStatus === 'running' && c.rowRunning,
                  rowStatus === 'waiting' && c.rowWaiting,
                  rowStatus === 'failed' && c.rowWaiting,
                )
              : `ref-chat-worker-row ref-activity-worker-${rowStatus === 'failed' ? 'waiting' : rowStatus}`;

          const RowTag = animateClay ? motion.div : 'div';

          return (
            <RowTag
              key={worker.id}
              className={rowClass}
              {...(animateClay
                ? {
                    variants: clayRowVariants,
                    layout: true,
                  }
                : {})}
            >
              {skin === 'clay' ? (
                <ClayWorkerAvatar seed={worker.id} alt={worker.name} status={rowStatus} size={40} />
              ) : (
                <ShowcaseWorkerAvatar seed={worker.id} alt={worker.name} />
              )}
              <div className={c.copy}>
                {skin === 'clay' ? (
                  <h4 className={c.name}>{formatWorkerHeading(worker.name, worker.role)}</h4>
                ) : (
                  <h4>{formatWorkerHeading(worker.name, worker.role)}</h4>
                )}
                <p className={c.prompt} data-testid="crew-worker-summary" title={worker.description}>
                  {worker.description}
                </p>
                {rowStatus === 'running' && worker.phaseLabel ? (
                  <p className={c.phaseLabel} data-testid="crew-worker-phase">
                    {worker.phaseLabel}
                  </p>
                ) : null}
                <div className={c.meta}>
                  {worker.credits ? (
                    <span className={isClay ? c.credit : undefined}>
                      <Gem className={isClay ? c.creditIcon : undefined} aria-hidden />{' '}
                      {worker.credits.toLocaleString()}
                    </span>
                  ) : null}
                  <WorkerStatusBadge
                    status={worker.status}
                    mode={mode}
                    queuedLabel={waitingStatusCopy?.[worker.id] ?? queuedLabel}
                    skin={skin}
                    statusLabels={labels?.status}
                  />
                </div>
              </div>
              {skin === 'clay' ? (
                <ClayStepChip
                  sequence={index + 1}
                  status={mode === 'plan' ? 'waiting' : worker.status}
                />
              ) : (
                <ShowcaseSequenceChipButton
                  sequence={index + 1}
                  status={mode === 'plan' ? 'waiting' : worker.status}
                />
              )}
            </RowTag>
          );
        })}
      </motion.div>

      {showActions ? (
        <motion.div
          className={c.actions}
          initial={animateClay ? { opacity: 0, y: 8 } : undefined}
          animate={animateClay ? { opacity: 1, y: 0 } : undefined}
          transition={animateClay ? { type: 'spring', stiffness: 360, damping: 22, delay: 0.28 } : undefined}
        >
          <motion.button
            className={c.editBtn}
            type="button"
            onClick={onEdit}
            whileHover={{ scale: 1.04, y: animateClay ? -1 : 0 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            <Pencil aria-hidden /> {editLabel}
          </motion.button>
          <motion.button
            className={skin === 'clay' ? c.startBtn : 'ref-white-button ref-inline'}
            type="button"
            disabled={startDisabled}
            onClick={onStart}
            data-testid="crew-run-start"
            whileHover={startDisabled ? undefined : { scale: 1.06, y: animateClay ? -2 : 0 }}
            whileTap={startDisabled ? undefined : { scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 440, damping: 20 }}
          >
            <Play aria-hidden /> {startLabel}
          </motion.button>
        </motion.div>
      ) : null}
    </motion.div>
  );
}
