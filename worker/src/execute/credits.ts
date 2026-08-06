import { roundCredits2 } from '../catalog/credit-rate';
import type { CatalogDocument, CatalogRateCard } from '../catalog/document-types';

/**
 * Capture math: rate-card unit batches, **no ceil** on partial blocks (CONTEXT / ADR-0008).
 * credits = (tokens / unit_block_size) * credits_per_unit_block
 */
export function creditsForTokenUsage(
  rateCards: Record<string, CatalogRateCard> | undefined,
  rateCardIds: string[],
  inputTokens: number,
  outputTokens: number,
): number {
  if (!rateCards || rateCardIds.length === 0) {
    return 0;
  }

  let inputCard: CatalogRateCard | undefined;
  let outputCard: CatalogRateCard | undefined;

  for (const id of rateCardIds) {
    const card = rateCards[id];
    if (!card) continue;
    if (id.includes('.input') || id.endsWith('_input')) inputCard = card;
    else if (id.includes('.output') || id.endsWith('_output')) outputCard = card;
    else if (card.unit === 'token' && !inputCard) inputCard = card;
  }

  const inCredits = tokenCardCredits(inputCard, inputTokens);
  const outCredits = tokenCardCredits(outputCard, outputTokens);
  return roundCredits2(inCredits + outCredits);
}

function tokenCardCredits(card: CatalogRateCard | undefined, tokens: number): number {
  if (!card || tokens <= 0) return 0;
  const block = Number(card.unit_block_size) || 1000;
  const rate = Number(card.credits_per_unit_block) || 0;
  return (tokens / block) * rate;
}

/**
 * Flat per-unit Capture (image / second / job).
 * Third arg is **unit count** (images or seconds); falls back to that count only
 * when no matching rate card exists (honest under-charge signal for tests).
 */
export function creditsFromCatalogFlat(
  rateCards: Record<string, CatalogRateCard> | undefined,
  rateCardIds: string[],
  unitCount: number,
): number {
  const count = Number.isFinite(unitCount) && unitCount > 0 ? unitCount : 1;
  if (!rateCards) return count;
  for (const id of rateCardIds) {
    const card = rateCards[id];
    if (!card) continue;
    const unit = String(card.unit ?? '').toLowerCase();
    const isFlat =
      unit === 'job' ||
      unit === 'image' ||
      unit === 'second' ||
      id.includes('per_job') ||
      id.includes('per_image') ||
      id.includes('per_second');
    if (!isFlat) continue;
    const block = Number(card.unit_block_size) || 1;
    const rate = Number(card.credits_per_unit_block) || 0;
    return roundCredits2((count / block) * rate);
  }
  return count;
}

/**
 * Catalog-steps ledger Capture: wallet/ledger Credits are INTEGER.
 * Round usage to whole Credits, then never exceed the reserved ceiling
 * (quote max_reserved / task_reservations.reserved_credits).
 * Do not treat rate-card round2 floats (e.g. 3333.33) as the Capture amount.
 */
export function clampCatalogCaptureCredits(
  usageCredits: number,
  reserveCeiling: number,
): number {
  const ceiling = Math.max(0, reserveCeiling);
  const rounded = Math.max(0, Math.round(usageCredits));
  return Math.min(ceiling, rounded);
}

export function estimateResearchQuoteCredits(
  catalog: CatalogDocument,
  rateCardIds: string[],
  text: string,
): { estimated_credits: number; max_reserved_credits: number } {
  const charCount = Math.max(1, text.trim().length);
  const estInputTokens = Math.max(200, Math.ceil(charCount / 4) + 400);
  const estOutputTokens = Math.min(4096, Math.max(400, Math.ceil(estInputTokens * 1.5)));
  const estimated = creditsForTokenUsage(
    catalog.rate_cards,
    rateCardIds,
    estInputTokens,
    estOutputTokens,
  );
  const ceiling = creditsForTokenUsage(
    catalog.rate_cards,
    rateCardIds,
    estInputTokens,
    Math.max(estOutputTokens, 8192),
  );
  return {
    estimated_credits: Math.max(1, Math.round(estimated)),
    max_reserved_credits: Math.max(1, Math.round(ceiling)),
  };
}
