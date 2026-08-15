/**
 * Regression: ready image asset + still-image goal → transform (I2I), not T2I.
 * Typed asset presence only — no language keyword routing.
 */
import { describe, expect, it } from 'vitest';
import {
  applyTypedSourceImageTransform,
  briefIsT2i,
  emptyBrief,
  mergeBrief,
  missingBriefFields,
} from './session-brief';
import { compileSemanticSkeleton } from './modality-compiler';
import { opaqueWorkerRef } from '../catalog/projection';
import { loadSeedCatalog } from '../catalog/seed';
import type { PlannerWorkerContext } from './types';

async function imageAllowlist(): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const ids = [
    'graphic_designer.junior.seedream-5.0-lite',
    'image_editor.mid.riverflow-2.0-fast',
  ];
  const out: PlannerWorkerContext[] = [];
  for (const id of ids) {
    const w = catalog.workers.find((x) => x.id === id);
    if (!w) continue;
    out.push({
      worker_ref: await opaqueWorkerRef(id),
      role_title: w.role_title ?? id,
      tier: w.tier,
      specialties: w.specialties ?? [],
      search_tags: w.search_tags,
      input_modalities: w.input_modalities,
      output_modalities: w.output_modalities,
      abilities: (w.abilities ?? {}) as PlannerWorkerContext['abilities'],
      available: true,
      runtime_ready: true,
      circuit_open: false,
      io_contract: w.io_contract,
    });
  }
  return out;
}

describe('applyTypedSourceImageTransform', () => {
  it('sets transform when ready image asset + image goal (not keyword routing)', () => {
    const base = mergeBrief(emptyBrief(), {
      deliverable: 'image',
      goals: {
        research: false,
        text: false,
        image: true,
        video: false,
        document: false,
        transform: false,
      },
      content_topic: 'winter snow scene edit',
      style_media: 'cinematic',
      confirmed: true,
    });
    expect(briefIsT2i(base)).toBe(true);

    const next = applyTypedSourceImageTransform(base, true);
    expect(next.goals.transform).toBe(true);
    expect(next.goals.image).toBe(true);
    expect(briefIsT2i(next)).toBe(false);
  });

  it('does not force transform without a ready image asset', () => {
    const base = mergeBrief(emptyBrief(), {
      deliverable: 'image',
      goals: {
        research: false,
        text: false,
        image: true,
        video: false,
        document: false,
        transform: false,
      },
      content_topic: 'new wallpaper',
      confirmed: true,
    });
    const next = applyTypedSourceImageTransform(base, false);
    expect(next.goals.transform).toBe(false);
    expect(briefIsT2i(next)).toBe(true);
  });

  it('does not override document/video goals', () => {
    const doc = mergeBrief(emptyBrief(), {
      deliverable: 'pdf',
      goals: {
        research: false,
        text: true,
        image: true,
        video: false,
        document: true,
        transform: false,
      },
      confirmed: true,
    });
    expect(applyTypedSourceImageTransform(doc, true).goals.transform).toBe(false);

    const vid = mergeBrief(emptyBrief(), {
      deliverable: 'video',
      goals: {
        research: false,
        text: false,
        image: false,
        video: true,
        document: false,
        transform: false,
      },
      confirmed: true,
    });
    expect(applyTypedSourceImageTransform(vid, true).goals.transform).toBe(false);
  });

  it('compiles I2I skeleton (image_editor) after typed transform', async () => {
    const allowlist = await imageAllowlist();
    const brief = applyTypedSourceImageTransform(
      mergeBrief(emptyBrief(), {
        deliverable: 'image',
        goals: {
          research: false,
          text: false,
          image: true,
          video: false,
          document: false,
          transform: false,
        },
        content_topic: 'cinematic winter snow',
        style_media: 'film still',
        scale: '1 image',
        confirmed: true,
      }),
      true,
    );
    const compiled = compileSemanticSkeleton(brief, allowlist);
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    const editor = allowlist.find((w) =>
      (w.search_tags ?? []).some((t) => t === 'planning:use-for-image-edits' || t === 'image-edit'),
    );
    expect(editor).toBeTruthy();
    expect(compiled.plan.steps[0]?.worker_ref).toBe(editor!.worker_ref);
    expect(compiled.plan.steps[0]?.expected_input).toBe('image');
    expect(compiled.plan.steps[0]?.reads).toEqual(['user_input']);
    expect(compiled.plan.steps[0]?.writes?.[0]).toBeTruthy();
  });

  it('I2I (transform) does not require document-style scale', () => {
    const brief = applyTypedSourceImageTransform(
      mergeBrief(emptyBrief(), {
        deliverable: 'image',
        goals: {
          research: false,
          text: false,
          image: true,
          video: false,
          document: false,
          transform: false,
        },
        content_topic: 'cinematic winter',
        style_media: 'film still',
        confirmed: false,
      }),
      true,
    );
    expect(brief.goals.transform).toBe(true);
    expect(missingBriefFields(brief, { ready_image: true, ready_video: false, ready_document: false })).toContain(
      'scale',
    );
  });
});
