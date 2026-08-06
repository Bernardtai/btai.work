import { describe, expect, it } from 'vitest';
import { projectPublishedCatalog } from './projection';
import { projectCrewMarketing, sortCrewsForMarkets } from './crew-marketing';
import {
  assertHandoffChain,
  OFFICIAL_CREW_CONTRACTS,
  OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
  OFFICIAL_MARKETS_CREW_IDS,
  OFFICIAL_PROPOSAL_CREW_ID,
  OFFICIAL_SNOW_CREW_ID,
} from './official-crew-contract';
import { loadSeedCatalog } from './seed';

describe('crew marketing projection', () => {
  it('projects localized marketing fields and marks scaffolds', () => {
    const marketing = projectCrewMarketing({
      description_i18n: {
        en: 'Photo to snow short',
        'zh-TW': '照片變雪景短片',
        'zh-CN': '照片变雪景短片',
      },
      category: 'video',
      tags: ['snow', 'i2v'],
      featured_rank: 1,
      poster: { kind: 'video', is_scaffold: true },
      samples: [{ kind: 'image', is_scaffold: true, alt: { en: 'Preview scaffold' } }],
      input_label: { en: 'Photo', 'zh-TW': '照片', 'zh-CN': '照片' },
      output_label: { en: '5s MP4', 'zh-TW': '5 秒 MP4', 'zh-CN': '5 秒 MP4' },
      duration_label: { en: '~2 min', 'zh-TW': '約 2 分鐘', 'zh-CN': '约 2 分钟' },
      trial_eligible: true,
      last_verified_at: '2026-08-01',
      crew_version: 'v1',
    });

    expect(marketing.description_i18n?.en).toBe('Photo to snow short');
    expect(marketing.description_i18n?.['zh-TW']).toBe('照片變雪景短片');
    expect(marketing).not.toHaveProperty('description');
    expect(marketing.featured_rank).toBe(1);
    expect(marketing.poster?.is_scaffold).toBe(true);
    expect(marketing.trial_eligible).toBe(true);
  });

  it('rejects marketing payloads that embed provider/model internals', () => {
    expect(() =>
      projectCrewMarketing({
        description_i18n: { en: 'Uses runware seedance secretly' },
      }),
    ).toThrow(/leaked internal/i);
  });

  it('sorts Markets crews by featured_rank', () => {
    const sorted = sortCrewsForMarkets([
      { id: 'c', featured_rank: 3 },
      { id: 'a', featured_rank: 1 },
      { id: 'b', featured_rank: 2 },
    ]);
    expect(sorted.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('official Markets crew contracts', () => {
  it('defines Markets contracts with valid handoffs (ADR-0011 staged publication)', () => {
    expect(OFFICIAL_MARKETS_CREW_IDS).toHaveLength(12);
    for (const id of OFFICIAL_MARKETS_CREW_IDS) {
      assertHandoffChain(OFFICIAL_CREW_CONTRACTS[id]);
      expect(OFFICIAL_CREW_CONTRACTS[id].face_lock_guaranteed).toBe(false);
    }
    expect(OFFICIAL_MARKETS_CREW_IDS).toContain(OFFICIAL_SNOW_CREW_ID);
  });

  it('keeps proposal studio compatible id while primary output is DOCX', () => {
    const proposal = OFFICIAL_CREW_CONTRACTS[OFFICIAL_PROPOSAL_CREW_ID];
    expect(proposal.compatible_ids).toContain('official.structured-pdf-studio');
    expect(proposal.primary_output).toBe('docx');
    expect(proposal.reference_outputs).toContain('pdf');
    expect(proposal.blockers.some((b) => /PDF reference/i.test(b))).toBe(true);
  });

  it('seed catalog executable crews match Markets allowlist and contracts', async () => {
    const seed = loadSeedCatalog();
    const executable = seed.crews.filter((c) => c.executable === true);
    expect(executable.map((c) => c.id).sort()).toEqual([...OFFICIAL_MARKETS_CREW_IDS].sort());

    for (const id of OFFICIAL_MARKETS_CREW_IDS) {
      const crew = seed.crews.find((c) => c.id === id)!;
      const contract = OFFICIAL_CREW_CONTRACTS[id];
      expect(crew.steps?.length).toBe(contract.steps.length);
      for (const step of contract.steps) {
        const row = crew.steps?.find((s) => s.step_order === step.step_order);
        expect(row?.worker_id).toBe(step.worker_id);
        const worker = seed.workers.find((w) => w.id === step.worker_id);
        expect(worker?.executable).toBe(true);
        expect(worker?.runtime_ready).toBe(true);
      }
      expect(
        [crew.poster, ...(crew.samples ?? [])].some((m) => m && m.is_scaffold === false),
      ).toBe(true);
    }

    const snow = seed.crews.find((c) => c.id === OFFICIAL_SNOW_CREW_ID)!;
    expect(snow.executable).toBe(true);
    expect(snow.samples?.some((s) => s.kind === 'video' && s.is_scaffold === false)).toBe(true);
    expect(snow.featured_rank).toBe(12);

    const videoProcessor = seed.workers.find((w) => w.id === 'video_processor.utility.local');
    expect(videoProcessor?.runtime_ready).toBe(true);

    const projection = await projectPublishedCatalog(seed);
    expect(projection.crews).toHaveLength(OFFICIAL_MARKETS_CREW_IDS.length);
    expect(projection.crews.some((c) => c.id === OFFICIAL_SNOW_CREW_ID)).toBe(true);
    const serialized = JSON.stringify(projection);
    expect(serialized).not.toMatch(
      /base_prompt|provider_model_id|logical_model_id|bytedance:seedance|openrouter/i,
    );

    const proposal = projection.crews.find((c) => c.id === OFFICIAL_PROPOSAL_CREW_ID);
    const idea = projection.crews.find((c) => c.id === OFFICIAL_IDEA_TO_VIDEO_CREW_ID);
    const social = projection.crews.find((c) => c.id === 'official.social-post-pack');
    const qaBrief = projection.crews.find((c) => c.id === 'official.qa-polished-brief-pack');
    const brandVisual = projection.crews.find((c) => c.id === 'official.brand-visual-draft');
    const photoRestyle = projection.crews.find((c) => c.id === 'official.photo-restyle-size-pack');
    const knowledge = projection.crews.find((c) => c.id === 'official.research-brief');
    expect(proposal?.featured_rank).toBe(1);
    expect(proposal?.output_artifact_type).toBe('docx');
    expect(idea?.featured_rank).toBe(2);
    expect(social?.featured_rank).toBe(3);
    expect(qaBrief?.featured_rank).toBe(4);
    expect(brandVisual?.featured_rank).toBe(5);
    expect(photoRestyle?.featured_rank).toBe(6);
    expect(knowledge?.featured_rank).toBe(9);
    expect(knowledge?.poster?.is_scaffold).toBe(false);
    expect(knowledge?.title_en ?? knowledge?.title).toMatch(/Honest Knowledge|誠實知識/);
    const docIntel = projection.crews.find((c) => c.id === 'official.document-intelligence');
    expect(docIntel?.featured_rank).toBe(10);
    expect(docIntel?.poster?.is_scaffold).toBe(false);
    const shortMux = projection.crews.find((c) => c.id === 'official.short-video-mux');
    expect(shortMux?.featured_rank).toBe(11);
    expect(shortMux?.poster?.is_scaffold).toBe(false);
    expect(shortMux?.output_artifact_type).toBe('video_mp4');
    const snowProj = projection.crews.find((c) => c.id === OFFICIAL_SNOW_CREW_ID);
    expect(snowProj?.featured_rank).toBe(12);
    expect(snowProj?.samples?.some((s) => s.kind === 'video' && s.is_scaffold === false)).toBe(true);
    expect(snowProj?.output_artifact_type).toBe('video_mp4');
    expect(photoRestyle?.poster?.is_scaffold).toBe(false);
    expect(brandVisual?.poster?.is_scaffold).toBe(false);
    expect(qaBrief?.poster?.is_scaffold).toBe(false);
    expect(social?.poster?.is_scaffold).toBe(false);
    expect(proposal?.poster?.is_scaffold).toBe(false);
    expect(proposal?.poster?.url).toMatch(/crew-samples\/proposal/);
    expect(idea?.poster?.is_scaffold).toBe(false);
    expect(idea?.samples?.some((s) => s.is_scaffold === false)).toBe(true);
    expect(idea?.input_label?.en).toMatch(/idea/i);
  });
});
