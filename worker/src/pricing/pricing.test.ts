import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import {
  buildSnowBillableSteps,
  computeIdeaToVideoQuote,
  computeIllustratedPdfQuote,
  computePdfQuote,
  computeQuote,
  computeSnowCaptureCredits,
  computeSnowQuote,
  computeSocialPostQuote,
  computeWallpaperOutpaintQuote,
  computeQaBriefQuote,
  computeBrandVisualQuote,
  computeKnowledgeBriefQuote,
  sumSnowCeilingCredits,
} from './service';

/** Golden: Σ max_units×rate from seed snow internal_steps (existing rate cards only). */
function expectedSnowCeiling(): number {
  const cards = loadSeedCatalog().rate_cards!;
  const visionIn = (8000 / 1000) * Number(cards['text.vision.mid.input']!.credits_per_unit_block);
  const visionOut = (2048 / 1000) * Number(cards['text.vision.mid.output']!.credits_per_unit_block);
  const image = 1 * Number(cards['image.senior.per_image']!.credits_per_unit_block);
  const video = 5 * Number(cards['video.mid.per_second']!.credits_per_unit_block);
  const mux = 1 * Number(cards['tool.video_process.per_job']!.credits_per_unit_block);
  return Math.round(visionIn + visionOut + image + video + mux);
}

describe('pricing service', () => {
  it('returns snow quote from R-card max_units × rate (not fixed 210k)', () => {
    const quote = computeSnowQuote();
    const expected = expectedSnowCeiling();

    expect(quote.max_reserved_credits).toBe(expected);
    expect(quote.estimated_credits).toBe(expected);
    expect(quote.max_reserved_credits).not.toBe(210_000);
    expect(quote.line_items.length).toBe(4);
    expect(quote.line_items.reduce((s, i) => s + i.credits, 0)).toBe(expected);
    expect(quote.route_snapshot.pricing).toBe('r-card');
    expect(Array.isArray(quote.route_snapshot.snow_billable_steps)).toBe(true);
    expect(Array.isArray(quote.route_snapshot.crew_steps)).toBe(true);
    expect(quote.execution_snapshot?.crew_steps[0]?.worker_id).toBe(
      'animator.mid.seedance-2.0-fast',
    );
    expect(quote.execution_snapshot?.crew_steps[0]?.legacy_worker_id).toBe('animator.standard');
    expect(quote.execution_snapshot?.allowed_bindings?.length).toBeGreaterThan(0);
  });

  it('binds each snow internal step to existing rate cards + max_units', () => {
    const steps = buildSnowBillableSteps();
    expect(steps.map((s) => s.step_key)).toEqual([
      'vision_analyze',
      'end_scene_image',
      'i2v_render',
      'audio_mux',
    ]);
    expect(steps[0]!.rate_cards.map((c) => c.rate_card_id)).toEqual([
      'text.vision.mid.input',
      'text.vision.mid.output',
    ]);
    expect(steps[1]!.rate_cards[0]!.rate_card_id).toBe('image.senior.per_image');
    expect(steps[1]!.rate_cards[0]!.max_units).toBe(1);
    expect(steps[2]!.rate_cards[0]!.rate_card_id).toBe('video.mid.per_second');
    expect(steps[2]!.rate_cards[0]!.max_units).toBe(5);
    expect(steps[3]!.rate_cards[0]!.credits_per_unit_block).toBe(5);
    expect(steps[3]!.audio_asset_ref).toBe('platform/snow/music.mp3');
    expect(sumSnowCeilingCredits(steps)).toBe(expectedSnowCeiling());
  });

  it('captures ≤ ceiling from usage × frozen rate cards; legal 0 stays 0', () => {
    const steps = buildSnowBillableSteps();
    const ceiling = sumSnowCeilingCredits(steps);

    const full = computeSnowCaptureCredits(
      steps,
      { duration_seconds: 5, image_count: 1, job_count: 1 },
      ceiling,
    );
    expect(full).toBe(ceiling);

    const shortVideo = computeSnowCaptureCredits(
      steps,
      { duration_seconds: 3, image_count: 1, job_count: 1, input_tokens: 0, output_tokens: 0 },
      ceiling,
    );
    expect(shortVideo).toBeLessThan(ceiling);
    expect(shortVideo).toBeGreaterThan(0);

    const zeroCards = steps.map((step) => ({
      ...step,
      rate_cards: step.rate_cards.map((card) => ({
        ...card,
        credits_per_unit_block: 0,
        ceiling_credits: 0,
      })),
      ceiling_credits: 0,
      allowed_bindings: step.allowed_bindings,
    }));
    expect(computeSnowCaptureCredits(zeroCards, { duration_seconds: 5 }, 0)).toBe(0);
  });

  it('freezes rate-card unit/block/credits/max_units on each billable step', () => {
    const steps = buildSnowBillableSteps();
    for (const step of steps) {
      expect(Array.isArray(step.allowed_bindings)).toBe(true);
      for (const card of step.rate_cards) {
        expect(card.rate_card_id).toBeTruthy();
        expect(card.unit_block_size).toBeGreaterThan(0);
        expect(Number.isFinite(card.credits_per_unit_block)).toBe(true);
        expect(card.max_units).toBeGreaterThanOrEqual(0);
      }
    }
    expect(steps[3]!.rate_cards[0]!.credits_per_unit_block).toBe(5);
  });

  it('keeps intern/zero snow rates at 0 without Math.max(1) rewrite', () => {
    const catalog = structuredClone(loadSeedCatalog());
    for (const card of Object.values(catalog.rate_cards ?? {})) {
      (card as { credits_per_unit_block: number }).credits_per_unit_block = 0;
    }
    const quote = computeSnowQuote(catalog);
    expect(quote.estimated_credits).toBe(0);
    expect(quote.max_reserved_credits).toBe(0);
    expect(quote.line_items.every((item) => item.credits === 0)).toBe(true);
  });

  it('returns pdf quote with section cap breakdown', () => {
    const quote = computePdfQuote({ text: 'a'.repeat(5000) });
    expect(quote.line_items.length).toBeGreaterThanOrEqual(2);
    expect(quote.max_reserved_credits).toBeGreaterThan(quote.estimated_credits);
    expect(quote.line_items.some((i) => /DOCX/i.test(i.label))).toBe(true);
  });

  it('returns idea-to-video quote with four collaborative steps from rate cards', () => {
    const quote = computeIdeaToVideoQuote({ text: 'A paper boat at dusk' });
    expect(quote.line_items).toHaveLength(4);
    expect(quote.execution_snapshot?.crew_steps).toHaveLength(4);
    expect(quote.estimated_credits).toBeGreaterThan(50_000);
    expect(quote.max_reserved_credits).toBeGreaterThanOrEqual(quote.estimated_credits);
    // Animator ceiling = video.mid.per_second × 5 (not a hardcoded 64k).
    const animatorLine = quote.line_items.find((i) => /動畫師|I2V/i.test(i.label));
    expect(animatorLine?.credits).toBe(50_000);
    const styleLine = quote.line_items.find((i) => /style frame|平面/i.test(i.label));
    expect(styleLine?.credits).toBe(4_000);
    expect(computeQuote('crew', 'official.idea-to-video-concept', { text: 'x' }).estimated_credits).toBe(
      computeIdeaToVideoQuote({ text: 'x' }).estimated_credits,
    );
  });

  it('returns social-post quote with writer + capped image set and step_plans', () => {
    const quote = computeSocialPostQuote({ text: 'Launch a cozy cafe IG pack' });
    expect(quote.line_items).toHaveLength(2);
    expect(quote.execution_snapshot?.crew_steps).toHaveLength(2);
    expect(quote.max_reserved_credits).toBeGreaterThanOrEqual(quote.estimated_credits);
    expect(quote.line_items.some((i) => /配圖|image|張/i.test(i.label))).toBe(true);
    const plans = (quote.execution_snapshot as { step_plans?: unknown[] } | undefined)?.step_plans;
    expect(Array.isArray(plans) && plans.length).toBe(2);
    expect(computeQuote('crew', 'official.social-post-pack', { text: 'x' }).max_reserved_credits).toBe(
      computeSocialPostQuote({ text: 'x' }).max_reserved_credits,
    );
    // Platform map: ceiling must stay well under remaining batch budget (~USD 3.3).
    const usd = quote.max_reserved_credits * (12 / 1_000_000);
    expect(usd).toBeLessThan(0.5);
  });

  it('returns photo-restyle quote with mid I2I + convert size pack', async () => {
    const { computePhotoRestyleQuote } = await import('./service');
    const quote = computePhotoRestyleQuote({ text: 'flat illustration restyle' });
    expect(quote.max_reserved_credits).toBe(3339);
    expect(quote.line_items).toHaveLength(2);
    expect(quote.execution_snapshot?.crew_steps).toHaveLength(2);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[0]?.writes).toContain('restyle.png');
    expect(plans?.[1]?.writes).toHaveLength(3);
    expect(computeQuote('crew', 'official.photo-restyle-size-pack', {}).max_reserved_credits).toBe(
      3339,
    );
  });

  it('returns illustrated-pdf quote with writer + 2 images + assemble (PDF, not DOCX)', () => {
    const brief =
      'Create a 2-page illustrated promo PDF for a fictional community cafe weekend market. English only. Include one cover illustration direction and one interior scene. No real trademarks.';
    const quote = computeIllustratedPdfQuote({ text: brief });
    expect(quote.max_reserved_credits).toBe(8510);
    expect(quote.line_items).toHaveLength(3);
    expect(quote.execution_snapshot?.crew_steps).toHaveLength(3);
    expect(quote.line_items.some((i) => /PDF/i.test(i.label))).toBe(true);
    expect(quote.line_items.every((i) => !/DOCX/i.test(i.label))).toBe(true);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[2]?.writes).toContain('output.pdf');
    expect(computeQuote('crew', 'official.structured-illustrated-pdf', { text: brief }).max_reserved_credits).toBe(
      8510,
    );
    const usd = quote.max_reserved_credits * (12 / 1_000_000);
    expect(usd).toBeLessThan(0.2);
  });

  it('returns wallpaper-outpaint quote with T2I + FLUX outpaint + size pack', () => {
    const quote = computeWallpaperOutpaintQuote({ text: 'aurora phone wallpaper' });
    expect(quote.max_reserved_credits).toBe(37_337);
    expect(quote.line_items).toHaveLength(3);
    expect(quote.execution_snapshot?.crew_steps).toHaveLength(3);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[1]?.writes).toContain('outpaint.png');
    expect(plans?.[2]?.writes).toHaveLength(2);
    expect(computeQuote('crew', 'official.mobile-wallpaper-outpaint', {}).max_reserved_credits).toBe(
      37_337,
    );
    const usd = quote.max_reserved_credits * (12 / 1_000_000);
    expect(usd).toBeLessThan(0.5);
  });

  it('returns qa-brief quote with writer + QI + DOCX assemble', () => {
    const brief =
      'Draft product brief for a fictional Cedar Steam cafe autumn launch. Audience: neighborhood regulars. Goals: weekend foot traffic. Constraints: no paid ads. Open questions: outdoor seating capacity.';
    const quote = computeQaBriefQuote({ text: brief });
    expect(quote.max_reserved_credits).toBe(810);
    expect(quote.line_items).toHaveLength(3);
    expect(quote.line_items.some((i) => /質檢|Checklist/i.test(i.label))).toBe(true);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[1]?.writes).toContain('qa-checklist.md');
    expect(plans?.[2]?.writes).toContain('brief.docx');
    expect(computeQuote('crew', 'official.qa-polished-brief-pack', { text: brief }).max_reserved_credits).toBe(
      810,
    );
  });

  it('returns brand-visual quote with writer + key visual + size pack', () => {
    const brief =
      'Fictional brand: Harbor Loom — woven goods. Mood: coastal calm. Draft concept only.';
    const quote = computeBrandVisualQuote({ text: brief });
    expect(quote.max_reserved_credits).toBe(4506);
    expect(quote.line_items).toHaveLength(3);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[0]?.writes).toContain('brand-direction.md');
    expect(plans?.[1]?.writes).toContain('key-visual.png');
    expect(plans?.[2]?.writes).toContain('size-1920x1080.png');
    expect(computeQuote('crew', 'official.brand-visual-draft', { text: brief }).max_reserved_credits).toBe(
      4506,
    );
  });

  it('returns knowledge-brief quote without web_search rate card', () => {
    const brief =
      'Topic: small-batch linen care for coastal climates. User notes: wash cold; air dry preferred; avoid bleach.';
    const quote = computeKnowledgeBriefQuote({ text: brief });
    expect(quote.max_reserved_credits).toBe(1000);
    expect(quote.line_items).toHaveLength(2);
    const plans = (quote.execution_snapshot as { step_plans?: Array<{ writes: string[] }> })
      ?.step_plans;
    expect(plans?.[0]?.writes).toContain('source-assumption-ledger.md');
    expect(plans?.[1]?.writes).toContain('brief.md');
    expect(JSON.stringify(quote)).not.toMatch(/web_search\.per_query/i);
    expect(computeQuote('crew', 'official.research-brief', { text: brief }).max_reserved_credits).toBe(
      1000,
    );
  });
});
