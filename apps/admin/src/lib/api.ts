const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
  || 'http://localhost:8787';

export class AdminApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'AdminApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}/v1/admin${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const body = (await response.json().catch(() => ({}))) as {
    data?: T;
    code?: string;
    message?: string;
    details?: unknown;
  };

  if (!response.ok) {
    throw new AdminApiError(
      response.status,
      body.code ?? 'ERROR',
      body.message ?? `Request failed (${response.status})`,
      body.details,
    );
  }

  return body.data as T;
}

export interface AdminSession {
  admin: { id: string; username: string; status: string };
  expires_at: string;
}

export interface CatalogPersonNames {
  en?: string;
  'zh-TW'?: string;
  'zh-CN'?: string;
}

export interface CatalogRateCard {
  unit?: string;
  credits_per_unit_block?: number;
  unit_block_size?: number;
  provisional?: boolean;
  resolution?: string;
  [key: string]: unknown;
}

export interface CatalogProviderBinding {
  provider: string;
  provider_model_id: string;
  priority?: number;
  cost_basis_usd_per_m_prompt?: number;
  cost_basis_usd_per_m_completion?: number;
  cost_basis_usd_per_unit?: number;
  cost_unit?: string;
  cost_basis_provisional?: boolean;
  config_overrides?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CatalogModelRoute {
  logical_model_id?: string | null;
  display_name?: string;
  bindings?: CatalogProviderBinding[];
  rate_card_ids?: string[];
  abilities?: Record<string, unknown>;
  config_schema?: Record<string, unknown>;
  context_window?: number | null;
  [key: string]: unknown;
}

export interface CatalogWorkerRow {
  id: string;
  person_name?: string;
  person_name_zh?: string;
  person_name_zh_cn?: string;
  person_names?: CatalogPersonNames;
  display_name?: string;
  display_name_en?: string;
  role_title?: string;
  role_family?: string;
  role_family_zh?: string;
  tier?: string;
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  executable?: boolean;
  enabled?: boolean;
  status?: 'active' | 'draft' | 'disabled';
  model_route?: string;
  logical_model_id?: string | null;
  legacy_ids?: string[];
  rate_card_ids?: string[];
  bindings?: CatalogProviderBinding[];
  specialties?: string[];
  specialty_tags?: string[];
  search_tags?: string[];
  base_prompt?: string;
  description?: string;
  context_window?: number | null;
  avatar_url?: string;
  sort_order?: number;
  featured?: boolean;
  visibility?: 'public' | 'internal' | 'hidden';
  notes?: string;
  abilities?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CatalogDraftResponse {
  lane: string;
  catalog_version: string;
  updated_at: string;
  catalog: {
    catalog_version: string;
    workers: CatalogWorkerRow[];
    crews: Array<{ id: string; title?: string; executable?: boolean }>;
    rate_cards?: Record<string, CatalogRateCard>;
    model_routes?: Record<string, CatalogModelRoute>;
    v0_roster_ids?: string[];
  };
}

export const adminApi = {
  login(username: string, password: string) {
    return request<AdminSession>('/session', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },
  session() {
    return request<AdminSession>('/session');
  },
  logout() {
    return request<{ ok: boolean }>('/session', { method: 'DELETE' });
  },
  getDraftCatalog() {
    return request<CatalogDraftResponse>('/catalog/draft');
  },
  getPublishedCatalog() {
    return request<CatalogDraftResponse>('/catalog/published');
  },
  publishCatalog(note?: string) {
    return request<{ catalog_version: string; published_at: string }>('/catalog/publish', {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },
  discardDraft() {
    return request<CatalogDraftResponse>('/catalog/discard', { method: 'POST' });
  },
  syncSeedOverlays() {
    return request<{
      updated_worker_ids: string[];
      catalog_version: string;
      updated_at: string;
      catalog: CatalogDraftResponse['catalog'];
    }>('/catalog/sync-seed-overlays', { method: 'POST' });
  },
  /** DANGEROUS: replaces entire draft with repo seed. */
  reloadDraftFromSeed() {
    return request<{
      lane: string;
      catalog_version: string;
      updated_at: string;
      catalog: CatalogDraftResponse['catalog'];
      warning?: string;
    }>('/catalog/reload-draft-from-seed', {
      method: 'POST',
      body: JSON.stringify({ confirm: 'RELOAD_DRAFT_FROM_SEED' }),
    });
  },
  getWorker(workerId: string) {
    return request<{
      catalog_version: string;
      updated_at: string;
      worker: CatalogWorkerRow;
      model_route: CatalogModelRoute | null;
      rate_cards: Record<string, CatalogRateCard>;
    }>(`/workers/${encodeURIComponent(workerId)}`);
  },
  createWorker(worker: Partial<CatalogWorkerRow> & { id: string }) {
    return request<{
      catalog_version: string;
      updated_at: string;
      worker: CatalogWorkerRow;
    }>('/workers', {
      method: 'POST',
      body: JSON.stringify(worker),
    });
  },
  patchWorker(workerId: string, patch: Partial<CatalogWorkerRow>) {
    return request<{
      catalog_version: string;
      updated_at: string;
      worker: CatalogWorkerRow;
    }>(`/workers/${encodeURIComponent(workerId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  patchRateCard(rateCardId: string, patch: Partial<CatalogRateCard>) {
    return request<{
      catalog_version: string;
      updated_at: string;
      rate_card: CatalogRateCard;
    }>(`/rate-cards/${encodeURIComponent(rateCardId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  patchModelRoute(routeId: string, patch: Partial<CatalogModelRoute>) {
    return request<{
      catalog_version: string;
      updated_at: string;
      model_route: CatalogModelRoute;
    }>(`/model-routes/${encodeURIComponent(routeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  listUsers() {
    return request<{
      users: Array<{
        id: string;
        email: string;
        display_name: string | null;
        status: string;
        created_at: string;
        credits: { available: number; reserved: number };
      }>;
    }>('/users');
  },
  listCrews() {
    return request<{
      catalog_version: string;
      crews: Array<{
        id: string;
        title?: string;
        title_en?: string;
        executable: boolean;
        step_count: number;
      }>;
    }>('/crews');
  },
  getUsage() {
    return request<{ status: string; message: string }>('/usage');
  },
};
