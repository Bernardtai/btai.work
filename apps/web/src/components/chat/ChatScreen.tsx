import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { LoaderCircle, Mic, MoreHorizontal, Paperclip, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SHOWCASE_AI_SEED, ShowcaseUserAvatar } from '../avatars/MiniavsAvatar';
import { ShowcaseBackButton } from '../showcase/ShowcaseBackButton';
import { ChatChoiceButtons, type ChatChoice } from '../showcase/ChatChoiceButtons';
import {
  type ChatWorkerSequenceMode,
  type ChatWorkerStep,
} from '../showcase/ChatWorkerSequence';
import {
  WorkerRunSequence,
  RunResultPanel,
  downloadArtifacts,
  fetchArtifactBytes,
  humanizeArtifactFilename,
  selectFinalArtifactIds,
  type RunArtifactView,
} from '../run';
import { useAuth } from '../../hooks/useAuth';
import { useBootstrap } from '../../hooks/useBootstrap';
import {
  CLOUD_ATTACH_ACCEPT,
  useCloudAttachments,
} from '../../hooks/useCloudAttachments';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { ApiError, api, type PlannerResult } from '../../lib/api';
import { track } from '../../lib/crewRunRegistry';
import { ensureCrewNotificationPermission } from '../../lib/crewFinishNotification';
import { APP_CHATS_PATH, chatSessionPath, liveTaskPath, myCrewBuildPath, myCrewPath } from '../../lib/routes';
import { userDisplayName } from '../../lib/userDisplay';
import { PixelButton } from '../buttons/PixelButton';
import { useShowcaseToast } from '../showcase/ShowcaseToast';
import {
  appendChatSessionAssetIds,
  deleteChatSession,
  flushOptimisticMessages,
  formatChatTime,
  getChatSession,
  getChatSessionAssetIds,
  lastOrphanUserMessage,
  resumeOrphanPlannerTurn,
  getChatSessionAssetLabels,
  patchChatMessageCrewRun,
  pullChatSession,
  sendChatMessage,
  setChatSessionAssetIds,
  buildCrewFromChatSession,
  subscribeChatSessions,
  type ChatCrewRunPersist,
  type ChatMessage,
} from './chatSessions';
import { resolveChatListIconSrc } from './chatOutputType';
import { ChatHeaderActionsMenu } from './ChatHeaderActionsMenu';
import { CrewChatContext } from './CrewChatContext';
import { DeleteChatDialog } from './DeleteChatDialog';
import {
  CHAT_TASK_POLL_MS,
  CHAT_TASK_POLL_MAX_MS,
  CHAT_TASK_POLL_NETWORK_RETRIES,
  clearCachedCrewRun,
  clearCrewRunKickoff,
  crewPlanKey,
  crewPlanWorkersFromResult,
  crewRunFromAuthoritativeTask,
  getCachedCrewRun,
  isTerminalTaskStatus,
  markCrewRunKickoff,
  sequenceModeFromCrewRun,
  setCachedCrewRun,
  shouldResetCrewRunOnPlanChange,
  sleep,
  withOptimisticFirstRunning,
  type ChatCrewRunState,
} from './crewRunHelpers';
import { triggerCreditRefreshOnTerminalTask } from './creditRefresh';
import { chatWorkspaceClass, splitViewContainerClass } from './ChatSplitView';
import { CrewBottomSheet } from './CrewBottomSheet';
import {
  buildLocalRecoveryOffer,
  buildReplanRemainingRequestBody,
  mapReplanApiError,
  myCrewStepsToPlannerSteps,
  parseSwapChoiceId,
  type RecoveryOfferView,
} from './recoveryOffer';
import {
  getMyCrew,
  hydrateMyCrewById,
  setMyCrewsUiMode,
  subscribeMyCrews,
  toggleMyCrewFavorite,
} from '../../state/myCrewsStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import {
  shouldCelebrateTaskCompletion,
  type CompletionSource,
} from './completionCelebration';
import {
  clearCrewQuoteCache,
  crewQuoteCacheKey,
  emptyCrewQuoteState,
  formatEstimatedCreditsLabel,
  loadCrewQuotePreview,
  peekCachedCrewQuote,
  shouldRefreshCrewQuote,
  type CrewQuoteState,
} from './crewQuoteHelpers';
import { getWaitingCopy, waitingReasonKey } from '../../lib/waitingCopy';
import {
  NeedsRequotePanel,
  buildNeedsRequoteView,
} from '../tasks/NeedsRequotePanel';
import { CrewBuildSkeleton } from './CrewBuildSkeleton';
import { hasCrewPlanInMessages, shouldShowBuildCrewCta } from './buildCrewCtaVisibility';
import { CrewCtaProjection } from './CrewCtaProjection';
import { FeedbackWidget } from './FeedbackWidget';
import type { ConsumerTaskContract } from '../../lib/api';

/** Derive a single waitingReason from the task's failure_envelope and geo_remap state. */
function deriveWaitingReason(task: {
  failure_envelope?: ConsumerTaskContract['failure_envelope'] | null;
  /** If the back-end already performed an auto-remap for this step. */
  geoRemapped?: boolean;
}): 'geo_denied' | 'geo_remapped' | 'capacity' | null {
  const fe = task.failure_envelope;
  if (!fe) return null;
  const code = fe.error_code ?? '';
  // Geo-related codes
  if (code === 'WORKER_GEO_UNAVAILABLE' || code === 'NEEDS_REQUOTE' || fe.failure_kind === 'geo') {
    return task.geoRemapped ? 'geo_remapped' : 'geo_denied';
  }
  // Capacity-related codes
  if (code === 'RATE_LIMIT' || code === 'CAPACITY_WAITING' || code === 'QUEUED') return 'capacity';
  return null;
}

/** Apply waitingReason to waiting workers from a task's failure_envelope. */
function withWaitingReason(
  workers: ChatWorkerStep[],
  task: {
    failure_envelope?: ConsumerTaskContract['failure_envelope'] | null;
    geoRemapped?: boolean;
  },
): ChatWorkerStep[] {
  const reason = deriveWaitingReason(task);
  if (!reason) return workers;
  return workers.map(w =>
    w.status === 'waiting' ? { ...w, waitingReason: reason } : w,
  );
}

export type ChatScreenProps = {
  className?: string;
  sessionId?: string;
  initialMessages?: ChatMessage[];
  crewId?: string;
  crewTitle?: string;
  crewDescription?: string;
  /** R2 asset ids from Home attach (also merged into session cache). */
  initialAssetIds?: string[];
  variant?: 'panel' | 'fullscreen';
  onBack?: () => void;
};

const defaultAiGreeting = (locale: ReturnType<typeof useLocale>) =>
  t(locale, 'chat.initialAiGreeting');

function isLatestAiMessage(messages: ChatMessage[], messageId: string): boolean {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.sender === 'ai') return messages[i]!.id === messageId;
  }
  return false;
}

function clarificationStillOpen(messages: ChatMessage[], messageId: string): boolean {
  const idx = messages.findIndex((m) => m.id === messageId);
  if (idx < 0) return false;
  for (let i = idx + 1; i < messages.length; i += 1) {
    if (messages[i]?.sender === 'user') return false;
  }
  return true;
}

function ChatTypingIndicator({ label }: { label: string }) {
  return (
    <motion.article
      className="ref-chat-message ref-chat-message-ai"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
    >
      <ShowcaseUserAvatar variant="chat" alt="" seed={SHOWCASE_AI_SEED} />
      <div className="ref-chat-message-body">
        <span className="ref-chat-message-name">{label}</span>
        <div className="ref-chat-typing" aria-label={label}>
          <span />
          <span />
          <span />
        </div>
      </div>
    </motion.article>
  );
}

function CrewPlanCard({
  result,
  interactive,
  sessionId,
  messageId,
  initialCrewRun,
  assetIds,
  onModifyRequirement,
  layout = 'inline',
  onActionsChange,
  externalActions = false,
}: {
  result: Extract<PlannerResult, { kind: 'crew_plan' }>;
  interactive: boolean;
  sessionId?: string;
  messageId: string;
  initialCrewRun?: ChatCrewRunPersist | null;
  assetIds?: string[];
  onModifyRequirement: () => void;
  /** inline = inside chat bubble; workspace = desktop right pane / mobile sheet body */
  layout?: 'inline' | 'workspace';
  externalActions?: boolean;
  onActionsChange?: (actions: {
    canStart: boolean;
    canDownload: boolean;
    starting: boolean;
    downloading: boolean;
    startLabel: string;
    onStart: () => void;
    onDownload: () => void;
  }) => void;
}) {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const reducedMotion = useReducedMotion();
  const { refresh: refreshBootstrap } = useBootstrap();
  const runIdRef = useRef(0);
  const planKeyRef = useRef<string | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const celebratedTaskIdsRef = useRef(new Set<string>());

  const cached = getCachedCrewRun(messageId);
  const hydrated: ChatCrewRunState | null =
    cached ??
    (initialCrewRun
      ? {
          taskId: initialCrewRun.taskId,
          artifactId: initialCrewRun.artifactId,
          status: initialCrewRun.status,
          error: initialCrewRun.error,
          previewText: initialCrewRun.previewText,
          previewMime: initialCrewRun.previewMime,
          workers: initialCrewRun.workers,
        }
      : null);

  const [mode, setMode] = useState<ChatWorkerSequenceMode>(() =>
    sequenceModeFromCrewRun(hydrated),
  );
  const [workers, setWorkers] = useState<ChatWorkerStep[]>(() =>
    hydrated?.workers?.length
      ? hydrated.workers
      : crewPlanWorkersFromResult(result),
  );
  const [runError, setRunError] = useState<string | null>(hydrated?.error ?? null);
  const [starting, setStarting] = useState(false);
  const [resultArtifactIds, setResultArtifactIds] = useState<string[]>(() =>
    hydrated?.artifactId ? [hydrated.artifactId] : [],
  );
  const [artifacts, setArtifacts] = useState<RunArtifactView[]>([]);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  /** Live plan steps (may gain a recovery worker after HITL Yes). */
  const [liveResult, setLiveResult] = useState(result);
  const [recoveryOffer, setRecoveryOffer] = useState<RecoveryOfferView | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const recoveryOfferedForTaskRef = useRef<string | null>(null);
  const quoteCacheKey = crewQuoteCacheKey(sessionId, result.crew_id);
  const [quoteState, setQuoteState] = useState<CrewQuoteState>(() => {
    const cached = peekCachedCrewQuote(quoteCacheKey);
    if (cached) return cached;
    const session = sessionId ? getChatSession(sessionId) : undefined;
    const sessionQuoteId = session?.lastQuoteId ?? null;
    const sessionExpires = session?.lastQuoteExpiresAt ?? null;
    if (result.estimated_credits != null && sessionQuoteId) {
      const seeded: CrewQuoteState = {
        status: 'ready',
        quoteId: sessionQuoteId,
        estimatedCredits: result.estimated_credits,
        maxReservedCredits: result.estimated_credits,
        expiresAt: sessionExpires,
        error: null,
      };
      // Consumed / expired session quotes must not look Start-ready.
      if (shouldRefreshCrewQuote(seeded)) return emptyCrewQuoteState();
      return seeded;
    }
    if (result.estimated_credits != null) {
      return {
        status: 'ready',
        quoteId: null,
        estimatedCredits: result.estimated_credits,
        maxReservedCredits: result.estimated_credits,
        expiresAt: null,
        error: null,
      };
    }
    return emptyCrewQuoteState();
  });
  const quoteGenRef = useRef(0);

  useEffect(() => {
    setLiveResult(result);
  }, [result]);

  const collectQuoteInput = useCallback(() => {
    const brief =
      getChatSession(sessionId ?? '')?.messages
        ?.filter((m) => m.sender === 'user')
        .map((m) => m.text)
        .slice(-6)
        .join('\n')
        .trim() || liveResult.summary || liveResult.title;
    const typedAssetIds = [
      ...new Set(
        [
          ...(assetIds ?? []),
          ...(sessionId ? getChatSessionAssetIds(sessionId) : []),
          ...(sessionId ? getChatSession(sessionId)?.assetIds ?? [] : []),
        ].filter(Boolean),
      ),
    ];
    const legacyScraped =
      typedAssetIds.length === 0
        ? [
            ...new Set(
              (brief.match(/asset:([a-zA-Z0-9_-]{8,128})/gi) ?? [])
                .map((m) => m.replace(/^asset:/i, ''))
                .filter(Boolean),
            ),
          ]
        : [];
    return {
      brief,
      assetIds: [...new Set([...typedAssetIds, ...legacyScraped])],
    };
  }, [assetIds, liveResult.summary, liveResult.title, sessionId]);

  const refreshQuote = useCallback(
    async (force = false) => {
      if (!interactive || mode !== 'plan') return;
      const gen = ++quoteGenRef.current;
      setQuoteState((prev) => ({ ...prev, status: 'loading', error: null }));
      const input = collectQuoteInput();
      const next = await loadCrewQuotePreview({
        cacheKey: quoteCacheKey,
        force,
        create: () =>
          api.createQuote({
            source_type: 'crew',
            source_id: liveResult.crew_id,
            input: {
              text: input.brief,
              locale,
              asset_ids: input.assetIds.length ? input.assetIds : undefined,
            },
          }),
      });
      if (quoteGenRef.current !== gen) return;
      setQuoteState(next);
    },
    [
      collectQuoteInput,
      interactive,
      liveResult.crew_id,
      locale,
      mode,
      quoteCacheKey,
    ],
  );

  // After Crew persists: Quote preview only (never Reserve / Task).
  useEffect(() => {
    if (!interactive || mode !== 'plan') return;
    if (!shouldRefreshCrewQuote(quoteState) && quoteState.status === 'ready') return;
    void refreshQuote(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / crew change only
  }, [interactive, liveResult.crew_id, mode, quoteCacheKey]);

  const revokeObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  const persistRun = useCallback(
    (next: ChatCrewRunState) => {
      setCachedCrewRun(messageId, next);
      if (sessionId) {
        patchChatMessageCrewRun(sessionId, messageId, {
          taskId: next.taskId,
          artifactId: next.artifactId,
          status: next.status,
          error: next.error ?? null,
          previewText: next.previewText ?? null,
          previewMime: next.previewMime ?? null,
          workers: next.workers,
        });
      }
    },
    [messageId, sessionId],
  );

  useEffect(() => {
    const nextKey = crewPlanKey(result);
    if (
      !shouldResetCrewRunOnPlanChange(planKeyRef.current, nextKey, getCachedCrewRun(messageId))
    ) {
      planKeyRef.current = nextKey;
      return;
    }
    planKeyRef.current = nextKey;
    clearCachedCrewRun(messageId);
    revokeObjectUrls();
    setLiveResult(result);
    setWorkers(crewPlanWorkersFromResult(result));
    setMode('plan');
    setRunError(null);
    setRecoveryOffer(null);
    setStarting(false);
    setResultArtifactIds([]);
    setArtifacts([]);
    setDownloadStatus(null);
    setShowConfetti(false);
    recoveryOfferedForTaskRef.current = null;
    if (sessionId) patchChatMessageCrewRun(sessionId, messageId, null);
  }, [messageId, result, revokeObjectUrls, sessionId]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      revokeObjectUrls();
    };
  }, [revokeObjectUrls]);

  const loadArtifacts = useCallback(async (ids: string[]) => {
    revokeObjectUrls();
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
            liveResult.title,
            file.mime,
          ),
          previewText: null,
          objectUrl,
        });
      } catch {
        views.push({
          id,
          mime: null,
          title: liveResult.title || t(locale, 'tasks.finalReady'),
        });
      }
    }
    setArtifacts(views);
    const primary = views[0];
    return {
      previewText: primary?.previewText ?? null,
      previewMime: primary?.mime ?? null,
    };
  }, [liveResult.title, locale, revokeObjectUrls]);

  // Rehydrate artifact preview after remount when we have an id but no views yet.
  useEffect(() => {
    if (mode !== 'done' || resultArtifactIds.length === 0 || artifacts.length > 0) return;
    void loadArtifacts(resultArtifactIds);
  }, [artifacts.length, loadArtifacts, mode, resultArtifactIds]);

  const handleEdit = useCallback(async () => {
    await hydrateMyCrewById(liveResult.crew_id);
    setMyCrewsUiMode('edit');
    navigate(isDesktop ? myCrewPath(liveResult.crew_id) : myCrewBuildPath(liveResult.crew_id));
  }, [isDesktop, navigate, liveResult.crew_id]);

  const handleDownload = useCallback(async () => {
    if (resultArtifactIds.length === 0) {
      setDownloadStatus(t(locale, 'task.downloadPending'));
      return;
    }
    setDownloading(true);
    setDownloadStatus(null);
    try {
      await downloadArtifacts(resultArtifactIds);
      setDownloadStatus(t(locale, 'task.downloadReady'));
    } catch (err) {
      setDownloadStatus(
        err instanceof Error ? err.message : t(locale, 'task.downloadFailed'),
      );
    } finally {
      setDownloading(false);
    }
  }, [locale, resultArtifactIds]);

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

  const settleFromTask = useCallback(
    async (
      task: Awaited<ReturnType<typeof api.getTask>>,
      runId: number,
      source: CompletionSource,
    ): Promise<void> => {
      if (runIdRef.current !== runId) return;

      if (task.status === 'failed' || task.status === 'cancelled') {
        const nextWorkers = withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task);
        const message =
          task.error_message || task.error_code || t(locale, 'chat.runFailed');
        setWorkers(nextWorkers);
        setMode('done');
        setStarting(false);
        setRunError(message);
        persistRun({
          taskId: task.id,
          artifactId: null,
          status: 'failed',
          error: message,
          workers: nextWorkers,
        });
        // Trigger bootstrap refresh so CreditDisplay shows the settled balance.
        void triggerCreditRefreshOnTerminalTask(refreshBootstrap, task.status);
        // HITL: one recovery offer per failed task (not silent auto-chain).
        if (recoveryOfferedForTaskRef.current !== task.id) {
          recoveryOfferedForTaskRef.current = task.id;
          setRecoveryOffer(
            buildLocalRecoveryOffer({
              error_code: task.error_code,
              error_message: message,
              locale: locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW',
              failure_envelope: task.failure_envelope ?? null,
              task_id: task.id,
            }),
          );
        }
        return;
      }

      const artifactIds = selectFinalArtifactIds({
        outputArtifactIds: task.output_artifact_ids ?? [],
        checkpoints: task.checkpoints,
      });
      const nextWorkers = withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task);
      setResultArtifactIds(artifactIds);
      setWorkers(nextWorkers);
      setMode('done');
      setStarting(false);
      setRecoveryOffer(null);

      let preview: { previewText: string | null; previewMime: string | null } = {
        previewText: null,
        previewMime: null,
      };
      if (artifactIds.length > 0) {
        preview = await loadArtifacts(artifactIds);
        if (
          shouldCelebrateTaskCompletion({
            previousStatus: 'running',
            nextStatus: task.status,
            source,
            reducedMotion: Boolean(reducedMotion),
            alreadyCelebrated: celebratedTaskIdsRef.current.has(task.id),
          })
        ) {
          celebratedTaskIdsRef.current.add(task.id);
          setShowConfetti(true);
        }
      } else {
        setRunError(t(locale, 'task.downloadPending'));
      }

      persistRun({
        taskId: task.id,
        artifactId: artifactIds[0] ?? null,
        status: 'succeeded',
        error: artifactIds.length ? null : t(locale, 'task.downloadPending'),
        previewText: preview.previewText,
        previewMime: preview.previewMime,
        workers: nextWorkers,
      });
      // Trigger bootstrap refresh so CreditDisplay shows the settled balance.
      void triggerCreditRefreshOnTerminalTask(refreshBootstrap, task.status);
    },
    [loadArtifacts, locale, persistRun, reducedMotion, liveResult, refreshBootstrap],
  );

  /** Poll getTask until terminal — used by Start and remount resume. */
  const pollExistingTask = useCallback(
    async (
      taskId: string,
      runId: number,
      source: CompletionSource,
    ): Promise<void> => {
      let task = await api.getTask(taskId);
      if (runIdRef.current !== runId) return;

      const afterFetch = withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task);
      const seeded =
        afterFetch.some((w) => w.status === 'running' || w.status === 'done' || w.status === 'failed')
          ? afterFetch
          : withOptimisticFirstRunning(afterFetch);
      setWorkers(seeded);

      if (isTerminalTaskStatus(task.status)) {
        await settleFromTask(task, runId, source);
        return;
      }

      persistRun({
        taskId: task.id,
        artifactId: null,
        status: 'running',
        workers: seeded,
      });

      const pollStartedAt = Date.now();
      let networkFailures = 0;
      while (!isTerminalTaskStatus(task.status)) {
        await sleep(CHAT_TASK_POLL_MS);
        if (runIdRef.current !== runId) return;
        if (Date.now() - pollStartedAt > CHAT_TASK_POLL_MAX_MS) {
          // Soft-timeout: do NOT persist status=failed — server may still be running.
          const soft = t(locale, 'chat.runStillWorking');
          setMode('done');
          setStarting(false);
          setRunError(soft);
          persistRun({
            taskId: task.id,
            artifactId: null,
            status: 'running',
            error: soft,
            workers: withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task),
          });
          return;
        }
        try {
          task = await api.getTask(task.id);
          networkFailures = 0;
        } catch (err) {
          if (runIdRef.current !== runId) return;
          networkFailures += 1;
          if (networkFailures < CHAT_TASK_POLL_NETWORK_RETRIES) {
            // Exponential-ish backoff: 1.5s, 3s, 4.5s via loop sleep already; add extra.
            await sleep(CHAT_TASK_POLL_MS * networkFailures);
            continue;
          }
          const message =
            err instanceof ApiError
              ? `${err.code}: ${err.message}`
              : t(locale, 'chat.runPollOffline');
          setMode('done');
          setStarting(false);
          setRunError(message);
          // Keep running — transient network must not fake a server failure.
          persistRun({
            taskId: task.id,
            artifactId: null,
            status: 'running',
            error: message,
            workers: withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task),
          });
          return;
        }
        const nextWorkers = withWaitingReason(crewPlanWorkersFromResult(liveResult, task), task);
        setWorkers(nextWorkers);
        persistRun({
          taskId: task.id,
          artifactId: null,
          status: 'running',
          workers: nextWorkers,
        });
      }

      await settleFromTask(task, runId, source);
    },
    [locale, persistRun, liveResult, settleFromTask],
  );

  const handleStart = useCallback(async () => {
    if (starting) return;
    if (mode === 'running') return;
    // Quote required before Start — never auto-run; never Start without estimate.
    if (quoteState.status === 'loading') {
      setRunError(t(locale, 'chat.quoteNeedBeforeStart'));
      return;
    }
    if (quoteState.status === 'error' || shouldRefreshCrewQuote(quoteState)) {
      setRunError(t(locale, 'chat.quoteNeedBeforeStart'));
      void refreshQuote(true);
      return;
    }

    try {
      await ensureCrewNotificationPermission();
    } catch {
      // Permission prompt failure must not block the run.
    }

    setStarting(true);
    setRunError(null);
    setRecoveryOffer(null);
    setResultArtifactIds([]);
    setArtifacts([]);
    setDownloadStatus(null);
    setShowConfetti(false);
    setMode('running');
    const optimistic = withOptimisticFirstRunning(crewPlanWorkersFromResult(liveResult));
    setWorkers(optimistic);

    runIdRef.current += 1;
    const runId = runIdRef.current;

    persistRun({
      taskId: null,
      artifactId: null,
      status: 'running',
      error: null,
      workers: optimistic,
    });

    try {
      await hydrateMyCrewById(liveResult.crew_id);
      const input = collectQuoteInput();

      let quoteId = quoteState.quoteId;
      if (!quoteId || shouldRefreshCrewQuote(quoteState)) {
        const refreshed = await loadCrewQuotePreview({
          cacheKey: quoteCacheKey,
          force: true,
          create: () =>
            api.createQuote({
              source_type: 'crew',
              source_id: liveResult.crew_id,
              input: {
                text: input.brief,
                locale,
                asset_ids: input.assetIds.length ? input.assetIds : undefined,
              },
            }),
        });
        setQuoteState(refreshed);
        if (refreshed.status !== 'ready' || !refreshed.quoteId) {
          throw new Error(refreshed.error || 'QUOTE_FAILED');
        }
        quoteId = refreshed.quoteId;
      }

      if (!quoteId) {
        throw new Error('QUOTE_FAILED');
      }

      // Reserve + Task happen only here — user-initiated Start.
      const createTaskOnce = async (qid: string) =>
        api.createTask({
          quote_id: qid,
          input: {
            text: input.brief,
            asset_ids: input.assetIds.length ? input.assetIds : undefined,
          },
        });

      let task: Awaited<ReturnType<typeof api.createTask>>;
      try {
        task = await createTaskOnce(quoteId);
      } catch (firstErr) {
        // Stale preview quote (already consumed / expired / bad snapshot) → one fresh Quote retry.
        const staleQuote =
          firstErr instanceof ApiError &&
          (firstErr.code === 'QUOTE_NOT_ACTIVE' ||
            firstErr.code === 'QUOTE_EXPIRED' ||
            firstErr.code === 'SNAPSHOT_INVALID');
        if (!staleQuote) throw firstErr;
        clearCrewQuoteCache(quoteCacheKey);
        const refreshed = await loadCrewQuotePreview({
          cacheKey: quoteCacheKey,
          force: true,
          create: () =>
            api.createQuote({
              source_type: 'crew',
              source_id: liveResult.crew_id,
              input: {
                text: input.brief,
                locale,
                asset_ids: input.assetIds.length ? input.assetIds : undefined,
              },
            }),
        });
        setQuoteState(refreshed);
        if (refreshed.status !== 'ready' || !refreshed.quoteId) {
          throw firstErr;
        }
        task = await createTaskOnce(refreshed.quoteId);
      }

      track({
        taskId: task.id,
        url: sessionId ? chatSessionPath(sessionId) : liveTaskPath(task.id),
        crewTitle: liveResult.title,
      });

      if (runIdRef.current !== runId) return;
      const afterCreate = crewPlanWorkersFromResult(liveResult, task);
      // Keep Step 1 running if server still shows all pending.
      const seeded =
        afterCreate.some((w) => w.status === 'running' || w.status === 'done')
          ? afterCreate
          : withOptimisticFirstRunning(afterCreate);
      setWorkers(seeded);
      persistRun({
        taskId: task.id,
        artifactId: null,
        status: 'running',
        workers: seeded,
      });

      await pollExistingTask(task.id, runId, 'live');
    } catch (err) {
      if (runIdRef.current !== runId) return;
      setMode('done');
      setStarting(false);
      setWorkers(crewPlanWorkersFromResult(liveResult));
      const message =
        err instanceof ApiError
          ? err.code === 'QUOTE_NOT_ACTIVE' || err.code === 'QUOTE_EXPIRED'
            ? t(locale, 'chat.quoteStaleRetry')
            : err.code === 'SNAPSHOT_INVALID'
              ? t(locale, 'chat.quoteSnapshotInvalid')
              : err.code === 'IDEMPOTENCY_CONFLICT'
                ? t(locale, 'chat.taskIdempotencyConflict')
                : `${err.code}: ${err.message}`
          : t(locale, 'chat.runFailed');
      setRunError(message);
      persistRun({
        taskId: null,
        artifactId: null,
        status: 'failed',
        error: message,
        workers: crewPlanWorkersFromResult(liveResult),
      });
      if (recoveryOfferedForTaskRef.current !== 'quote-fail') {
        recoveryOfferedForTaskRef.current = 'quote-fail';
        setRecoveryOffer(
          buildLocalRecoveryOffer({
            error_code: err instanceof ApiError ? err.code : null,
            error_message: message,
            locale: locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW',
          }),
        );
      }
    }
  }, [
    collectQuoteInput,
    locale,
    mode,
    persistRun,
    pollExistingTask,
    liveResult,
    quoteCacheKey,
    quoteState,
    refreshQuote,
    sessionId,
    starting,
  ]);

  const handleRecoveryChoice = useCallback(
    async (choice: ChatChoice) => {
      if (!recoveryOffer || recoveryBusy) return;
      if (choice.id === 'recovery_no') {
        setRecoveryOffer(null);
        return;
      }
      // User-approved only — never silent paid rerun.
      if (choice.id === 'recovery_edit') {
        setRecoveryOffer(null);
        setMode('done');
        setRunError(null);
        return;
      }

      const swapRef = parseSwapChoiceId(choice.id);
      const isReplan =
        choice.id === 'recovery_replan' || Boolean(swapRef);
      if (isReplan) {
        if (!recoveryOffer.task_id) {
          setRunError(t(locale, 'chat.runFailed'));
          return;
        }
        if (swapRef && recoveryOffer.no_swap_available) {
          setRunError(
            mapReplanApiError({
              code: 'REPLAN_NO_CANDIDATE',
              locale: locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW',
            }),
          );
          return;
        }
        setRecoveryBusy(true);
        try {
          const body = buildReplanRemainingRequestBody({
            approval: true,
            replacement_worker_ref: swapRef,
          });
          const resumed = await api.replanRemainingTask(
            recoveryOffer.task_id,
            body,
          );
          setRecoveryOffer(null);
          setRunError(null);
          setStarting(true);
          setMode('running');
          clearCrewRunKickoff(messageId);
          persistRun({
            taskId: resumed.task.id,
            artifactId: resumed.preserved_artifact_ids[0] ?? null,
            status: 'running',
            error: null,
            workers: crewPlanWorkersFromResult(liveResult),
          });
          await pollExistingTask(resumed.task.id, runIdRef.current, 'live');
        } catch (err) {
          const loc = locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW';
          setRunError(
            err instanceof ApiError
              ? mapReplanApiError({
                  code: err.code,
                  message: err.message,
                  locale: loc,
                })
              : t(locale, 'chat.runFailed'),
          );
        } finally {
          setRecoveryBusy(false);
          setStarting(false);
        }
        return;
      }
      if (choice.id !== 'recovery_yes') return;

      setRecoveryBusy(true);
      try {
        // Generic retry_same / provider_error: return to plan for explicit re-Quote (no auto capture).
        if (
          recoveryOffer.reason === 'retry_same' ||
          recoveryOffer.reason === 'provider_error' ||
          recoveryOffer.reason === 'size_reject'
        ) {
          setMode('plan');
          setStarting(false);
          setRunError(null);
          setRecoveryOffer(null);
          clearCrewRunKickoff(messageId);
          persistRun({
            taskId: null,
            artifactId: recoveryOffer.preserved_artifact_ids?.[0] ?? null,
            status: 'idle',
            error: null,
            workers: crewPlanWorkersFromResult(liveResult),
          });
          return;
        }

        const appended = await api.appendMyCrewRecovery(liveResult.crew_id, {
          reason: recoveryOffer.reason,
          error_code: recoveryOffer.error_code,
          error_message: recoveryOffer.error_message,
          target_aspect: recoveryOffer.target_aspect,
        });

        const nextSteps = appended.crew.steps?.length
          ? myCrewStepsToPlannerSteps(appended.crew.steps)
          : liveResult.steps;
        const nextPlan = {
          ...liveResult,
          steps: nextSteps,
          estimated_credits: liveResult.estimated_credits,
        };
        setLiveResult(nextPlan);
        const nextWorkers = crewPlanWorkersFromResult(nextPlan);
        setWorkers(nextWorkers);
        setMode('plan');
        setStarting(false);
        setRunError(null);
        setRecoveryOffer(null);
        clearCrewRunKickoff(messageId);
        persistRun({
          taskId: null,
          artifactId: null,
          status: 'idle',
          error: null,
          workers: nextWorkers,
        });
        await hydrateMyCrewById(liveResult.crew_id);
      } catch (err) {
        setRunError(
          err instanceof ApiError
            ? `${err.code}: ${err.message}`
            : t(locale, 'chat.runFailed'),
        );
      } finally {
        setRecoveryBusy(false);
      }
    },
    [locale, liveResult, messageId, persistRun, pollExistingTask, recoveryBusy, recoveryOffer],
  );

  // Remount with status=running: resume poll when taskId exists; clear orphan
  // (running + null taskId). Kickoff must NOT block resume when taskId is known.
  const resumeStartedRef = useRef(false);
  useEffect(() => {
    if (!interactive) return;
    if (resumeStartedRef.current) return;
    const run = hydrated ?? getCachedCrewRun(messageId);
    if (run?.status !== 'running') return;
    resumeStartedRef.current = true;

    if (!run.taskId) {
      // Lost mid-create — drop back to plan so user can click Start again.
      clearCrewRunKickoff(messageId);
      setMode('plan');
      setStarting(false);
      setWorkers(crewPlanWorkersFromResult(result));
      persistRun({
        taskId: null,
        artifactId: null,
        status: 'idle',
        error: null,
        workers: crewPlanWorkersFromResult(result),
      });
      resumeStartedRef.current = false;
      return;
    }

    // Has taskId — always resume poll (even if kickoff was set by a prior mount).
    markCrewRunKickoff(messageId);
    setMode('running');
    setStarting(true);
    setWorkers(
      run.workers?.length
        ? run.workers
        : withOptimisticFirstRunning(crewPlanWorkersFromResult(result)),
    );
    runIdRef.current += 1;
    const runId = runIdRef.current;
    void pollExistingTask(run.taskId, runId, 'hydrate').catch(() => {
      if (runIdRef.current !== runId) return;
      setMode('done');
      setStarting(false);
      setRunError(t(locale, 'chat.runFailed'));
      persistRun({
        taskId: run.taskId,
        artifactId: null,
        status: 'failed',
        error: t(locale, 'chat.runFailed'),
        workers: run.workers,
      });
    });
  }, [hydrated, interactive, locale, messageId, persistRun, pollExistingTask, result]);

  // Reload / cold open: rehydrate from authoritative session.run_context.last_task_id
  // when local crewRun cache is missing or not yet terminal with artifacts.
  useEffect(() => {
    if (!interactive || !sessionId) return;
    const local = hydrated ?? getCachedCrewRun(messageId);
    if (local?.status === 'succeeded' && local.artifactId) return;
    if (local?.status === 'running' && local.taskId) return; // resume effect owns this

    let cancelled = false;

    void (async () => {
      try {
        // Prefer live session detail (store may not have run_context yet on cold open).
        const detail = await api.getChatSession(sessionId);
        if (cancelled) return;
        const lastTaskId =
          detail.run_context?.last_task_id ?? getChatSession(sessionId)?.lastTaskId ?? null;
        if (!lastTaskId) return;
        if (detail.crew_ref && detail.crew_ref !== result.crew_id) return;

        const task = await api.getTask(lastTaskId);
        if (cancelled) return;

        // Claim runId immediately before applying UI so Strict Mode effect
        // cleanup cannot invalidate an in-flight hydrate settle.
        runIdRef.current += 1;
        const runId = runIdRef.current;
        const mapped = crewRunFromAuthoritativeTask(task);
        if (mapped.status === 'running') {
          markCrewRunKickoff(messageId);
          setMode('running');
          setStarting(true);
          setWorkers(
            withOptimisticFirstRunning(crewPlanWorkersFromResult(liveResult, task)),
          );
          persistRun({
            taskId: task.id,
            artifactId: null,
            status: 'running',
            workers: withOptimisticFirstRunning(crewPlanWorkersFromResult(liveResult, task)),
          });
          await pollExistingTask(task.id, runId, 'hydrate');
          return;
        }
        await settleFromTask(task, runId, 'hydrate');
      } catch {
        // Leave Start visible; user can retry manually.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    hydrated,
    interactive,
    liveResult,
    messageId,
    persistRun,
    pollExistingTask,
    result.crew_id,
    sessionId,
    settleFromTask,
  ]);

  // Product: never auto-run after crew_plan — show Edit + Start and wait for user.
  // Crew already persisted server-side via POST build-crew; Quote is preview-only.

  const failed = Boolean(runError) && mode === 'done' && resultArtifactIds.length === 0;
  const showActions =
    !externalActions &&
    interactive &&
    (mode === 'plan' || (failed && !starting && !recoveryOffer));
  const startLabel = failed ? t(locale, 'chat.retryCrew') : t(locale, 'chat.runCrew');
  const quoteEstimateLabel =
    quoteState.estimatedCredits != null
      ? formatEstimatedCreditsLabel(
          quoteState.estimatedCredits,
          t(locale, 'chat.quoteEstimated'),
        )
      : null;
  const quoteMaxLabel =
    quoteState.maxReservedCredits != null &&
    quoteState.estimatedCredits != null &&
    quoteState.maxReservedCredits !== quoteState.estimatedCredits
      ? formatEstimatedCreditsLabel(
          quoteState.maxReservedCredits,
          t(locale, 'chat.quoteMaxReserved'),
        )
      : null;
  const needsRequoteView = recoveryOffer
    ? buildNeedsRequoteView({
        locale: locale === 'zh-CN' || locale === 'en' ? locale : 'zh-TW',
        error_code: recoveryOffer.error_code,
        failure_envelope: recoveryOffer.failure_envelope,
      })
    : null;

  const runStatus = (hydrated?.status ?? getCachedCrewRun(messageId)?.status ?? 'idle') as
    | 'idle'
    | 'running'
    | 'succeeded'
    | 'failed';
  const isWorkspace = layout === 'workspace';
  const splitCls = isWorkspace
    ? ''
    : splitViewContainerClass({
        runStatus,
        isDesktop,
      });
  const hasResultPanel = mode === 'done' && resultArtifactIds.length > 0;
  const showResultColumn = isWorkspace || hasResultPanel;

  useEffect(() => {
    if (!onActionsChange) return;
    const canStart =
      interactive && (mode === 'plan' || (failed && !starting && !recoveryOffer));
    onActionsChange({
      canStart,
      canDownload: hasResultPanel,
      starting,
      downloading,
      startLabel,
      onStart: () => {
        void handleStart();
      },
      onDownload: () => {
        void handleDownload();
      },
    });
  }, [
    onActionsChange,
    interactive,
    mode,
    failed,
    starting,
    recoveryOffer,
    hasResultPanel,
    downloading,
    startLabel,
    handleStart,
    handleDownload,
  ]);

  return (
    <div className={isWorkspace ? 'crew-workspace-panel' : 'mt-3'} data-testid="crew-plan-card">
      <div className={splitCls} data-testid="crew-plan-split-container">
        {/* LEFT / main: worker sequence + controls */}
        <div className="crew-plan-left-col">
          <WorkerRunSequence
            workers={workers}
            mode={mode}
            estimatedCredits={quoteState.estimatedCredits}
            quoteStatus={
              mode === 'plan'
                ? quoteState.status === 'idle'
                  ? 'loading'
                  : quoteState.status
                : quoteState.status === 'ready'
                  ? 'ready'
                  : 'idle'
            }
            quoteEstimateLabel={quoteEstimateLabel}
            quoteMaxLabel={quoteMaxLabel}
            quoteError={
              quoteState.status === 'error'
                ? t(locale, 'chat.quoteFailed')
                : null
            }
            onRetryQuote={() => void refreshQuote(true)}
            retryQuoteLabel={t(locale, 'chat.quoteRetry')}
            showActions={showActions}
            startDisabled={starting || recoveryBusy || quoteState.status === 'loading'}
            editLabel={t(locale, 'chat.editCrew')}
            startLabel={startLabel}
            queuedLabel={t(locale, 'chat.workerQueued')}
            planKicker={t(locale, 'chat.readyToRun').replace(
              '{n}',
              String(liveResult.steps.length),
            )}
            labels={sequenceLabels}
            onEdit={() => void handleEdit()}
            onStart={() => void handleStart()}
            geoRemapNotice={quoteState.geoRemapNotice}
            geoRemapNoticeLabel={quoteState.geoRemapNotice?.length ? t(locale, 'geo.remapAlternative') : null}
            geoRemapNoticeRequoteLabel={quoteState.geoRemapNotice?.length ? t(locale, 'geo.requestNewQuote') : null}
            waitingStatusCopy={
              workers.some(w => w.waitingReason)
                ? Object.fromEntries(
                    workers
                      .filter(w => w.waitingReason)
                      .map(w => [w.id, getWaitingCopy(w.waitingReason, (key) => t(locale, key)) ?? ''])
                  )
                : null
            }
          />
          {runError && !needsRequoteView ? (
            <p className="ref-type-muted mt-2 text-xs text-[var(--color-danger,var(--color-accent))]">
              {runError}
            </p>
          ) : null}
          {needsRequoteView && interactive ? (
            <NeedsRequotePanel
              view={needsRequoteView}
              onRequote={() => {
                clearCrewQuoteCache(quoteCacheKey);
                setQuoteState(emptyCrewQuoteState());
                setRecoveryOffer(null);
                setRunError(null);
                setMode('plan');
              }}
              onEdit={() => {
                setRecoveryOffer(null);
                setRunError(null);
                onModifyRequirement();
              }}
              onBack={() => navigate(APP_CHATS_PATH)}
            />
          ) : recoveryOffer && interactive ? (
            <div className="mt-3 space-y-2">
              <p className="ref-type-muted text-sm text-[var(--color-text)]">
                {recoveryOffer.summary}
              </p>
              <ChatChoiceButtons
                choices={recoveryOffer.options}
                disabled={recoveryBusy || starting}
                onSelect={(choice) => void handleRecoveryChoice(choice)}
              />
            </div>
          ) : null}
        </div>

        {/* RIGHT / result: preview + download (workspace always reserves this column on desktop inline split; workspace layout stacks below) */}
        {showResultColumn ? (
          <div className="crew-plan-right-col" data-testid="crew-plan-result-col">
            {hasResultPanel ? (
              <>
                <RunResultPanel
                  subtitle={liveResult.title}
                  artifacts={artifacts}
                  downloading={downloading}
                  downloadStatus={downloadStatus}
                  onDownload={() => void handleDownload()}
                  confetti={showConfetti}
                  onConfettiComplete={() => setShowConfetti(false)}
                  labels={resultLabels}
                  downloadReady={resultArtifactIds.length > 0}
                />
                <FeedbackWidget
                  locale={locale}
                  scope="task"
                  scopeId={hydrated?.taskId ?? liveResult.crew_id ?? sessionId}
                />
              </>
            ) : isWorkspace ? (
              <div className="crew-workspace-progress" data-testid="crew-workspace-progress">
                <p className="ref-type-muted text-sm">
                  {mode === 'running'
                    ? t(locale, 'tasks.crewAssembling')
                    : t(locale, 'chat.splitView.emptyBody')}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PlannerExtras({
  result,
  messageId,
  messages,
  sessionId,
  sending,
  onBuildCrew,
  onChoice,
  building,
  buildError,
  choiceError,
  assetIds,
  onModifyRequirement,
  taskContract,
  hideCrewPlan = false,
  crewPlanLayout = 'inline',
  crewPlanExternalActions = false,
  onCrewPlanActionsChange,
}: {
  result?: PlannerResult | null;
  messageId: string;
  messages: ChatMessage[];
  sessionId?: string;
  sending?: boolean;
  onBuildCrew?: () => void;
  onChoice?: (choice: ChatChoice) => void;
  building?: boolean;
  buildError?: string | null;
  choiceError?: string | null;
  assetIds?: string[];
  onModifyRequirement: () => void;
  taskContract?: ConsumerTaskContract | null;
  hideCrewPlan?: boolean;
  crewPlanLayout?: 'inline' | 'workspace';
  crewPlanExternalActions?: boolean;
  onCrewPlanActionsChange?: (actions: {
    canStart: boolean;
    canDownload: boolean;
    starting: boolean;
    downloading: boolean;
    startLabel: string;
    onStart: () => void;
    onDownload: () => void;
  }) => void;
}) {
  const locale = useLocale();
  if (!result) return null;

  // Official matches are no longer the Assistant product path — ignore legacy payloads.
  if (result.kind === 'matches') {
    return null;
  }

  if (result.kind === 'need_clarification' && result.options && result.options.length > 0) {
    const open = clarificationStillOpen(messages, messageId);
    if (!open) return null;

    const recId = result.recommended_choice_id;
    const recText = result.recommendation ?? '';
    const choices: ChatChoice[] = result.options.map((o) => {
      const fromFlag = Boolean(o.recommended || (recId && o.id === recId));
      // Historical payloads without recommended_choice_id: badge text-only when rec text agrees.
      const fromLegacy =
        !recId &&
        !o.recommended &&
        o.id === 'text-only' &&
        /text-only|text-first|無需插圖|无需插图|纯文字|純文字/i.test(recText);
      return {
        id: o.id,
        label: o.label,
        recommended: fromFlag || fromLegacy,
      };
    });

    return (
      <div className="mt-2">
        <ChatChoiceButtons
          choices={choices}
          disabled={sending || !sessionId || !isLatestAiMessage(messages, messageId)}
          recommendedLabel={t(locale, 'chat.choiceRecommended')}
          onSelect={(choice) => onChoice?.(choice)}
        />
        {choiceError && isLatestAiMessage(messages, messageId) ? (
          <p className="ref-chat-choice-error" role="alert">
            {choiceError}
          </p>
        ) : null}
      </div>
    );
  }

  if (result.kind === 'crew_plan' && result.steps.length > 0) {
    if (hideCrewPlan) return null;
    const message = messages.find((m) => m.id === messageId);
    return (
      <CrewPlanCard
        key={messageId}
        result={result}
        interactive={isLatestAiMessage(messages, messageId)}
        sessionId={sessionId}
        messageId={messageId}
        initialCrewRun={message?.crewRun}
        assetIds={assetIds}
        onModifyRequirement={onModifyRequirement}
        layout={crewPlanLayout}
        externalActions={crewPlanExternalActions}
        onActionsChange={onCrewPlanActionsChange}
      />
    );
  }

  if (result.kind === 'no_match' && result.build_crew_cta) {
    if (
      !shouldShowBuildCrewCta({
        result,
        messages,
        messageId,
        building: Boolean(building),
        isLatestAiMessage: isLatestAiMessage(messages, messageId),
      })
    ) {
      return null;
    }

    return (
      <div className="mt-3 flex flex-col gap-2">
        <p className="ref-type-muted text-sm">{t(locale, 'chat.buildCrewReady')}</p>
        <CrewCtaProjection contract={taskContract ?? null} />
        <PixelButton
          variant="primary"
          className="min-h-[45px] w-full sm:w-auto"
          disabled={!sessionId || building}
          onClick={() => onBuildCrew?.()}
          data-testid="build-crew-cta"
        >
          {building ? t(locale, 'chat.buildCrewBuilding') : t(locale, 'chat.buildCrewCta')}
        </PixelButton>
        {buildError ? (
          <div className="flex flex-col gap-2">
            <p
              className="ref-type-muted text-xs text-[var(--color-danger,var(--color-accent))]"
              role="alert"
            >
              {buildError}
            </p>
            <PixelButton
              variant="secondary"
              className="min-h-[45px] w-full sm:w-auto"
              disabled={!sessionId || building}
              onClick={() => onBuildCrew?.()}
              data-testid="build-crew-retry"
            >
              {t(locale, 'chat.buildCrewErrorRetry')}
            </PixelButton>
          </div>
        ) : null}
      </div>
    );
  }

  return null;
}

export function ChatScreen({
  className = '',
  sessionId,
  initialMessages,
  crewId,
  crewTitle,
  crewDescription,
  initialAssetIds,
  variant = 'panel',
  onBack,
}: ChatScreenProps) {
  const locale = useLocale();
  const { session } = useAuth();
  const { toast } = useShowcaseToast();
  const userName = session ? userDisplayName(session.user) : t(locale, 'home.guest');

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (initialMessages?.length) return initialMessages;
    if (sessionId) {
      const cached = getChatSession(sessionId)?.messages;
      if (cached?.length) return cached;
    }
    return [
      {
        id: 'greeting',
        sender: 'ai',
        text: defaultAiGreeting(locale),
        time: formatChatTime(new Date()),
      },
    ];
  });
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(() =>
    Boolean(lastOrphanUserMessage(sessionId ? getChatSession(sessionId) : undefined)),
  );
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const buildingRef = useRef(false);
  const buildIdempotencyRef = useRef(crypto.randomUUID());
  const crewPlanFocusRef = useRef<HTMLDivElement>(null);
  const [sessionAssetIds, setSessionAssetIds] = useState<string[]>(() => {
    const fromSession = sessionId ? getChatSessionAssetIds(sessionId) : [];
    return [...new Set([...(initialAssetIds ?? []), ...fromSession])];
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [favoritePending, setFavoritePending] = useState(false);
  const [headerIconSrc, setHeaderIconSrc] = useState('/file-icons/md.svg');
  const [crewSheetOpen, setCrewSheetOpen] = useState(false);
  const [crewActions, setCrewActions] = useState<{
    canStart: boolean;
    canDownload: boolean;
    starting: boolean;
    downloading: boolean;
    startLabel: string;
    onStart: () => void;
    onDownload: () => void;
  } | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();

  const chatSession = useSyncExternalStore(
    subscribeChatSessions,
    () => (sessionId ? getChatSession(sessionId) : undefined),
    () => (sessionId ? getChatSession(sessionId) : undefined),
  );
  const linkedCrewId = (() => {
    if (chatSession?.crewId) return chatSession.crewId;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg?.sender === 'ai' && msg.plannerResult?.kind === 'crew_plan') {
        return msg.plannerResult.crew_id;
      }
    }
    return undefined;
  })();

  useSyncExternalStore(
    subscribeMyCrews,
    () => getMyCrew(linkedCrewId ?? '')?.isFavorite ?? false,
    () => false,
  );
  const linkedCrew = linkedCrewId ? getMyCrew(linkedCrewId) : undefined;
  const isFavorite = Boolean(linkedCrew?.isFavorite);

  useEffect(() => {
    if (!linkedCrewId) return;
    void hydrateMyCrewById(linkedCrewId);
  }, [linkedCrewId]);

  useEffect(() => {
    const src = resolveChatListIconSrc({
      output_mime_type: chatSession?.outputMimeType,
      expected_output_type: chatSession?.expectedOutputType,
    });
    setHeaderIconSrc(src);
  }, [chatSession?.outputMimeType, chatSession?.expectedOutputType]);

  const headerTitle =
    chatSession?.title?.trim() ||
    (sending ? t(locale, 'chat.thinking') : t(locale, 'chat.untitled'));
  const headerTypeLabel = (
    chatSession?.expectedOutputType ||
    chatSession?.outputMimeType ||
    'md'
  ).toString();

  const {
    attachments,
    uploading: attaching,
    fileRef,
    openPicker,
    remove,
    onInputChange,
    setAttachments,
  } = useCloudAttachments({
    onError: (message) => {
      toast({
        variant: 'error',
        title: t(locale, 'run.uploadFailed'),
        message,
      });
    },
    onUploaded: (asset, file) => {
      setSessionAssetIds((current) => [...new Set([...current, asset.id])]);
      if (sessionId) {
        const next = [
          ...new Set([...getChatSessionAssetIds(sessionId), asset.id]),
        ];
        setChatSessionAssetIds(sessionId, next, { [asset.id]: file.name });
        void import('../../lib/api')
          .then(({ api }) => api.updateChatSession(sessionId, { asset_ids: next }))
          .catch(() => {
            /* local cache still holds ids; next message posts asset_ids */
          });
      }
      toast({ variant: 'success', title: t(locale, 'run.uploaded') });
    },
  });

  // Merge Home → chat asset ids once per session; seed chips for cached ids.
  useEffect(() => {
    if (!sessionId) return;
    const merged = [
      ...new Set([...(initialAssetIds ?? []), ...getChatSessionAssetIds(sessionId)]),
    ];
    if (initialAssetIds?.length) {
      appendChatSessionAssetIds(sessionId, initialAssetIds);
    }
    setSessionAssetIds(merged);
    const labels = getChatSessionAssetLabels(sessionId);
    if (merged.length) {
      setAttachments((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        for (const id of merged) {
          const existing = byId.get(id);
          byId.set(id, {
            id,
            assetId: id,
            name: existing?.name || labels[id] || `asset ${id.slice(0, 8)}`,
            downloadUrl: existing?.downloadUrl,
            mimeType: existing?.mimeType,
          });
        }
        return [...byId.values()];
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only remount / session switch
  }, [sessionId]);

  const syncFromCache = useCallback(() => {
    if (!sessionId) return;
    const cached = getChatSession(sessionId)?.messages;
    if (cached?.length) setMessages(cached);
    const ids = getChatSessionAssetIds(sessionId);
    if (ids.length) setSessionAssetIds(ids);
  }, [sessionId]);

  const storedTailId = chatSession?.messages?.at(-1)?.id;
  useEffect(() => {
    if (!storedTailId) return;
    syncFromCache();
  }, [storedTailId, syncFromCache]);

  const submitText = useCallback(
    async (text: string, choice?: { choice_id: string; choice_label?: string }) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;

      setDraft('');
      setChoiceError(null);
      if (!sessionId) {
        const now = formatChatTime(new Date());
        setMessages((current) => [
          ...current,
          { id: `local-${Date.now()}`, sender: 'user', text: trimmed, time: now },
          {
            id: `local-${Date.now() + 1}`,
            sender: 'ai',
            text: t(locale, 'chat.followUpReply'),
            time: now,
          },
        ]);
        return;
      }

      // Optimistic: hide choice pills immediately + show thinking indicator.
      const now = formatChatTime(new Date());
      const pendingId = `pending-user-${crypto.randomUUID()}`;
      setMessages((current) => [
        ...current,
        { id: pendingId, sender: 'user', text: trimmed, time: now },
      ]);
      setSending(true);

      const result = await sendChatMessage(sessionId, trimmed, choice);
      await pullChatSession(sessionId);
      const cached = getChatSession(sessionId)?.messages;
      if (cached?.length) setMessages(cached);
      else if (!result || ('error' in result && result.error)) {
        // Roll back optimistic bubble; options stay open for retry.
        setMessages((current) => current.filter((m) => m.id !== pendingId));
      } else if (!result) {
        setMessages((current) =>
          current.some((m) => m.id === pendingId)
            ? current
            : [...current, { id: pendingId, sender: 'user', text: trimmed, time: now }],
        );
      }
      if (result && 'error' in result && result.error) {
        const code = result.error.code;
        const msg =
          code === 'STALE_CLARIFICATION'
            ? t(locale, 'chat.choiceStale')
            : code === 'INVALID_CHOICE'
              ? result.error.message || t(locale, 'chat.choiceInvalid')
              : t(locale, 'chat.choiceFailed');
        setChoiceError(msg);
        setMessages((current) => current.filter((m) => m.id !== pendingId));
      }
      setSending(false);
    },
    [sessionId, sending, locale],
  );

  const handleBuildCrew = useCallback(async () => {
    if (!sessionId || buildingRef.current) return;
    buildingRef.current = true;
    setBuilding(true);
    setBuildError(null);
    const idempotencyKey = crypto.randomUUID();
    buildIdempotencyRef.current = idempotencyKey;
    try {
      const result = await buildCrewFromChatSession(sessionId, idempotencyKey);
      const cached = getChatSession(sessionId)?.messages;
      if (cached?.length) setMessages(cached);
      if (!result) {
        setBuildError(t(locale, 'chat.buildCrewFailed'));
        return;
      }
      if ('error' in result) {
        setBuildError(result.error || t(locale, 'chat.buildCrewFailed'));
        return;
      }
      requestAnimationFrame(() => {
        const start =
          crewPlanFocusRef.current?.querySelector<HTMLElement>('[data-testid="crew-run-start"]') ??
          crewPlanFocusRef.current?.querySelector<HTMLElement>('[data-testid="crew-plan-card"]') ??
          crewPlanFocusRef.current;
        start?.focus({ preventScroll: false });
      });
    } finally {
      buildingRef.current = false;
      setBuilding(false);
    }
  }, [sessionId, locale]);

  useEffect(() => {
    if (!sessionId) return;
    const id = sessionId;

    let cancelled = false;
    void (async () => {
      await flushOptimisticMessages(id);
      const pulled = await pullChatSession(id);
      if (cancelled) return;
      if (pulled?.messages?.length) {
        setMessages(pulled.messages);
      } else {
        syncFromCache();
      }
      const orphan = lastOrphanUserMessage(pulled ?? getChatSession(id));
      if (!orphan) return;
      setSending(true);
      await resumeOrphanPlannerTurn(id);
      if (cancelled) return;
      const cached = getChatSession(id)?.messages;
      if (cached?.length) setMessages(cached);
      setSending(false);
    })();

    function onFocus() {
      void pullChatSession(id).then((pulled) => {
        if (pulled?.messages) setMessages(pulled.messages);
      });
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') onFocus();
    }

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sessionId, syncFromCache]);

  useEffect(() => {
    if (initialMessages?.length) setMessages(initialMessages);
  }, [initialMessages]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitText(draft);
  }

  const isFullscreen = variant === 'fullscreen';
  const displayCrewId = crewId ?? chatSession?.crewId;
  const displayCrewTitle = crewTitle ?? chatSession?.crewTitle;
  const displayCrewDescription = crewDescription ?? chatSession?.crewDescription;
  const latestCrewPlan = [...messages]
    .reverse()
    .find((m) => m.sender === 'ai' && m.plannerResult?.kind === 'crew_plan');
  const composerPlaceholder = latestCrewPlan
    ? t(locale, 'chat.composerReadyPlaceholder')
    : t(locale, 'chat.composerPlaceholder');
  const thinkingLabel = t(locale, 'chat.thinking');
  const useWorkspaceLayout = isFullscreen;
  const hideInlineCrewPlan = useWorkspaceLayout;

  useEffect(() => {
    if (!latestCrewPlan) {
      setCrewSheetOpen(false);
      setCrewActions(null);
    }
  }, [latestCrewPlan?.id]);

  async function handleToggleFavorite() {
    if (!linkedCrewId || favoritePending) return;
    setFavoritePending(true);
    try {
      await toggleMyCrewFavorite(linkedCrewId);
    } catch {
      toast({ variant: 'warning', title: t(locale, 'chat.favoriteFailed') });
    } finally {
      setFavoritePending(false);
    }
  }

  function handleEditCrew() {
    if (!linkedCrewId) return;
    setMenuOpen(false);
    void hydrateMyCrewById(linkedCrewId).then(() => {
      setMyCrewsUiMode('edit');
      navigate(isDesktop ? myCrewPath(linkedCrewId) : myCrewBuildPath(linkedCrewId));
    });
  }

  async function handleConfirmDelete() {
    if (!sessionId || deletePending) return;
    setDeletePending(true);
    setDeleteError(null);
    try {
      const ok = await deleteChatSession(sessionId);
      if (!ok) {
        setDeleteError(t(locale, 'chat.deleteFailed'));
        return;
      }
      setDeleteOpen(false);
      navigate(APP_CHATS_PATH);
    } catch {
      setDeleteError(t(locale, 'chat.deleteFailed'));
    } finally {
      setDeletePending(false);
    }
  }

  function renderPlannerExtras(
    message: ChatMessage,
    opts?: { forceWorkspace?: boolean; externalActions?: boolean },
  ) {
    return (
      <PlannerExtras
        result={message.plannerResult}
        messageId={message.id}
        messages={messages}
        sessionId={sessionId}
        sending={sending}
        onBuildCrew={() => void handleBuildCrew()}
        onChoice={(choice) =>
          void submitText(choice.label, {
            choice_id: choice.id,
            choice_label: choice.label,
          })
        }
        building={building}
        buildError={buildError}
        choiceError={choiceError}
        assetIds={sessionAssetIds}
        onModifyRequirement={() => composerRef.current?.focus()}
        taskContract={chatSession?.taskContract ?? null}
        hideCrewPlan={
          hideInlineCrewPlan &&
          message.plannerResult?.kind === 'crew_plan' &&
          !opts?.forceWorkspace
        }
        crewPlanLayout={opts?.forceWorkspace ? 'workspace' : 'inline'}
        crewPlanExternalActions={opts?.externalActions ?? false}
        onCrewPlanActionsChange={setCrewActions}
      />
    );
  }

  const sheetPrimary =
    crewActions?.canDownload
      ? {
          label: t(locale, 'chat.splitView.downloadResult'),
          onClick: crewActions.onDownload,
          disabled: crewActions.downloading,
          loading: crewActions.downloading,
        }
      : crewActions?.canStart
        ? {
            label: crewActions.startLabel,
            onClick: crewActions.onStart,
            disabled: crewActions.starting,
            loading: crewActions.starting,
          }
        : null;

  const chatColumn = (
    <>
      <header className={isFullscreen ? 'ref-chat-fullscreen-header' : 'ref-detail-header'}>
        <div className="ref-detail-heading ref-chat-header-heading">
          {onBack ? (
            <ShowcaseBackButton
              iconOnly
              label={t(locale, 'common.back')}
              className="ref-chat-back-button"
              onClick={onBack}
            />
          ) : null}
          <span className="ref-chat-header-icon-slot">
            <img
              className="ref-chat-header-file-icon"
              src={headerIconSrc}
              alt=""
              width={36}
              height={36}
              decoding="async"
              data-testid="chat-header-file-icon"
              onError={() => {
                if (headerIconSrc !== '/file-icons/md.svg') {
                  setHeaderIconSrc('/file-icons/md.svg');
                }
              }}
            />
            <span className="ref-chat-visually-hidden">{headerTypeLabel}</span>
          </span>
          <div className="ref-chat-header-title-wrap">
            <h2 id="ai-chat-title" className="ref-chat-header-title" title={headerTitle}>
              {headerTitle}
            </h2>
          </div>
        </div>
        <div className="ref-chat-header-actions">
          <button
            ref={menuTriggerRef}
            className="ref-arrow-button ref-chat-header-menu-btn"
            type="button"
            aria-label={t(locale, 'chat.moreOptions')}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            data-testid="chat-header-menu-btn"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MoreHorizontal aria-hidden />
          </button>
          <ChatHeaderActionsMenu
            open={menuOpen}
            onClose={() => {
              setMenuOpen(false);
              menuTriggerRef.current?.focus();
            }}
            hasCrew={Boolean(linkedCrewId)}
            isFavorite={isFavorite}
            favoritePending={favoritePending}
            onToggleFavorite={() => {
              void handleToggleFavorite();
            }}
            onEditCrew={handleEditCrew}
            onDelete={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          />
        </div>
      </header>

      {deleteOpen ? (
        <DeleteChatDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            setDeleteOpen(open);
            if (!open) {
              setDeleteError(null);
              menuTriggerRef.current?.focus();
            }
          }}
          onConfirm={handleConfirmDelete}
          pending={deletePending}
          error={deleteError}
        />
      ) : null}

      {displayCrewTitle ? (
        <CrewChatContext
          title={displayCrewTitle}
          crewId={displayCrewId}
          description={displayCrewDescription}
          ariaLabel={t(locale, 'chat.crewContext').replace('{crew}', displayCrewTitle)}
        />
      ) : null}

      <div className="ref-chat-messages" aria-live="polite">
        <AnimatePresence initial={false}>
          {messages.map((message) => {
            return (
              <motion.article
                className={`ref-chat-message ref-chat-message-${message.sender}`}
                key={message.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
              >
                {message.sender === 'ai' ? (
                  <ShowcaseUserAvatar variant="chat" alt={t(locale, 'chat.aiTitle')} seed={SHOWCASE_AI_SEED} />
                ) : null}
                <div>
                  <span className="ref-chat-message-name">
                    {message.sender === 'user' ? userName : t(locale, 'chat.aiTitle')}
                    <small>{message.time}</small>
                  </span>
                  <p className="whitespace-pre-wrap">{message.text}</p>
                  {message.sender === 'ai' ? (
                    message.plannerResult?.kind === 'crew_plan' &&
                    message.id === latestCrewPlan?.id ? (
                      <div ref={crewPlanFocusRef} tabIndex={-1} className="outline-none">
                        {renderPlannerExtras(message)}
                      </div>
                    ) : (
                      renderPlannerExtras(message)
                    )
                  ) : null}
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {building && !hasCrewPlanInMessages(messages) ? (
            <CrewBuildSkeleton key="crew-build" locale={locale} />
          ) : sending ? (
            <ChatTypingIndicator key="thinking" label={thinkingLabel} />
          ) : null}
        </AnimatePresence>
      </div>

      {!isDesktop && latestCrewPlan ? (
        <div className="chat-crew-ready-bar" data-testid="chat-crew-ready-bar">
          <PixelButton
            variant="primary"
            className="min-h-[45px] w-full"
            data-testid="chat-crew-ready-button"
            onClick={() => setCrewSheetOpen(true)}
          >
            {t(locale, 'chat.splitView.crewReady')}
          </PixelButton>
        </div>
      ) : null}

      <form className="ref-chat-composer" onSubmit={sendMessage}>
        <textarea
          ref={composerRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={composerPlaceholder}
          aria-label={composerPlaceholder}
          rows={2}
          disabled={attaching}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {attachments.length > 0 ? (
          <ul className="mycrews-run-attachments" aria-label={t(locale, 'home.attach')}>
            {attachments.map((file) => (
              <li key={file.id}>
                <span className="truncate">{file.name}</span>
                {!attaching && !sending ? (
                  <button
                    type="button"
                    className="mycrews-run-attachment-remove"
                    aria-label={t(locale, 'common.close')}
                    onClick={() => {
                      remove(file.id);
                      const next = sessionAssetIds.filter((id) => id !== file.assetId);
                      setSessionAssetIds(next);
                      if (sessionId) setChatSessionAssetIds(sessionId, next);
                    }}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="ref-chat-tools">
          <button
            className="ref-arrow-button"
            type="button"
            aria-label={t(locale, 'home.attach')}
            disabled={attaching || sending}
            onClick={openPicker}
          >
            {attaching ? (
              <LoaderCircle className="ref-spinning-icon" aria-hidden />
            ) : (
              <Paperclip aria-hidden />
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            accept={CLOUD_ATTACH_ACCEPT}
            multiple
            disabled={attaching || sending}
            onChange={onInputChange}
          />
          <button
            className={listening ? 'ref-arrow-button ref-filter-recording' : 'ref-arrow-button'}
            type="button"
            aria-label={listening ? t(locale, 'home.voiceStop') : t(locale, 'home.voiceStart')}
            onClick={() => setListening((current) => !current)}
            disabled={attaching || sending}
          >
            <Mic aria-hidden />
          </button>
          <button
            className="ref-play-button"
            type="submit"
            disabled={!draft.trim() || sending || attaching}
            aria-label={t(locale, 'chat.send')}
          >
            <Send aria-hidden />
          </button>
        </div>
      </form>
    </>
  );

  return (
    <section
      className={`ref-chat-layout w-full ${isFullscreen ? 'ref-chat-layout--fullscreen' : 'ref-chat-layout--panel ref-panel max-w-3xl'} ${className}`}
      aria-labelledby="ai-chat-title"
      data-testid="chat-screen"
    >
      <div className={useWorkspaceLayout ? chatWorkspaceClass({ isDesktop }) : undefined}>
        <div className="chat-workspace-chat" data-testid="chat-workspace-chat">
          {chatColumn}
        </div>

        {useWorkspaceLayout && isDesktop ? (
          <aside className="chat-workspace-crew" data-testid="chat-workspace-crew" aria-label={t(locale, 'chat.splitView.emptyTitle')}>
            {latestCrewPlan ? (
              renderPlannerExtras(latestCrewPlan, { forceWorkspace: true })
            ) : (
              <div className="chat-workspace-empty" data-testid="chat-workspace-empty">
                <h3>{t(locale, 'chat.splitView.emptyTitle')}</h3>
                <p className="ref-type-muted text-sm">{t(locale, 'chat.splitView.emptyBody')}</p>
              </div>
            )}
          </aside>
        ) : null}
      </div>

      {!isDesktop && latestCrewPlan ? (
        <CrewBottomSheet
          open={crewSheetOpen}
          onOpenChange={setCrewSheetOpen}
          keepMounted
          title={latestCrewPlan.plannerResult?.kind === 'crew_plan'
            ? latestCrewPlan.plannerResult.title
            : t(locale, 'chat.splitView.emptyTitle')}
          primaryAction={sheetPrimary}
        >
          {renderPlannerExtras(latestCrewPlan, {
            forceWorkspace: true,
            externalActions: true,
          })}
        </CrewBottomSheet>
      ) : null}
    </section>
  );
}
