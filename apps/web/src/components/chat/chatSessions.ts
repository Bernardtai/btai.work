import type { LucideIcon } from 'lucide-react';
import { Bot, WandSparkles } from 'lucide-react';
import type {
  ApiChatMessage,
  ApiChatSessionDetail,
  ApiChatSessionSummary,
  ConsumerTaskContract,
  PlannerResult,
} from '../../lib/api';

export type ChatSessionStatus = 'new' | 'draft' | 'ongoing' | 'planning' | 'archived';

export type ChatCrewRunPersist = {
  taskId: string | null;
  artifactId: string | null;
  status: 'idle' | 'running' | 'succeeded' | 'failed';
  error?: string | null;
  previewText?: string | null;
  previewMime?: string | null;
  /** Persist step rows so remount does not flash all「等待中」. */
  workers?: Array<{
    id: string;
    name: string;
    role: string;
    description: string;
    status: 'waiting' | 'running' | 'done' | 'failed';
  }>;
};

export type ChatMessage = {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  time: string;
  seq?: number;
  clientMessageId?: string | null;
  plannerResult?: PlannerResult | null;
  /** Client-rendered Assistant seed when the API cannot persist assistant-authored messages. */
  clientSeed?: boolean;
  /** Client-only: last in-place crew run for this crew_plan message. */
  crewRun?: ChatCrewRunPersist | null;
};

export type ChatSession = {
  id: string;
  title: string;
  creator: string;
  credits: string;
  timeLabel: string;
  status: ChatSessionStatus;
  icon: LucideIcon;
  crewId?: string;
  crewTitle?: string;
  crewDescription?: string;
  pinned?: boolean;
  cursorSeq?: number;
  messages?: ChatMessage[];
  updatedAt?: string;
  /** Cloudflare R2 asset ids attached on Home / chat (passed into Quote/Task). */
  assetIds?: string[];
  /** Display names for attached assets (client cache only). */
  assetLabels?: Record<string, string>;
  /** Server run_context.last_task_id for authoritative rehydrate. */
  lastTaskId?: string | null;
  lastTaskArtifactId?: string | null;
  /** Server run_context.last_quote_id — Quote preview for Start reuse (no Reserve). */
  lastQuoteId?: string | null;
  /** Server run_context.last_quote_expires_at — refresh Start quote when past. */
  lastQuoteExpiresAt?: string | null;
  /** Server-computed list icon fields (structured metadata only). */
  outputMimeType?: string | null;
  expectedOutputType?: string | null;
  /** Server-validated, consumer-safe understanding projection. */
  taskContract?: ConsumerTaskContract | null;
};

const CACHE_KEY = 'btai.chatSessions.v1';

/** Optimistic / offline-only ids — never GET these from the API. */
export function isLocalOnlyChatSessionId(sessionId: string): boolean {
  return sessionId.startsWith('chat-local-');
}

/** Derive a list title from the first user prompt (truncate). */
export function titleFromPrompt(prompt: string, maxLen = 48): string {
  const trimmed = prompt.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'New chat';
  return trimmed.length <= maxLen ? trimmed : `${trimmed.slice(0, maxLen - 1)}…`;
}

type CacheBlob = {
  sessions: Array<{
    id: string;
    title: string;
    pinned: boolean;
    status: ChatSessionStatus;
    crewId?: string;
    crewTitle?: string;
    crewDescription?: string;
    cursorSeq: number;
    updatedAt: string;
    lastMessageAt: string | null;
    messages: ChatMessage[];
    assetIds?: string[];
    assetLabels?: Record<string, string>;
    outputMimeType?: string | null;
    expectedOutputType?: string | null;
    taskContract?: ConsumerTaskContract | null;
  }>;
};

const sessionsById = new Map<string, ChatSession>();
const sessionListeners = new Set<() => void>();
let cachedSessionsSnapshot: ChatSession[] = [];
let focusBound = false;
let hydrateInFlight: Promise<boolean> | null = null;
const orphanPlannerResumeInFlight = new Set<string>();

let notifyScheduled = false;

function notifySessionListeners() {
  cachedSessionsSnapshot = [...sessionsById.values()].sort((left, right) => {
    const leftPinned = left.pinned ? 1 : 0;
    const rightPinned = right.pinned ? 1 : 0;
    if (rightPinned !== leftPinned) return rightPinned - leftPinned;
    const leftTs = left.updatedAt ?? '';
    const rightTs = right.updatedAt ?? '';
    return rightTs.localeCompare(leftTs);
  });
  persistCache();
  // Defer subscriber notifications so async store writes never call setState
  // on ChatSessionsList while React is mid-render of ChatScreen (Ready / poll).
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    sessionListeners.forEach((listener) => listener());
  });
}

function persistCache() {
  try {
    const blob: CacheBlob = {
      sessions: [...sessionsById.values()].map((session) => ({
        id: session.id,
        title: session.title,
        pinned: Boolean(session.pinned),
        status: session.status,
        crewId: session.crewId,
        crewTitle: session.crewTitle,
        crewDescription: session.crewDescription,
        cursorSeq: session.cursorSeq ?? 0,
        updatedAt: session.updatedAt ?? new Date().toISOString(),
        lastMessageAt: session.timeLabel === 'New' ? null : session.updatedAt ?? null,
        messages: session.messages ?? [],
        assetIds: session.assetIds,
        assetLabels: session.assetLabels,
        outputMimeType: session.outputMimeType ?? null,
        expectedOutputType: session.expectedOutputType ?? null,
        taskContract: session.taskContract ?? null,
      })),
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(blob));
  } catch {
    // ignore quota / private mode
  }
}

function loadCache(): void {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const blob = JSON.parse(raw) as CacheBlob;
    if (!Array.isArray(blob.sessions)) return;
    for (const row of blob.sessions) {
      sessionsById.set(row.id, {
        id: row.id,
        title: row.title,
        creator: 'you',
        credits: '—',
        timeLabel: formatRelativeLabel(row.updatedAt),
        status: row.status,
        icon: row.crewId ? Bot : WandSparkles,
        crewId: row.crewId,
        crewTitle: row.crewTitle,
        crewDescription: row.crewDescription,
        pinned: row.pinned,
        cursorSeq: row.cursorSeq,
        messages: row.messages,
        updatedAt: row.updatedAt,
        assetIds: row.assetIds,
        assetLabels: row.assetLabels,
        outputMimeType: row.outputMimeType ?? null,
        expectedOutputType: row.expectedOutputType ?? null,
        taskContract: row.taskContract ?? null,
      });
    }
    notifySessionListeners();
  } catch {
    // ignore corrupt cache
  }
}

export function getChatSessionAssetIds(sessionId: string): string[] {
  return sessionsById.get(sessionId)?.assetIds ?? [];
}

export function getChatSessionAssetLabels(sessionId: string): Record<string, string> {
  return sessionsById.get(sessionId)?.assetLabels ?? {};
}

/** Replace attached R2 asset ids for a session (Home attach → chat run). */
export function setChatSessionAssetIds(
  sessionId: string,
  assetIds: string[],
  labels?: Record<string, string>,
): void {
  const current = sessionsById.get(sessionId);
  if (!current) return;
  const unique = [...new Set(assetIds.filter(Boolean))];
  sessionsById.set(sessionId, {
    ...current,
    assetIds: unique,
    assetLabels: labels
      ? { ...current.assetLabels, ...labels }
      : current.assetLabels,
  });
  notifySessionListeners();
}

export function appendChatSessionAssetIds(
  sessionId: string,
  assetIds: string[],
  labels?: Record<string, string>,
): void {
  const current = getChatSessionAssetIds(sessionId);
  setChatSessionAssetIds(sessionId, [...current, ...assetIds], labels);
}

function formatRelativeLabel(iso?: string | null): string {
  if (!iso) return 'New';
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'New';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}

export function formatChatTime(date: Date): string {
  return new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function apiMessageToUi(message: ApiChatMessage): ChatMessage {
  return {
    id: message.id,
    sender: message.role === 'user' ? 'user' : 'ai',
    text: message.content,
    time: formatChatTime(new Date(message.created_at)),
    seq: message.seq,
    clientMessageId: message.client_message_id,
    plannerResult: message.planner_result,
  };
}

function summaryToSession(
  summary: ApiChatSessionSummary,
  prior?: ChatSession,
): ChatSession {
  const serverAssets = summary.asset_ids?.filter(Boolean) ?? [];
  const priorAssets = prior?.assetIds ?? [];
  const assetIds = [...new Set([...serverAssets, ...priorAssets])];
  const lastTaskId = summary.run_context?.last_task_id ?? prior?.lastTaskId ?? null;
  const lastTaskArtifactId =
    summary.run_context?.checkpoints?.find((c) => c.artifact_id)?.artifact_id ??
    prior?.lastTaskArtifactId ??
    null;
  const lastQuoteId = summary.run_context?.last_quote_id ?? prior?.lastQuoteId ?? null;
  const lastQuoteExpiresAt =
    summary.run_context?.last_quote_expires_at ?? prior?.lastQuoteExpiresAt ?? null;
  return {
    id: summary.id,
    title: summary.title,
    creator: 'you',
    credits: '—',
    timeLabel: formatRelativeLabel(summary.updated_at),
    status: summary.status === 'archived' ? 'archived' : prior?.status ?? 'ongoing',
    icon: summary.crew_ref || prior?.crewId ? Bot : WandSparkles,
    crewId: summary.crew_ref ?? prior?.crewId,
    crewTitle: prior?.crewTitle,
    crewDescription: prior?.crewDescription,
    pinned: summary.pinned,
    cursorSeq: prior?.cursorSeq ?? 0,
    messages: prior?.messages,
    updatedAt: summary.updated_at,
    assetIds: assetIds.length ? assetIds : prior?.assetIds,
    assetLabels: prior?.assetLabels,
    lastTaskId,
    lastTaskArtifactId,
    lastQuoteId,
    lastQuoteExpiresAt,
    outputMimeType: summary.output_mime_type ?? prior?.outputMimeType ?? null,
    expectedOutputType: summary.expected_output_type ?? prior?.expectedOutputType ?? null,
    taskContract: prior?.taskContract ?? null,
  };
}

function mergePreservingCrewRun(
  prior: ChatMessage | undefined,
  incoming: ChatMessage,
): ChatMessage {
  if (!prior?.crewRun) return incoming;
  // Server messages never carry crewRun — keep client completion across pull/replace.
  return { ...incoming, crewRun: prior.crewRun };
}

function applyDetail(detail: ApiChatSessionDetail, mode: 'replace' | 'merge'): ChatSession {
  const prior = sessionsById.get(detail.id);
  const priorById = new Map((prior?.messages ?? []).map((m) => [m.id, m]));
  const incoming = detail.messages.map((message) =>
    mergePreservingCrewRun(priorById.get(message.id), apiMessageToUi(message)),
  );
  const clientSeeds = (prior?.messages ?? []).filter((message) => message.clientSeed);
  let messages = [...clientSeeds, ...incoming];
  if (mode === 'merge' && prior?.messages?.length) {
    const byId = new Map(prior.messages.map((m) => [m.id, m]));
    for (const msg of incoming) byId.set(msg.id, mergePreservingCrewRun(byId.get(msg.id), msg));
    messages = [...byId.values()].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  }

  const session: ChatSession = {
    ...summaryToSession(detail, prior),
    cursorSeq: detail.cursor_seq,
    messages,
    taskContract: detail.task_contract ?? null,
    status: messages.some((m) => m.sender === 'user') ? 'ongoing' : 'new',
  };
  sessionsById.set(session.id, session);
  notifySessionListeners();
  return session;
}

loadCache();

export function subscribeChatSessions(listener: () => void): () => void {
  sessionListeners.add(listener);
  ensureFocusSync();
  return () => sessionListeners.delete(listener);
}

export function getChatSessions(): ChatSession[] {
  return cachedSessionsSnapshot;
}

export function getChatSession(sessionId: string): ChatSession | undefined {
  return sessionsById.get(sessionId);
}

/** Persist in-place crew run on a message (local cache / localStorage only). */
export function patchChatMessageCrewRun(
  sessionId: string,
  messageId: string,
  crewRun: ChatCrewRunPersist | null,
): ChatMessage | null {
  const session = sessionsById.get(sessionId);
  if (!session?.messages?.length) return null;
  let patched: ChatMessage | null = null;
  let changed = false;
  const messages = session.messages.map((message) => {
    if (message.id !== messageId) return message;
    const nextRun = crewRun ?? null;
    if (JSON.stringify(message.crewRun ?? null) === JSON.stringify(nextRun)) {
      patched = message;
      return message;
    }
    changed = true;
    patched = { ...message, crewRun: nextRun };
    return patched;
  });
  if (!patched || !changed) return patched;
  sessionsById.set(sessionId, { ...session, messages });
  notifySessionListeners();
  return patched;
}

export function isChatSessionPinned(sessionId: string): boolean {
  return Boolean(sessionsById.get(sessionId)?.pinned);
}

function ensureFocusSync() {
  if (focusBound || typeof window === 'undefined') return;
  focusBound = true;

  const onFocus = () => {
    void refreshChatsFromServer();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onFocus();
  });
}

/**
 * Drop only ids the list fetch already knew about. Sessions created while the
 * request was in flight must stay — otherwise a new desktop tab vanishes.
 */
export function sessionIdsRemovedByStaleList(
  localIds: string[],
  serverIds: string[],
  idsAtFetchStart: string[],
): string[] {
  const keep = new Set(serverIds);
  const started = new Set(idsAtFetchStart);
  return localIds.filter((id) => {
    if (isLocalOnlyChatSessionId(id)) return false;
    if (keep.has(id)) return false;
    return started.has(id);
  });
}

export function lastOrphanUserMessage(session: ChatSession | undefined): ChatMessage | null {
  const messages = session?.messages ?? [];
  const last = messages.at(-1);
  if (!last || last.sender !== 'user') return null;
  return last;
}

/** Full list hydrate + optional open session pull. Server wins for server ids. */
export async function hydrateChatSessionsFromApi(): Promise<boolean> {
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    try {
      const { api } = await import('../../lib/api');
      const idsAtFetchStart = [...sessionsById.keys()];
      const { sessions } = await api.listChatSessions();
      const drop = sessionIdsRemovedByStaleList(
        [...sessionsById.keys()],
        sessions.map((s) => s.id),
        idsAtFetchStart,
      );
      for (const id of drop) {
        sessionsById.delete(id);
      }
      for (const summary of sessions) {
        const prior = sessionsById.get(summary.id);
        sessionsById.set(summary.id, summaryToSession(summary, prior));
      }
      notifySessionListeners();
      return true;
    } catch {
      return false;
    } finally {
      hydrateInFlight = null;
    }
  })();
  return hydrateInFlight;
}

/** Focus refresh: re-list + re-pull any sessions that already have local messages. */
export async function refreshChatsFromServer(activeSessionId?: string): Promise<void> {
  const ok = await hydrateChatSessionsFromApi();
  if (!ok) return;

  const targets = new Set<string>();
  if (activeSessionId && !isLocalOnlyChatSessionId(activeSessionId)) {
    targets.add(activeSessionId);
  }
  for (const session of sessionsById.values()) {
    if (isLocalOnlyChatSessionId(session.id)) continue;
    if (session.messages && session.messages.length > 0) targets.add(session.id);
  }

  const { api } = await import('../../lib/api');
  await Promise.all(
    [...targets].map(async (sessionId) => {
      try {
        const detail = await api.getChatSession(sessionId);
        applyDetail(detail, 'replace');
      } catch {
        // session may have been deleted remotely
        sessionsById.delete(sessionId);
      }
    }),
  );
  notifySessionListeners();
}

export async function pullChatSession(sessionId: string, sinceSeq?: number): Promise<ChatSession | null> {
  if (isLocalOnlyChatSessionId(sessionId)) {
    return sessionsById.get(sessionId) ?? null;
  }
  try {
    const { api } = await import('../../lib/api');
    const detail = await api.getChatSession(sessionId, sinceSeq);
    return applyDetail(detail, sinceSeq && sinceSeq > 0 ? 'merge' : 'replace');
  } catch {
    return null;
  }
}

export async function renameChatSession(sessionId: string, title: string): Promise<boolean> {
  const trimmed = title.trim();
  if (!trimmed) return false;
  const local = sessionsById.get(sessionId);
  if (!local) return false;

  local.title = trimmed;
  sessionsById.set(sessionId, { ...local });
  notifySessionListeners();

  try {
    const { api } = await import('../../lib/api');
    const updated = await api.updateChatSession(sessionId, { title: trimmed });
    sessionsById.set(sessionId, summaryToSession(updated, sessionsById.get(sessionId)));
    notifySessionListeners();
    return true;
  } catch {
    return true; // keep optimistic local rename
  }
}

export async function togglePinChatSession(sessionId: string): Promise<boolean> {
  const local = sessionsById.get(sessionId);
  if (!local) return false;
  const next = !local.pinned;
  local.pinned = next;
  sessionsById.set(sessionId, { ...local });
  notifySessionListeners();

  try {
    const { api } = await import('../../lib/api');
    const updated = await api.updateChatSession(sessionId, { pinned: next });
    sessionsById.set(sessionId, summaryToSession(updated, sessionsById.get(sessionId)));
    notifySessionListeners();
  } catch {
    // keep local pin
  }
  return true;
}

export async function deleteChatSession(sessionId: string): Promise<boolean> {
  const existed = sessionsById.delete(sessionId);
  if (existed) notifySessionListeners();

  try {
    const { api } = await import('../../lib/api');
    await api.deleteChatSession(sessionId);
    return true;
  } catch {
    return existed;
  }
}

/**
 * Create session on server, then post the first user message for a planner reply.
 * Title defaults to a truncation of the prompt (never a matched crew name).
 * Creates the session first so a real `chat_*` id exists even if planner fails;
 * falls back to local-only `chat-local-*` only when create itself is unreachable.
 */
export async function createChatSession(input: {
  id?: string;
  title?: string;
  prompt: string;
  crewId?: string;
  crewTitle?: string;
  creator: string;
  assetIds?: string[];
  assetLabels?: Record<string, string>;
  /**
   * When false, persist the session + optimistic user message and return so the
   * desktop tab can select immediately. ChatScreen resumes the planner turn.
   */
  waitForPlanner?: boolean;
}): Promise<ChatSession> {
  const clientMessageId = `local-${crypto.randomUUID()}`;
  const title = (input.title?.trim() || titleFromPrompt(input.prompt));
  const now = formatChatTime(new Date());

  let serverSession: ChatSession | null = null;
  try {
    const { api } = await import('../../lib/api');
    // 1) Create session (no planner) so we always get a server id when D1 is ready.
    const created = await api.createChatSession({
      title: title === 'New chat' ? undefined : title,
      crew_ref: input.crewId ?? null,
      ...(input.assetIds?.length ? { asset_ids: input.assetIds } : {}),
    });
    serverSession = applyDetail(created, 'replace');
    if (input.crewTitle || input.assetIds?.length) {
      serverSession = {
        ...serverSession,
        ...(input.crewTitle ? { crewTitle: input.crewTitle } : {}),
        ...(input.assetIds?.length
          ? {
              assetIds: [...new Set(input.assetIds.filter(Boolean))],
              assetLabels: input.assetLabels,
            }
          : {}),
      };
    }
    const optimisticUser: ChatMessage = {
      id: clientMessageId,
      sender: 'user',
      text: input.prompt,
      time: now,
      clientMessageId,
    };
    serverSession = {
      ...serverSession,
      status: 'planning',
      messages: [optimisticUser],
    };
    sessionsById.set(serverSession.id, serverSession);
    notifySessionListeners();

    if (input.waitForPlanner === false) {
      return serverSession;
    }

    // 2) First message → platform-billed planner turn (assistant reply).
    const result = await api.postChatMessage(serverSession.id, {
      content: input.prompt,
      client_message_id: clientMessageId,
      ...(input.assetIds?.length ? { asset_ids: input.assetIds } : {}),
    });
    const prior = sessionsById.get(serverSession.id);
    const next: ChatSession = {
      ...summaryToSession(result.session, prior),
      crewTitle: prior?.crewTitle ?? input.crewTitle,
      assetIds: prior?.assetIds ?? input.assetIds,
      assetLabels: prior?.assetLabels ?? input.assetLabels,
      messages: [
        apiMessageToUi(result.user_message),
        apiMessageToUi(result.assistant_message),
      ],
      cursorSeq: result.assistant_message.seq,
      status: 'ongoing',
    };
    sessionsById.set(next.id, next);
    notifySessionListeners();
    return next;
  } catch (error) {
    console.warn('[chatSessions] createChatSession API failed', error);
    // Session created but planner/post failed — keep server id + optimistic user msg.
    if (serverSession) {
      const withUser: ChatSession = {
        ...serverSession,
        status: 'ongoing',
        assetIds: serverSession.assetIds ?? input.assetIds,
        assetLabels: serverSession.assetLabels ?? input.assetLabels,
        messages: [
          {
            id: clientMessageId,
            sender: 'user',
            text: input.prompt,
            time: now,
            clientMessageId,
          },
        ],
      };
      sessionsById.set(withUser.id, withUser);
      notifySessionListeners();
      return withUser;
    }

    const id = input.id ?? `chat-local-${Date.now()}`;
    const session: ChatSession = {
      id,
      title,
      creator: input.creator,
      credits: '—',
      timeLabel: 'New',
      status: 'planning',
      icon: WandSparkles,
      crewId: input.crewId,
      crewTitle: input.crewTitle,
      assetIds: input.assetIds,
      assetLabels: input.assetLabels,
      pinned: false,
      cursorSeq: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: clientMessageId,
          sender: 'user',
          text: input.prompt,
          time: now,
          clientMessageId,
        },
      ],
    };
    sessionsById.set(session.id, session);
    notifySessionListeners();
    return session;
  }
}

/**
 * Starts a Crew-bound chat without fabricating a user message. The API currently
 * cannot persist assistant-authored seeds, so the first question is cached
 * client-side while `crew_ref` and the empty session are persisted on server.
 */
export async function createCrewChatSession(input: {
  title: string;
  crewId: string;
  crewDescription: string;
  inputQuestion: string;
}): Promise<ChatSession> {
  const { api } = await import('../../lib/api');
  const created = await api.createChatSession({
    title: input.title,
    crew_ref: input.crewId,
  });
  const session = applyDetail(created, 'replace');
  const seeded: ChatSession = {
    ...session,
    status: 'new',
    crewId: input.crewId,
    crewTitle: input.title,
    crewDescription: input.crewDescription,
    messages: [
      {
        id: `crew-seed-${session.id}`,
        sender: 'ai',
        text: input.inputQuestion,
        time: formatChatTime(new Date()),
        clientSeed: true,
      },
    ],
  };
  sessionsById.set(seeded.id, seeded);
  notifySessionListeners();
  return seeded;
}

/** Resume planner when the last persisted message is a user turn with no reply. */
export async function resumeOrphanPlannerTurn(sessionId: string): Promise<boolean> {
  if (isLocalOnlyChatSessionId(sessionId)) return false;
  if (orphanPlannerResumeInFlight.has(sessionId)) return false;
  const local = sessionsById.get(sessionId);
  const orphan = lastOrphanUserMessage(local);
  if (!local || !orphan) return false;

  const clientMessageId = orphan.clientMessageId ?? orphan.id;
  orphanPlannerResumeInFlight.add(sessionId);
  local.status = 'planning';
  sessionsById.set(sessionId, { ...local });
  notifySessionListeners();

  try {
    const { api } = await import('../../lib/api');
    const result = await api.postChatMessage(sessionId, {
      content: orphan.text,
      client_message_id: clientMessageId,
      ...(local.assetIds?.length ? { asset_ids: local.assetIds } : {}),
    });
    const prior = sessionsById.get(sessionId);
    const withoutOrphan = (prior?.messages ?? []).filter(
      (m) => m.id !== orphan.id && m.clientMessageId !== clientMessageId,
    );
    const next: ChatSession = {
      ...summaryToSession(result.session, prior),
      crewTitle: prior?.crewTitle,
      assetIds: prior?.assetIds,
      assetLabels: prior?.assetLabels,
      messages: [
        ...withoutOrphan,
        apiMessageToUi(result.user_message),
        apiMessageToUi(result.assistant_message),
      ],
      cursorSeq: result.assistant_message.seq,
      status: 'ongoing',
    };
    sessionsById.set(sessionId, next);
    notifySessionListeners();
    return true;
  } catch (error) {
    console.warn('[chatSessions] resumeOrphanPlannerTurn failed', error);
    orphanPlannerResumeInFlight.delete(sessionId);
    const current = sessionsById.get(sessionId);
    if (current) {
      sessionsById.set(sessionId, { ...current, status: 'ongoing' });
      notifySessionListeners();
    }
    return false;
  }
}

/** Send user message via API; optimistic local append then server reconcile. */
export async function sendChatMessage(
  sessionId: string,
  text: string,
  choice?: { choice_id: string; choice_label?: string },
): Promise<
  | { plannerResult: PlannerResult | null }
  | { error: { status: number; code: string; message: string } }
  | null
> {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (isLocalOnlyChatSessionId(sessionId)) {
    // Local-only sessions were never created on the server — cannot planner-reply.
    console.warn('[chatSessions] sendChatMessage skipped for local-only session', sessionId);
    return null;
  }

  const clientMessageId = `local-${crypto.randomUUID()}`;
  const now = formatChatTime(new Date());
  const local = sessionsById.get(sessionId);
  if (!local) return null;

  const optimistic: ChatMessage = {
    id: clientMessageId,
    sender: 'user',
    text: trimmed,
    time: now,
    clientMessageId,
  };
  local.messages = [...(local.messages ?? []), optimistic];
  local.status = 'planning';
  sessionsById.set(sessionId, { ...local });
  notifySessionListeners();

  try {
    const { api } = await import('../../lib/api');
    const result = await api.postChatMessage(sessionId, {
      content: trimmed,
      client_message_id: clientMessageId,
      ...(choice?.choice_id
        ? {
            choice_id: choice.choice_id,
            choice_label: choice.choice_label ?? trimmed,
          }
        : {}),
      ...(local.assetIds?.length ? { asset_ids: local.assetIds } : {}),
    });

    const prior = sessionsById.get(sessionId);
    const withoutOptimistic = (prior?.messages ?? []).filter(
      (m) => m.id !== clientMessageId && m.clientMessageId !== clientMessageId,
    );
    const crewTitleFromPlan =
      result.planner_result.kind === 'crew_plan' ? result.planner_result.title : prior?.crewTitle;
    const crewIdFromPlan =
      result.planner_result.kind === 'crew_plan' ? result.planner_result.crew_id : prior?.crewId;
    const next: ChatSession = {
      ...summaryToSession(result.session, prior),
      crewTitle: crewTitleFromPlan,
      crewId: crewIdFromPlan ?? result.session.crew_ref ?? prior?.crewId,
      messages: [
        ...withoutOptimistic,
        apiMessageToUi(result.user_message),
        apiMessageToUi(result.assistant_message),
      ],
      cursorSeq: result.assistant_message.seq,
      status: 'ongoing',
    };
    sessionsById.set(sessionId, next);
    notifySessionListeners();

    if (result.crew) {
      const { upsertMyCrew, apiCrewToMock } = await import('../../state/myCrewsStore');
      upsertMyCrew(apiCrewToMock(result.crew));
    } else if (result.planner_result.kind === 'crew_plan') {
      try {
        const crew = await api.getMyCrew(result.planner_result.crew_id);
        const { upsertMyCrew, apiCrewToMock } = await import('../../state/myCrewsStore');
        upsertMyCrew(apiCrewToMock(crew));
      } catch {
        // Run page can still load via API if store miss
      }
    }

    return { plannerResult: result.planner_result };
  } catch (error) {
    console.warn('[chatSessions] postChatMessage failed', error);
    const prior = sessionsById.get(sessionId);
    if (prior) {
      // Roll back optimistic user bubble so Grill options stay retryable.
      prior.messages = (prior.messages ?? []).filter(
        (m) => m.id !== clientMessageId && m.clientMessageId !== clientMessageId,
      );
      prior.status = 'ongoing';
      sessionsById.set(sessionId, { ...prior });
      notifySessionListeners();
    }
    const { ApiError } = await import('../../lib/api');
    if (error instanceof ApiError) {
      return {
        error: { status: error.status, code: error.code, message: error.message },
      };
    }
    return {
      error: { status: 0, code: 'NETWORK_ERROR', message: 'Network error' },
    };
  }
}

/** Flush pending optimistic user messages (no planner), then full pull. */
export async function flushOptimisticMessages(sessionId: string): Promise<void> {
  const local = sessionsById.get(sessionId);
  if (!local?.messages?.length) return;

  const pending = local.messages.filter(
    (m) => m.sender === 'user' && m.clientMessageId && m.id === m.clientMessageId,
  );
  if (pending.length === 0) {
    await pullChatSession(sessionId);
    return;
  }

  try {
    const { api } = await import('../../lib/api');
    await api.flushChatMessages(
      sessionId,
      pending.map((m) => ({
        content: m.text,
        client_message_id: m.clientMessageId!,
      })),
    );
    await pullChatSession(sessionId);
  } catch {
    // keep local cache
  }
}

/** B-draft: POST build-crew → upsert My Crew store → return crew id for navigation. */
export async function buildCrewFromChatSession(
  sessionId: string,
  idempotencyKey = crypto.randomUUID(),
): Promise<{ crewId: string } | { error: string } | null> {
  const local = sessionsById.get(sessionId);
  if (!local) return null;

  try {
    const { api } = await import('../../lib/api');
    const result = await api.buildCrewFromChat(sessionId, {}, idempotencyKey);

    const prior = sessionsById.get(sessionId);
    const next: ChatSession = {
      ...summaryToSession(result.session, prior),
      crewTitle: prior?.crewTitle ?? result.crew.title,
      crewId: result.crew_id,
      messages: [...(prior?.messages ?? []), apiMessageToUi(result.assistant_message)],
      cursorSeq: result.assistant_message.seq,
      status: 'ongoing',
    };
    sessionsById.set(sessionId, next);
    notifySessionListeners();

    const { upsertMyCrew, apiCrewToMock } = await import('../../state/myCrewsStore');
    upsertMyCrew(apiCrewToMock(result.crew));

    return { crewId: result.crew_id };
  } catch (error) {
    const { ApiError } = await import('../../lib/api');
    if (error instanceof ApiError) {
      return { error: error.message };
    }
    return { error: 'Failed to draft crew.' };
  }
}

/**
 * TEST-ONLY helper: replace the entire sessions store.
 * Never call this in production code.
 * Guards: only exported for test files that import it directly.
 */
export function __setChatSessionsForTest(sessions: ChatSession[]): void {
  sessionsById.clear();
  for (const session of sessions) {
    sessionsById.set(session.id, session);
  }
  notifySessionListeners();
}
