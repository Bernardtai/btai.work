/**
 * Server-side provider/model health cache + circuit breaker.
 * Keyed by provider + model + execution region/account — NOT browser user country.
 *
 * KV-backed store is async so isCircuitOpen reads persisted state across isolates.
 * Half-open: after open_until expires, one probe is allowed (half_open); success closes,
 * failure re-opens.
 */

import type { ProviderFailureKind } from './failure-classify';

export type HealthKeyParts = {
  provider: string;
  model_id: string;
  execution_region: string;
  account?: string;
};

export type ImageWorkerCandidate = {
  worker_ref: string;
  role_title: string;
  tier?: string;
  output_modalities?: string[];
  io_contract?: { input_mimes?: string[]; output_mimes?: string[] };
  search_tags?: string[];
  abilities: Record<string, unknown>;
  provider: string;
  model_id: string;
  /** Comparable cost in Credits when known; null = unknown (do not claim cheaper). */
  cost_credits: number | null;
  cost_unknown?: boolean;
};

export type HealthState = {
  failures: number;
  open: boolean;
  half_open?: boolean;
  open_until?: number;
  last_kind?: ProviderFailureKind;
  probe_inflight?: boolean;
};

export type ProviderHealthStore = {
  recordSuccess(key: HealthKeyParts): Promise<void>;
  recordFailure(input: HealthKeyParts & { kind: ProviderFailureKind }): Promise<void>;
  isCircuitOpen(key: HealthKeyParts): Promise<boolean>;
  /** True when circuit is half-open (probe allowed). */
  isHalfOpen(key: HealthKeyParts): Promise<boolean>;
  getState(key: HealthKeyParts): Promise<HealthState>;
};

export const FAILURE_OPEN_THRESHOLD = 3;
export const CIRCUIT_TTL_MS = 5 * 60 * 1000;

export function healthKey(parts: HealthKeyParts): string {
  const account = parts.account?.trim() || 'default';
  return `${parts.provider}::${parts.model_id}::${parts.execution_region}::${account}`;
}

type MemEntry = {
  failures: number;
  open_until: number;
  last_kind?: ProviderFailureKind;
  half_open: boolean;
  probe_inflight: boolean;
};

function entryToState(e: MemEntry | undefined, now = Date.now()): HealthState {
  if (!e) return { failures: 0, open: false };
  if (e.open_until > 0 && e.open_until <= now) {
    // Expired → half-open (probe allowed once).
    return {
      failures: e.failures,
      open: false,
      half_open: true,
      open_until: e.open_until,
      last_kind: e.last_kind,
      probe_inflight: e.probe_inflight,
    };
  }
  const open = e.open_until > now;
  return {
    failures: e.failures,
    open,
    half_open: e.half_open && !open,
    open_until: e.open_until || undefined,
    last_kind: e.last_kind,
    probe_inflight: e.probe_inflight,
  };
}

/** In-memory async store (tests + single-isolate fallback). */
export function createMemoryProviderHealth(
  opts?: { openThreshold?: number; ttlMs?: number; now?: () => number },
): ProviderHealthStore {
  const threshold = opts?.openThreshold ?? FAILURE_OPEN_THRESHOLD;
  const ttl = opts?.ttlMs ?? CIRCUIT_TTL_MS;
  const nowFn = opts?.now ?? Date.now;
  const map = new Map<string, MemEntry>();

  return {
    async recordSuccess(key) {
      map.delete(healthKey(key));
    },
    async recordFailure(input) {
      const k = healthKey(input);
      const now = nowFn();
      const prev = map.get(k) ?? {
        failures: 0,
        open_until: 0,
        half_open: false,
        probe_inflight: false,
      };
      const failures = prev.failures + 1;
      const shouldOpen =
        failures >= threshold ||
        input.kind === 'region_policy' ||
        input.kind === 'temporary_unavailable' ||
        prev.half_open; // failed probe → re-open
      map.set(k, {
        failures,
        open_until: shouldOpen ? now + ttl : 0,
        last_kind: input.kind,
        half_open: false,
        probe_inflight: false,
      });
    },
    async isCircuitOpen(key) {
      const state = await this.getState(key);
      if (state.half_open) {
        // Allow one probe: mark inflight and treat as not open for this call.
        const e = map.get(healthKey(key));
        if (e && !e.probe_inflight) {
          e.probe_inflight = true;
          e.half_open = true;
          e.open_until = 0;
          map.set(healthKey(key), e);
          return false;
        }
        // Second concurrent probe while first inflight → still open.
        if (e?.probe_inflight) return true;
        return false;
      }
      return state.open;
    },
    async isHalfOpen(key) {
      const state = await this.getState(key);
      return Boolean(state.half_open);
    },
    async getState(key) {
      const e = map.get(healthKey(key));
      if (!e) return { failures: 0, open: false };
      const now = nowFn();
      if (e.open_until > 0 && e.open_until <= now && !e.half_open) {
        e.half_open = true;
        e.open_until = 0;
        map.set(healthKey(key), e);
      }
      return entryToState(e, now);
    },
  };
}

const TIER_RANK: Record<string, number> = {
  intern: 0,
  junior: 1,
  mid: 2,
  standard: 2,
  senior: 3,
  utility: 1,
};

export function tierRank(tier?: string): number {
  if (!tier) return 2;
  return TIER_RANK[tier.toLowerCase()] ?? 2;
}

/**
 * Compatible healthy image workers for HITL swap offer.
 * Sort: known cheaper cost first, then same/lower tier, then unknown cost last.
 * Never claim "cheaper" when cost_unknown.
 */
export async function listHealthyImageFallbackCandidates(
  candidates: ImageWorkerCandidate[],
  health: ProviderHealthStore,
  opts: {
    failed_worker_ref: string;
    execution_region: string;
    same_tier_or_cheaper?: boolean;
    failed_tier?: string;
  },
): Promise<ImageWorkerCandidate[]> {
  const failedRank = tierRank(opts.failed_tier);
  const out: ImageWorkerCandidate[] = [];
  for (const c of candidates) {
    if (c.worker_ref === opts.failed_worker_ref) continue;
    if (!(c.output_modalities ?? []).includes('image')) continue;
    if (opts.same_tier_or_cheaper !== false && tierRank(c.tier) > failedRank) continue;
    const open = await health.isCircuitOpen({
      provider: c.provider,
      model_id: c.model_id,
      execution_region: opts.execution_region,
    });
    if (open) continue;
    out.push(c);
  }
  return out.sort((a, b) => {
    const aKnown = a.cost_credits != null && !a.cost_unknown;
    const bKnown = b.cost_credits != null && !b.cost_unknown;
    if (aKnown && bKnown) {
      const costDiff = (a.cost_credits ?? 0) - (b.cost_credits ?? 0);
      if (costDiff !== 0) return costDiff;
    } else if (aKnown !== bKnown) {
      return aKnown ? -1 : 1; // known cost before unknown
    }
    return tierRank(a.tier) - tierRank(b.tier);
  });
}

type PersistedHealth = {
  failures: number;
  open_until: number;
  last_kind?: ProviderFailureKind;
  half_open?: boolean;
  probe_inflight?: boolean;
};

/**
 * KV-backed health store — reads/writes persisted state across isolates.
 * Soft memory cache for same-request coalescing only; isCircuitOpen always
 * revalidates from KV when memory miss or open_until near expiry.
 */
export function createKvProviderHealth(
  kv: KVNamespace | null | undefined,
  opts?: { prefix?: string; openThreshold?: number; ttlMs?: number; now?: () => number },
): ProviderHealthStore {
  const memory = createMemoryProviderHealth(opts);
  if (!kv) return memory;

  const store = kv;
  const prefix = opts?.prefix ?? 'provider_health:';
  const ttlSec = Math.ceil((opts?.ttlMs ?? CIRCUIT_TTL_MS) / 1000);
  const threshold = opts?.openThreshold ?? FAILURE_OPEN_THRESHOLD;
  const ttl = opts?.ttlMs ?? CIRCUIT_TTL_MS;
  const nowFn = opts?.now ?? Date.now;
  const local = new Map<string, MemEntry>();

  async function readKv(key: string): Promise<MemEntry | null> {
    try {
      const raw = await store.get(prefix + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PersistedHealth;
      return {
        failures: Number(parsed.failures) || 0,
        open_until: Number(parsed.open_until) || 0,
        last_kind: parsed.last_kind,
        half_open: Boolean(parsed.half_open),
        probe_inflight: Boolean(parsed.probe_inflight),
      };
    } catch {
      return null;
    }
  }

  async function writeKv(key: string, entry: MemEntry): Promise<void> {
    const body: PersistedHealth = {
      failures: entry.failures,
      open_until: entry.open_until,
      last_kind: entry.last_kind,
      half_open: entry.half_open,
      probe_inflight: entry.probe_inflight,
    };
    await store.put(prefix + key, JSON.stringify(body), {
      expirationTtl: Math.max(60, ttlSec),
    });
  }

  async function load(keyParts: HealthKeyParts): Promise<MemEntry | null> {
    const k = healthKey(keyParts);
    const cached = local.get(k);
    const now = nowFn();
    if (cached && cached.open_until > now + 1000) return cached;
    const fromKv = await readKv(k);
    if (fromKv) {
      local.set(k, fromKv);
      return fromKv;
    }
    return cached ?? null;
  }

  return {
    async recordSuccess(key) {
      const k = healthKey(key);
      local.delete(k);
      await memory.recordSuccess(key);
      try {
        await kv.delete(prefix + k);
      } catch {
        // ignore
      }
    },
    async recordFailure(input) {
      const k = healthKey(input);
      const now = nowFn();
      const prev =
        (await load(input)) ??
        ({
          failures: 0,
          open_until: 0,
          half_open: false,
          probe_inflight: false,
        } satisfies MemEntry);
      const failures = prev.failures + 1;
      const shouldOpen =
        failures >= threshold ||
        input.kind === 'region_policy' ||
        input.kind === 'temporary_unavailable' ||
        prev.half_open;
      const next: MemEntry = {
        failures,
        open_until: shouldOpen ? now + ttl : 0,
        last_kind: input.kind,
        half_open: false,
        probe_inflight: false,
      };
      local.set(k, next);
      await writeKv(k, next);
      await memory.recordFailure(input);
    },
    async isCircuitOpen(key) {
      const e = await load(key);
      if (!e) return false;
      const now = nowFn();
      if (e.open_until > now) return true;
      if (e.open_until > 0 && e.open_until <= now) {
        // Transition to half-open; allow one probe.
        if (!e.probe_inflight) {
          const half: MemEntry = {
            ...e,
            open_until: 0,
            half_open: true,
            probe_inflight: true,
          };
          local.set(healthKey(key), half);
          await writeKv(healthKey(key), half);
          return false;
        }
        return true;
      }
      if (e.half_open && e.probe_inflight) return true;
      if (e.half_open) return false;
      return false;
    },
    async isHalfOpen(key) {
      const e = await load(key);
      if (!e) return false;
      const now = nowFn();
      if (e.open_until > 0 && e.open_until <= now) return true;
      return Boolean(e.half_open);
    },
    async getState(key) {
      const e = await load(key);
      return entryToState(e ?? undefined, nowFn());
    },
  };
}

/** Comparable flat job cost from rate cards; null if not comparable. */
export function comparableWorkerCostCredits(
  rateCards: Record<string, { unit?: string; credits_per_unit_block?: number }> | undefined,
  rateCardIds: string[] | undefined,
): { cost_credits: number | null; cost_unknown: boolean } {
  if (!rateCards || !rateCardIds?.length) {
    return { cost_credits: null, cost_unknown: true };
  }
  for (const id of rateCardIds) {
    const card = rateCards[id];
    if (!card) continue;
    if (card.unit === 'job' || id.includes('per_job') || id.includes('per_image')) {
      const n = Number(card.credits_per_unit_block);
      if (Number.isFinite(n) && n >= 0) {
        return { cost_credits: n, cost_unknown: false };
      }
    }
  }
  // Token cards are not comparable for single-image swap ranking.
  return { cost_credits: null, cost_unknown: true };
}
