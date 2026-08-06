/**
 * Phase-1 seed geo policy — route / logical-model denylist for region-fragile models.
 * Not all_location_guaranteed. Maintained offline; runtime never uses LLM for policy.
 *
 * Policy: asia_default_capability_closed
 * Version bumps when seed deny rules change.
 */
export const GEO_POLICY_VERSION = 'asia_primary.v2.2026-08-04';

/** Logical model ids (or substrings) denied under asia_primary tier. */
export const ASIA_PRIMARY_LOGICAL_MODEL_DENY = [
  'gemini',
] as const;

/** provider_model_id / route key substrings denied under asia_primary. */
export const ASIA_PRIMARY_MODEL_ID_DENY = [
  'gemini',
  'google/gemini',
  'google:gemini',
] as const;

/**
 * Optional per-country extra denylist (ISO → substrings).
 * Empty for Phase 1 beyond tier rules; extend without ACR.
 */
export const COUNTRY_EXTRA_MODEL_DENY: Record<string, readonly string[]> = {
  // Example: keep empty — asia_primary tier already covers Gemini family.
};

/** Gate B stub: Phase 1 assumes platform OpenRouter/Runware accounts are approved. */
export const GATE_B_STUB_APPROVED = true;
