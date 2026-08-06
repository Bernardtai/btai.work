/**
 * Catalog-time Credits rate formula (ADR-0008 + CONTEXT).
 *
 * Locked constants:
 * - Top-up: USD $12 → 1,000,000 Credits  ⇒  CREDITS_PER_USD = 1e6 / 12
 * - Markup: ×2 on provider USD cost at catalog bake-in (not at Capture)
 * - Rate basis: max-cost provider binding for the logical model
 *
 * Token math (per rate card, input or output separately):
 *   credits_per_1k = round2( usd_per_m_tokens * 2 * CREDITS_PER_USD / 1000 )
 *                 = round2( usd_per_m_tokens * 2000 / 12 )
 *
 * “Input + output together” means both sides are priced from the same
 * max-cost binding; a 1k-in + 1k-out session costs input_rate + output_rate.
 *
 * Non-token (image / second / query / page):
 *   credits_per_unit = round2( usd_per_unit * 2 * CREDITS_PER_USD )
 */

export const USD_PER_MILLION_CREDITS = 12;
export const CREDITS_PER_USD = 1_000_000 / USD_PER_MILLION_CREDITS;
export const MARKUP_MULTIPLIER = 2;

export type ProviderCostBinding = {
  provider?: string;
  provider_model_id?: string;
  cost_basis_usd_per_m_prompt?: number | null;
  cost_basis_usd_per_m_completion?: number | null;
  cost_basis_usd_per_unit?: number | null;
  cost_basis_usd?: number | null;
  cost_unit?: string | null;
};

export function roundCredits2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

/** Credits per 1,000 tokens from provider $/M tokens (already includes ×2). */
export function creditsPer1kTokensFromUsdPerM(usdPerM: number): number {
  return roundCredits2((usdPerM * MARKUP_MULTIPLIER * CREDITS_PER_USD) / 1000);
}

/** Credits per discrete unit (image, second, query, page) from provider USD/unit. */
export function creditsPerUnitFromUsd(usdPerUnit: number): number {
  return roundCredits2(usdPerUnit * MARKUP_MULTIPLIER * CREDITS_PER_USD);
}

/** Combined score for picking the most expensive provider binding. */
export function bindingCostScore(b: ProviderCostBinding): number {
  const prompt = Number(b.cost_basis_usd_per_m_prompt) || 0;
  const completion = Number(b.cost_basis_usd_per_m_completion) || 0;
  const unit =
    Number(b.cost_basis_usd_per_unit) ||
    Number(b.cost_basis_usd) ||
    0;
  // Token models: sum prompt+completion $/M. Unit models: unit USD.
  if (prompt > 0 || completion > 0) return prompt + completion;
  return unit;
}

export function pickMaxCostBinding<T extends ProviderCostBinding>(
  bindings: T[] | undefined | null,
): T | null {
  if (!bindings?.length) return null;
  let best: T | null = null;
  let bestScore = -1;
  for (const b of bindings) {
    const score = bindingCostScore(b);
    if (score > bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best;
}

export function tokenRatesFromBinding(b: ProviderCostBinding | null): {
  input_credits_per_1k: number;
  output_credits_per_1k: number;
  combined_1k_in_plus_1k_out: number;
} {
  const prompt = Number(b?.cost_basis_usd_per_m_prompt) || 0;
  const completion = Number(b?.cost_basis_usd_per_m_completion) || 0;
  const input = creditsPer1kTokensFromUsdPerM(prompt);
  const output = creditsPer1kTokensFromUsdPerM(completion);
  return {
    input_credits_per_1k: input,
    output_credits_per_1k: output,
    combined_1k_in_plus_1k_out: roundCredits2(input + output),
  };
}

export function unitRateFromBinding(b: ProviderCostBinding | null): number {
  const usd =
    Number(b?.cost_basis_usd_per_unit) || Number(b?.cost_basis_usd) || 0;
  return creditsPerUnitFromUsd(usd);
}

/** Scale a 1k image rate for resolution tiers (illustrative until provider publishes). */
export function resolutionScaledCredits(
  base1kCredits: number,
  resolution: '1k' | '1.5k' | '2k',
): number {
  const factor = resolution === '1k' ? 1 : resolution === '1.5k' ? 1.5 : 2;
  return roundCredits2(base1kCredits * factor);
}
