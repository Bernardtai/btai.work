import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { validateCatalogDocument } from '../catalog/validate';
import { CATALOG_VERSION } from '../catalog/constants';
import { defaultSkillRunner } from './index';

describe('P1–P2 local_tool catalog + SkillRunner alignment', () => {
  const catalog = loadSeedCatalog();

  it('bumps catalog_version to match constants', () => {
    expect(catalog.catalog_version).toBe(CATALOG_VERSION);
    expect(catalog.catalog_version).toBe('2026-08-16-doc-image-assistant-sheet-v1');
  });

  it('passes validateCatalogDocument', () => {
    const issues = validateCatalogDocument(catalog);
    expect(issues).toEqual([]);
  });

  it('registers four new local_tool workers with skill_id routes', () => {
    const expected = [
      {
        id: 'audio_converter.utility.local',
        route: 'tool.audio_converter',
        skill: 'skill.audio.convert',
        credits: 3,
      },
      {
        id: 'text_normalizer.utility.local',
        route: 'tool.text_normalize',
        skill: 'skill.text.normalize',
        credits: 1,
      },
      {
        id: 'transcript_cleaner.utility.local',
        route: 'tool.transcript_cleanup',
        skill: 'skill.transcript.cleanup',
        credits: 2,
      },
      {
        id: 'media_transcriber.utility.local',
        route: 'tool.transcribe_media',
        skill: 'skill.media.transcribe',
        credits: 2,
      },
    ];

    for (const row of expected) {
      const worker = catalog.workers.find((w) => w.id === row.id);
      expect(worker, row.id).toBeTruthy();
      expect(worker?.worker_kind).toBe('local_tool');
      expect(worker?.logical_model_id).toBeNull();
      expect(worker?.model_route).toBe(row.route);
      expect(worker?.bindings).toEqual([]);

      const route = catalog.model_routes[row.route];
      expect(route, row.route).toBeTruthy();
      expect(route?.kind).toBe('local_tool');
      expect(route?.logical_model_id).toBeNull();
      expect(route?.skill_id).toBe(row.skill);
      expect(route?.config_schema && Object.keys(route.config_schema).length).toBeGreaterThan(0);
      expect(defaultSkillRunner.has(row.skill)).toBe(true);

      const rateId = route?.rate_card_ids?.[0];
      expect(rateId).toBeTruthy();
      const card = catalog.rate_cards?.[rateId!];
      expect(card?.credits_per_unit_block).toBe(row.credits);
    }
  });

  it('keeps existing three tool routes registered in SkillRunner', () => {
    for (const skill of [
      'skill.document.assemble',
      'skill.image.convert',
      'skill.video.process',
    ]) {
      expect(defaultSkillRunner.has(skill)).toBe(true);
    }
  });

  it('gives glm document writer/researcher a short-report token floor, not a stub clamp', () => {
    const writer = catalog.workers.find((w) => w.id === 'writer.mid.glm-4.7-flash');
    const researcher = catalog.workers.find((w) => w.id === 'researcher.junior.glm-4.7-flash');
    const qi = catalog.workers.find((w) => w.id === 'quality_inspector.junior.glm-4.7-flash');
    const writerOpts = writer?.abilities?.options as { max_output_tokens?: number } | undefined;
    const researcherOpts = researcher?.abilities?.options as { max_output_tokens?: number } | undefined;
    const qiOpts = qi?.abilities?.options as { max_output_tokens?: number } | undefined;
    expect(writer?.abilities?.thinking).toBe(false);
    expect(researcher?.abilities?.thinking).toBe(false);
    expect(writerOpts?.max_output_tokens).toBe(2560);
    expect(researcherOpts?.max_output_tokens).toBe(2560);
    expect(qiOpts?.max_output_tokens).toBe(1024);
    expect(writerOpts?.max_output_tokens).toBeLessThan(8192);
  });
});
