import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  computeCatalogStepsQuote,
  resolveMyCrewStepsForExecution,
} from '../pricing/my-crew-quote';
import type { MyCrew } from '../crews/types';
import {
  clampCatalogCaptureCredits,
  creditsFromCatalogFlat,
} from './credits';

describe('I2I fractional rate-card · reserve/capture invariant', () => {
  it('rate card image.mid.per_image is 3333.33 (round2), not integer 3333', () => {
    const catalog = loadSeedCatalog();
    const card = catalog.rate_cards?.['image.mid.per_image'];
    expect(card?.credits_per_unit_block).toBe(3333.33);
    expect(card?.unit).toBe('image');

    const usage = creditsFromCatalogFlat(catalog.rate_cards, ['image.mid.per_image'], 1);
    expect(usage).toBe(3333.33);
  });

  it('quote ceiling Math.round(3333.33)=3333; capture must not use raw 3333.33', async () => {
    const catalog = loadSeedCatalog();
    const workerRef = await opaqueWorkerRef('image_editor.mid.riverflow-2.0-fast');
    const crew: MyCrew = {
      id: 'crew_i2i_inv',
      slug: 'user.i2i',
      title: 'I2I',
      description: 'style',
      icon: '🖼',
      visibility: 'private',
      status: 'draft',
      step_count: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: workerRef,
          role_label: '中級設計師',
          prompt: 'watercolor',
          reads: ['user_input'],
          writes: ['image_out'],
        },
      ],
    };

    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const quote = computeCatalogStepsQuote(catalog, crew.id, resolved.steps, {
      text: 'watercolor',
    });

    const usage = creditsFromCatalogFlat(
      catalog.rate_cards,
      ['image.mid.per_image'],
      1,
    );
    expect(usage).toBe(3333.33);
    // line_items keep rate-card float; reserved ceiling is integer-rounded
    expect(quote.line_items[0]?.credits).toBe(3333.33);
    expect(quote.max_reserved_credits).toBe(3333);
    expect(quote.estimated_credits).toBe(3333);

    // Trap the evaluation-report mistake: usage float > reserved ceiling
    expect(usage).toBeGreaterThan(quote.max_reserved_credits);

    const captured = clampCatalogCaptureCredits(usage, quote.max_reserved_credits);
    expect(captured).toBe(3333);
    expect(captured).toBeLessThanOrEqual(quote.max_reserved_credits);
    expect(Number.isInteger(captured)).toBe(true);

    // Capturing raw usage without clamp would violate actual ≤ max_reserved
    expect(usage > quote.max_reserved_credits).toBe(true);
  });

  it('clampCatalogCaptureCredits never exceeds ceiling', () => {
    expect(clampCatalogCaptureCredits(3333.33, 3333)).toBe(3333);
    expect(clampCatalogCaptureCredits(4000, 3333)).toBe(3333);
    expect(clampCatalogCaptureCredits(10.4, 100)).toBe(10);
    expect(clampCatalogCaptureCredits(-1, 100)).toBe(0);
  });
});
