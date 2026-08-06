import { describe, expect, it } from 'vitest';
import { projectPublishedCatalog } from './projection';

describe('projectPublishedCatalog', () => {
  it('creates opaque worker references and strips execution internals', async () => {
    const projection = await projectPublishedCatalog({
      catalog_version: 'published-v1',
      workers: [
        {
          id: 'animator.mid.seedance-2.0-fast',
          display_name: '動畫師',
          tier: 'mid',
          executable: true,
          enabled: true,
          status: 'active',
          logical_model_id: 'seedance-2.0-fast',
          bindings: [{ provider: 'runware', provider_model_id: 'bytedance:seedance@2.0-fast' }],
          abilities: { image_to_video: true },
          config_schema: { secret: true },
          base_prompt: 'internal prompt',
          rate_card_ids: ['video_5s'],
          legacy_ids: ['animator.standard'],
        },
      ],
      crews: [
        {
          id: 'official.snow-scene-short',
          title: '雪景短片',
          title_en: 'Snow Scene Short',
          executable: true,
          estimated_credits_standard: 210_000,
          steps: [{ step_order: 1, worker_id: 'animator.mid.seedance-2.0-fast' }],
        },
      ],
      model_routes: {},
    });

    const serialized = JSON.stringify(projection);
    expect(projection.workers[0]?.public_worker_id).toMatch(/^wkr_[a-f0-9]{24}$/);
    expect(projection.workers[0]?.worker_ref).toBe(projection.workers[0]?.public_worker_id);
    expect(projection.crews[0]?.title_en).toBe('Snow Scene Short');
    expect(projection.crews[0]?.estimated_credits_min).toBe(210_000);
    expect(serialized).not.toMatch(
      /seedance|runware|logical_model_id|bindings|abilities|config_schema|base_prompt|rate_card_ids|legacy_ids|estimated_credits_standard/i,
    );
    expect(projection.crews[0]?.steps[0]?.worker_ref).toBe(
      projection.workers[0]?.worker_ref,
    );
  });
});
