const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1';
export { API_BASE };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    super.name = 'ApiError';
  }
}

interface ApiEnvelope<T> {
  data: T;
  request_id?: string;
}

async function parseJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const body = await parseJson(response);
  if (!response.ok) {
    const error = body as { code?: string; message?: string };
    throw new ApiError(
      response.status,
      error.code ?? 'REQUEST_FAILED',
      error.message ?? `Request failed (${response.status})`,
    );
  }

  return (body as ApiEnvelope<T>).data;
}

export type Wallet = {
  available_credits: number;
  reserved_credits: number;
  revision: number;
};

export type UserPreferences = {
  locale: 'en' | 'zh-TW' | 'zh-CN';
  revision: number;
  updated_at: string;
};

export type BootstrapUser = {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: string;
  created_at: string;
};

export type CrewSummary = {
  id: string;
  title: string;
  title_en?: string;
  /**
   * Legacy string title_en mapping, OR (defensive) LocalizedCopy if a buggy
   * projection overwrote this field — prefer `description_i18n`.
   */
  description?:
    | string
    | {
        en?: string;
        'zh-TW'?: string;
        'zh-CN'?: string;
      };
  executable: boolean;
  step_count?: number;
  output_artifact_type?: string;
  /** Optional until Quote/rate-card display lands; published projection may omit. */
  estimated_credits_min?: number;
  estimated_credits_max?: number;
  tags?: string[];
  /** Consumer marketing projection (safe fields only). */
  description_i18n?: {
    en?: string;
    'zh-TW'?: string;
    'zh-CN'?: string;
  };
  category?: string;
  featured_rank?: number;
  poster?: {
    kind: 'image' | 'video' | 'document';
    url?: string;
    poster_url?: string;
    download_url?: string;
    caption?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
    is_scaffold?: boolean;
    alt?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
  };
  samples?: Array<{
    kind: 'image' | 'video' | 'document';
    url?: string;
    poster_url?: string;
    download_url?: string;
    caption?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
    is_scaffold?: boolean;
    alt?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
  }>;
  input_label?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
  output_label?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
  duration_label?: { en?: string; 'zh-TW'?: string; 'zh-CN'?: string };
  trial_eligible?: boolean;
  last_verified_at?: string;
  crew_version?: string;
};

export type CrewsListResponse = {
  crews: CrewSummary[];
  catalog_version: string;
};

export type ActiveTaskSummary = {
  id: string;
  crew_id: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type BootstrapSnapshot = {
  user: BootstrapUser;
  wallet: Wallet;
  preferences: UserPreferences;
  catalog_version: string;
  sync_cursor: string;
  feature_flags?: Record<string, boolean>;
  active_tasks: ActiveTaskSummary[];
  crews: CrewSummary[];
  /** Owner My Crews list (dedicated CRUD). */
  my_crews?: MyCrew[];
};

export type MyCrewVisibility = 'private' | 'public';
export type MyCrewStatus = 'draft' | 'published' | 'archived';

export type MyCrewStep = {
  id: string;
  step_order: number;
  worker_ref: string;
  role_label?: string;
  prompt?: string;
  config?: Record<string, unknown>;
};

export type MyCrew = {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  visibility: MyCrewVisibility;
  status: MyCrewStatus;
  step_count: number;
  steps?: MyCrewStep[];
  is_favorite?: boolean;
  favorited_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type GeoRemapNoticeEntry = {
  original_worker_ref: string;
  remapped_worker_ref: string;
  capability_class?: string;
};

export type Quote = {
  id: string;
  source_type: 'crew' | 'worker';
  source_id: string;
  status: 'active' | 'consumed' | 'expired';
  estimated_credits: number;
  max_reserved_credits: number;
  expires_at: string;
  line_items?: Array<{ label: string; credits: number }>;
  geo_remap_notice?: Array<GeoRemapNoticeEntry> | null;
};

export type TaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type Task = {
  id: string;
  crew_id: string;
  crew_title?: string;
  quote_id?: string;
  status: TaskStatus;
  progress_percent?: number;
  error_code?: string | null;
  error_message?: string | null;
  generation?: {
    user_phase: 'processing' | 'delayed' | 'review' | 'done' | 'failed';
    last_progress_at: string | null;
    next_check_at: string | null;
    can_cancel: boolean;
    needs_attention: boolean;
  } | null;
  failure_envelope?: {
    class: string;
    error_code: string;
    retryable: boolean;
    failed_step_order: number;
    failed_worker_ref: string;
    completed_artifact_ids: string[];
    candidate_worker_refs?: string[];
    candidate_options?: Array<{
      worker_ref: string;
      role_label: string;
      cost_credits: number | null;
      cost_unknown: boolean;
      is_failed?: boolean;
    }>;
    recovery_choices: Array<'retry_same' | 'replan_remaining' | 'edit_requirement'>;
    message?: string;
    failure_kind?: string;
    needs_requote?: boolean;
  } | null;
  checkpoints?: Array<{
    step_order: number;
    worker_ref: string;
    artifact_id: string;
    mime: string;
  }>;
  created_at: string;
  updated_at: string;
  steps: Array<{
    id: string;
    step_order: number;
    worker_id: string;
    status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
  }>;
  output_artifact_ids: string[];
};

export type LedgerEntry = {
  id: string;
  entry_type: string;
  amount_credits: number;
  balance_after_credits: number | null;
  created_at: string;
  reference_type?: string | null;
  reference_id?: string | null;
  task_id?: string | null;
  crew_id?: string | null;
  crew_title?: string | null;
  crew_title_en?: string | null;
};

export type Asset = {
  id: string;
  status: 'uploading' | 'ready' | 'deleted';
  mime_type: string;
  byte_size?: number | null;
  download_url?: string | null;
};

export type UploadIntent = {
  asset_id: string;
  upload_url: string;
  expires_at: string;
  headers?: Record<string, string>;
};

export type CheckoutSession = {
  checkout_url: string;
  checkout_session_id: string;
  /** Present for top-up; null for monthly subscription Checkout. */
  payment_id?: string | null;
};

/** Public billing product keys — never expose Stripe Price / customer / subscription IDs. */
export type BillingProductKey = 'topup_1m' | 'starter' | 'pro' | 'expert';

export type SubscriptionPlanKey = 'starter' | 'pro' | 'expert';

export type BillingProduct = {
  key: BillingProductKey;
  currency: string;
  amount_minor: number;
  credits_per_period: number;
  interval: 'month' | 'one_time' | string;
  enabled: boolean;
};

export type BillingSubscriptionStatus =
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'trialing'
  | string;

export type BillingSubscription = {
  plan_key: SubscriptionPlanKey;
  pending_plan_key?: SubscriptionPlanKey | null;
  status: BillingSubscriptionStatus;
  cancel_at_period_end: boolean;
  current_period_start: string;
  current_period_end: string;
  monthly_credits: number;
  credits_per_period?: number;
  remaining_period_credits: number;
  portal_available: boolean;
};

export type BillingProductsResponse = {
  products: BillingProduct[];
};

export type BillingSubscriptionResponse = {
  subscription: BillingSubscription | null;
};

export type PortalSession = {
  portal_url: string;
};

export type PlannerResult =
  | {
      kind: 'need_clarification';
      questions: string[];
      question?: string;
      recommendation?: string;
      recommended_choice_id?: string;
      options?: Array<{ id: string; label: string; recommended?: boolean }>;
      brief_field?: string;
      build_crew_cta: false;
    }
  | {
      /** @deprecated Not shown on Assistant product path. */
      kind: 'matches';
      crews: Array<{
        id: string;
        title: string;
        description: string;
        source?: 'official' | 'user_public';
        is_mine?: boolean;
      }>;
      build_crew_cta: false;
    }
  | {
      kind: 'no_match';
      summary: string;
      build_crew_cta: true;
    }
  | {
      kind: 'crew_plan';
      crew_id: string;
      crew_slug?: string;
      title: string;
      summary: string;
      steps: Array<{
        worker_ref: string;
        role_label?: string;
        prompt?: string;
        display_summary?: string;
        reads?: string[];
        writes?: string[];
      }>;
      estimated_credits?: number | null;
      build_crew_cta: false;
    };

export type ApiChatSessionSummary = {
  id: string;
  title: string;
  status: 'active' | 'archived';
  pinned: boolean;
  crew_ref: string | null;
  last_message_at: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
  /** First-class attached asset ids (server-persisted). */
  asset_ids?: string[];
  /** Authoritative last task / checkpoints for reload rehydrate. */
  run_context?: {
    version: 1;
    last_task_id?: string;
    last_crew_id?: string;
    last_quote_id?: string;
    last_quote_expires_at?: string;
    checkpoints?: Array<{
      step_order: number;
      worker_ref: string;
      artifact_id: string;
      mime: string;
    }>;
    final_output_summary?: string;
    latest_failure?: Record<string, unknown> | null;
  } | null;
  /** Structured output type for list icons (server-computed; additive). */
  output_mime_type?: string | null;
  expected_output_type?: string | null;
};

export type ConsumerTaskContract = {
  version: 1;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  confirmation_status: 'confirmed' | 'unconfirmed';
  objective: {
    value: string;
    confirmation: 'user_confirmed' | 'system_inferred';
  };
  inputs: Array<{
    mime?: string;
    role: string;
    understanding_status: 'ready' | 'partial' | 'failed' | 'pending';
    limitations: string[];
    coverage: string | null;
  }>;
  deliverables: Array<{
    mime: string;
    purpose: string;
    required: boolean;
  }>;
  must_include: Array<{
    value: string;
    confirmation: 'user_confirmed' | 'system_inferred';
  }>;
  must_avoid: Array<{
    value: string;
    confirmation: 'user_confirmed' | 'system_inferred';
  }>;
  acceptance: Array<{
    value: string;
    confirmation: 'user_confirmed' | 'system_inferred';
  }>;
  preferences: {
    quality_tier: string;
    optimize_for: string;
    max_credits?: number;
    latency_preference?: string;
  };
  assumptions: string[];
  unconfirmed_facts: string[];
};

export type ApiChatMessage = {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  client_message_id: string | null;
  planner_result: PlannerResult | null;
  seq: number;
  created_at: string;
  asset_ids?: string[];
};

export type ApiChatSessionDetail = ApiChatSessionSummary & {
  messages: ApiChatMessage[];
  cursor_seq: number;
  task_contract?: ConsumerTaskContract | null;
};

export type PostChatMessageResult = {
  session: ApiChatSessionSummary;
  user_message: ApiChatMessage;
  assistant_message: ApiChatMessage;
  planner_result: PlannerResult;
  crew?: MyCrew;
};

export const api = {
  getBootstrap: () => apiFetch<BootstrapSnapshot>('/bootstrap'),

  getCrews: (executableOnly = true) =>
    apiFetch<CrewsListResponse>(`/crews?executable_only=${executableOnly ? 'true' : 'false'}`),

  getCrew: (crewId: string) =>
    apiFetch<CrewSummary & { steps?: unknown[]; catalog_version?: string }>(`/crews/${crewId}`),

  listMyCrews: () => apiFetch<{ crews: MyCrew[] }>('/my-crews'),

  getMyCrew: (crewId: string) => apiFetch<MyCrew>(`/my-crews/${crewId}`),

  createMyCrew: (
    body: {
      title: string;
      description?: string;
      icon?: string;
      visibility?: MyCrewVisibility;
      status?: MyCrewStatus;
      steps?: Array<{
        worker_ref: string;
        role_label?: string;
        prompt?: string;
        config?: Record<string, unknown>;
      }>;
    },
    idempotencyKey = crypto.randomUUID(),
  ) =>
    apiFetch<MyCrew>('/my-crews', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  updateMyCrew: (
    crewId: string,
    body: Partial<{
      title: string;
      description: string;
      icon: string;
      visibility: MyCrewVisibility;
      status: MyCrewStatus;
      steps: MyCrewStep[];
    }>,
  ) =>
    apiFetch<MyCrew>(`/my-crews/${crewId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteMyCrew: (crewId: string) =>
    apiFetch<{ deleted: boolean }>(`/my-crews/${crewId}`, { method: 'DELETE' }),

  favoriteMyCrew: (crewId: string) =>
    apiFetch<MyCrew>(`/my-crews/${crewId}/favorite`, { method: 'PUT' }),

  unfavoriteMyCrew: (crewId: string) =>
    apiFetch<MyCrew>(`/my-crews/${crewId}/favorite`, { method: 'DELETE' }),

  /** HITL: append at most one recovery worker after user consent (or retry_same with no append). */
  appendMyCrewRecovery: (
    crewId: string,
    body: {
      reason: string;
      error_code?: string | null;
      error_message?: string | null;
      target_aspect?: string;
      allow_duplicate?: boolean;
    },
  ) =>
    apiFetch<{
      crew: MyCrew;
      appended: boolean;
      appended_step: MyCrewStep | null;
      strategy: 'append_fit' | 'append_outpaint' | 'retry_same' | 'none';
      offer_summary: string;
    }>(`/my-crews/${crewId}/append-recovery`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listChatSessions: () => apiFetch<{ sessions: ApiChatSessionSummary[] }>('/chats'),

  createChatSession: (
    body: {
      title?: string;
      crew_ref?: string | null;
      message?: string;
      client_message_id?: string;
      asset_ids?: string[];
    },
    idempotencyKey = crypto.randomUUID(),
  ) =>
    apiFetch<ApiChatSessionDetail>('/chats', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  getChatSession: (sessionId: string, sinceSeq?: number) => {
    const q = sinceSeq !== undefined ? `?since_seq=${sinceSeq}` : '';
    return apiFetch<ApiChatSessionDetail>(`/chats/${sessionId}${q}`);
  },

  updateChatSession: (
    sessionId: string,
    body: Partial<{
      title: string;
      pinned: boolean;
      status: 'active' | 'archived';
      crew_ref: string | null;
      asset_ids: string[];
    }>,
  ) =>
    apiFetch<ApiChatSessionSummary>(`/chats/${sessionId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteChatSession: (sessionId: string) =>
    apiFetch<{ deleted: boolean }>(`/chats/${sessionId}`, { method: 'DELETE' }),

  listChatMessages: (sessionId: string, sinceSeq?: number) => {
    const q = sinceSeq !== undefined ? `?since_seq=${sinceSeq}` : '';
    return apiFetch<{ messages: ApiChatMessage[]; cursor_seq: number }>(
      `/chats/${sessionId}/messages${q}`,
    );
  },

  postChatMessage: (
    sessionId: string,
    body: {
      content: string;
      client_message_id?: string;
      choice_id?: string;
      choice_label?: string;
      asset_ids?: string[];
    },
    idempotencyKey = crypto.randomUUID(),
  ) =>
    apiFetch<PostChatMessageResult>(`/chats/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  flushChatMessages: (
    sessionId: string,
    messages: Array<{ content: string; client_message_id: string; created_at?: string }>,
  ) =>
    apiFetch<ApiChatSessionDetail>(`/chats/${sessionId}/flush`, {
      method: 'POST',
      body: JSON.stringify({ messages }),
    }),

  /** B-draft: planner → private My Crew (platform-billed; no Credits). */
  buildCrewFromChat: (
    sessionId: string,
    body: { summary?: string } = {},
    idempotencyKey = crypto.randomUUID(),
  ) =>
    apiFetch<{
      crew_id: string;
      crew: MyCrew;
      session: ApiChatSessionSummary;
      assistant_message: ApiChatMessage;
    }>(`/chats/${sessionId}/actions/build-crew`, {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  createQuote: (
    body: {
      source_type: 'crew' | 'worker';
      source_id: string;
      input?: { asset_ids?: string[]; text?: string; locale?: string };
    },
    idempotencyKey = crypto.randomUUID(),
  ) => apiFetch<Quote>('/quotes', { method: 'POST', body: JSON.stringify(body), idempotencyKey }),

  createTask: (
    body: { quote_id: string; input?: { asset_ids?: string[]; text?: string } },
    idempotencyKey = crypto.randomUUID(),
  ) => apiFetch<Task>('/tasks', { method: 'POST', body: JSON.stringify(body), idempotencyKey }),

  getTask: (taskId: string) => apiFetch<Task>(`/tasks/${taskId}`),

  /** HITL: user-approved replan of failed step + downstream (new Quote/reservation). */
  replanRemainingTask: (
    taskId: string,
    body: {
      approval: boolean;
      replacement_worker_ref?: string | null;
      input?: { text?: string; asset_ids?: string[] };
    },
    idempotencyKey = crypto.randomUUID(),
  ) =>
    apiFetch<{
      quote_id: string;
      task: Task;
      preserved_artifact_ids: string[];
      from_task_id: string;
      swapped_worker_ref?: string;
    }>(`/tasks/${taskId}/actions/replan-remaining`, {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  /**
   * Owner-checked artifact download (binary). Uses credentials; does not parse JSON envelope.
   */
  downloadArtifact: async (artifactId: string): Promise<void> => {
    const response = await fetch(
      `${API_BASE}/artifacts/${encodeURIComponent(artifactId)}/download`,
      { credentials: 'include' },
    );

    if (!response.ok) {
      const body = await parseJson(response);
      const error = body as { code?: string; message?: string };
      throw new ApiError(
        response.status,
        error.code ?? 'REQUEST_FAILED',
        error.message ?? `Download failed (${response.status})`,
      );
    }

    const blob = await response.blob();
    const filename = filenameForArtifactDownload(
      artifactId,
      response.headers.get('Content-Disposition'),
      response.headers.get('Content-Type') ?? blob.type,
    );

    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
  },

  getWallet: () => apiFetch<Wallet>('/wallet'),

  getLedger: (cursor?: string) =>
    apiFetch<{ entries: LedgerEntry[]; next_cursor: string | null }>(
      `/wallet/ledger${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),

  createUploadIntent: (body: {
    purpose: string;
    mime_type: string;
    byte_size: number;
    filename?: string;
  }) => apiFetch<UploadIntent>('/assets/upload-intents', { method: 'POST', body: JSON.stringify(body) }),

  completeAsset: (assetId: string) =>
    apiFetch<Asset>(`/assets/${assetId}/complete`, { method: 'POST', body: JSON.stringify({}) }),

  submitFeedback: (body: {
    scope: 'task' | 'chat' | 'crew';
    scope_id: string;
    sentiment: 'positive' | 'negative' | 'neutral';
    tags?: string[];
    comment?: string;
    source?: 'inline' | 'task_result';
  }) =>
    apiFetch<{ id: string }>('/feedback', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey: crypto.randomUUID(),
    }),

  getBillingProducts: () => apiFetch<BillingProductsResponse>('/billing/products'),

  getBillingSubscription: () =>
    apiFetch<BillingSubscriptionResponse>('/billing/subscription'),

  createCheckoutSession: (body: {
    product_key: BillingProductKey;
    return_path?: string;
    /** @deprecated Prefer return_path; kept for existing top-up callers. */
    success_url?: string;
    /** @deprecated Prefer return_path; kept for existing top-up callers. */
    cancel_url?: string;
  }) =>
    apiFetch<CheckoutSession>('/billing/checkout-sessions', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey: crypto.randomUUID(),
    }),

  createPortalSession: (body?: { return_path?: string }) =>
    apiFetch<PortalSession>('/billing/portal-sessions', {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
      idempotencyKey: crypto.randomUUID(),
    }),

  postSyncMutations: (
    mutations: Array<{
      client_mutation_id: string;
      entity_type: 'user.preferences.locale';
      payload: { locale: 'en' | 'zh-TW' | 'zh-CN' };
      base_revision?: number;
    }>,
    idempotencyKey: string,
  ) =>
    apiFetch<{ results: Array<{ client_mutation_id: string; status: string }> }>(
      '/sync/mutations',
      { method: 'POST', body: JSON.stringify({ mutations }), idempotencyKey },
    ),

  patchPreferences: (locale: 'en' | 'zh-TW' | 'zh-CN') =>
    apiFetch<UserPreferences>('/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ locale }),
    }),
};

export async function uploadFile(file: File, purpose?: string): Promise<Asset> {
  const mime_type = inferUploadMimeType(file);
  const resolvedPurpose = purpose ?? defaultUploadPurpose(mime_type);
  const intent = await api.createUploadIntent({
    purpose: resolvedPurpose,
    mime_type,
    byte_size: file.size,
    filename: file.name,
  });

  const uploadResponse = await fetch(intent.upload_url, {
    method: 'PUT',
    headers: intent.headers ?? { 'Content-Type': mime_type },
    body: file,
    credentials: 'include',
  });

  if (!uploadResponse.ok) {
    throw new ApiError(uploadResponse.status, 'UPLOAD_FAILED', 'File upload failed.');
  }

  return api.completeAsset(intent.asset_id);
}

/** Infer MIME when the browser leaves File.type empty (common for some OS pickers). */
export function inferUploadMimeType(file: File): string {
  const typed = file.type?.trim();
  if (typed && typed !== 'application/octet-stream') return typed;
  const name = file.name.toLowerCase();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'text/markdown';
  if (name.endsWith('.txt')) return 'text/plain';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (name.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (name.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  return typed || 'application/octet-stream';
}

/** Home / chat attach: always `generic` so snow + PDF MIME allowlists both accept. */
export function defaultUploadPurpose(mimeType: string): string {
  if (mimeType.startsWith('image/')) return 'generic';
  if (mimeType === 'text/markdown' || mimeType === 'text/plain') return 'generic';
  return 'generic';
}

export function assetDownloadPath(assetId: string): string {
  return `/assets/${encodeURIComponent(assetId)}/download`;
}

export async function fetchAssetBytes(assetId: string): Promise<{
  id: string;
  mime: string;
  bytes: Uint8Array;
  blob: Blob;
}> {
  const response = await fetch(`${API_BASE}${assetDownloadPath(assetId)}`, {
    credentials: 'include',
  });
  if (!response.ok) {
    throw new ApiError(response.status, 'DOWNLOAD_FAILED', 'Asset download failed.');
  }
  const buffer = await response.arrayBuffer();
  const mime =
    response.headers.get('Content-Type')?.split(';')[0]?.trim() || 'application/octet-stream';
  const bytes = new Uint8Array(buffer);
  return {
    id: assetId,
    mime,
    bytes,
    blob: new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)], {
      type: mime,
    }),
  };
}

export async function downloadAsset(assetId: string, filename?: string): Promise<void> {
  const file = await fetchAssetBytes(assetId);
  const url = URL.createObjectURL(file.blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename ?? `${assetId}`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function getApiBase(): string {
  return API_BASE;
}

/** Exported for unit tests — parses RFC 5987 / quoted filename from Content-Disposition. */
export function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8 = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1].trim());
    } catch {
      return utf8[1].trim();
    }
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(header);
  if (quoted?.[1]) return quoted[1];
  const bare = /filename\s*=\s*([^;]+)/i.exec(header);
  return bare?.[1]?.trim() ?? null;
}

/** Prefer Disposition; else derive extension from Content-Type so we never default to bare `.bin`. */
export function filenameForArtifactDownload(
  artifactId: string,
  contentDisposition: string | null,
  contentType: string | null | undefined,
): string {
  const fromHeader = filenameFromContentDisposition(contentDisposition);
  if (fromHeader) return fromHeader;

  const mime = (contentType?.split(';')[0] ?? '').trim().toLowerCase();
  let ext = 'bin';
  if (mime === 'application/pdf' || mime.includes('pdf')) ext = 'pdf';
  else if (mime === 'video/mp4' || mime.startsWith('video/')) ext = 'mp4';
  else if (mime.includes('markdown')) ext = 'md';
  else if (mime.startsWith('image/')) {
    const subtype = mime.slice('image/'.length).replace(/\+.*$/, '');
    ext = subtype === 'jpeg' ? 'jpg' : subtype || 'bin';
  } else if (mime.startsWith('text/')) ext = 'txt';
  else if (mime === 'application/zip' || mime.includes('zip')) ext = 'zip';

  return `${artifactId}.${ext}`;
}

export function artifactDownloadPath(artifactId: string): string {
  return `/artifacts/${encodeURIComponent(artifactId)}/download`;
}
