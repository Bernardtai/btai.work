import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { defaultSkillRunner } from './index';
import {
  getRuntimeCapability,
  isConfigSupported,
} from './runtime-capabilities';

describe('catalog-vs-runtime conformance', () => {
  const catalog = loadSeedCatalog();

  it('document_assembler embed_images is false', () => {
    const worker = catalog.workers.find((w) => w.id === 'document_assembler.utility.local');
    expect(worker?.config_defaults?.embed_images).toBe(false);
    const route = catalog.model_routes['tool.document_assembler'];
    expect(route?.config_schema?.embed_images?.default).toBe(false);
  });

  it('graphic designer and animator have truthful io_contract', () => {
    const designer = catalog.workers.find(
      (w) => w.id === 'graphic_designer.junior.seedream-5.0-lite',
    );
    const animator = catalog.workers.find((w) => w.id === 'animator.mid.seedance-2.0-fast');
    expect(designer?.io_contract?.input_mimes).toEqual(
      expect.arrayContaining(['text/plain', 'text/markdown']),
    );
    expect(designer?.io_contract?.output_mimes).toEqual(['image/png']);
    expect(animator?.io_contract?.input_mimes).toEqual(
      expect.arrayContaining(['image/jpeg', 'image/png', 'image/webp']),
    );
    expect(animator?.io_contract?.output_mimes).toEqual(['video/mp4']);
  });

  it('planner.assistant.deepseek has OpenRouter + Runware bindings', () => {
    const planner = catalog.workers.find(
      (w) => w.id === 'planner.assistant.deepseek-v4-flash',
    );
    const providers = (planner?.bindings ?? []).map((b) => b.provider);
    expect(providers).toContain('openrouter');
    expect(providers).toContain('runware');
    expect(
      planner?.bindings?.find((b) => b.provider === 'runware')?.provider_model_id,
    ).toBe('deepseek:v4@flash');
  });

  it('gemini planner is disabled / deprecated', () => {
    const gemini = catalog.workers.find(
      (w) => w.id === 'planner.assistant.gemini-3.5-flash-lite',
    );
    expect(gemini?.status).toBe('disabled');
  });

  it('runtime_ready local tools that are ready produce ok artifact MIME', async () => {
    const ready = getRuntimeCapability('skill.document.assemble');
    expect(ready?.runtime_ready).toBe(true);
    expect(isConfigSupported('skill.document.assemble', { embed_images: true })).toBe(
      true,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'pdf' })).toBe(
      true,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'docx' })).toBe(
      true,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'xlsx' })).toBe(
      true,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'pptx' })).toBe(
      true,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'keynote' })).toBe(
      false,
    );

    const outcome = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: { markdown: '# Hello\n\nWorld' },
      config: { output_format: 'pdf' },
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.runtime_status).toBe('ready');
      expect(outcome.artifact?.mime).toBe('application/pdf');
      expect(outcome.artifact?.meta?.illustrated).toBe(false);
    }
  });

  it('registration alone does not imply readiness for stub/needs_* handlers', async () => {
    expect(defaultSkillRunner.has('skill.audio.convert')).toBe(true);
    expect(getRuntimeCapability('skill.audio.convert')?.runtime_ready).toBe(false);

    const audio = await defaultSkillRunner.run({
      skill_id: 'skill.audio.convert',
      input: {},
      config: {},
    });
    // Handler should not claim ready success for empty input / container need.
    if (audio.ok) {
      expect(audio.runtime_status).not.toBe('ready');
    } else {
      expect(['needs_container', 'invalid_input', 'unsupported_config']).toContain(
        audio.code,
      );
    }

    const pptxAttempt = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: { markdown: '# x' },
      config: { output_format: 'pptx' },
    });
    expect(pptxAttempt.ok).toBe(true);
    if (pptxAttempt.ok) {
      expect(pptxAttempt.artifact?.mime).toContain('presentationml');
    }

    const keynoteAttempt = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: { markdown: '# x' },
      config: { output_format: 'keynote' },
    });
    expect(keynoteAttempt.ok).toBe(false);
    if (!keynoteAttempt.ok) expect(keynoteAttempt.code).toBe('unsupported_config');
  });

  it('runtime_ready generative workers require bindings + io_contract', () => {
    for (const id of [
      'graphic_designer.junior.seedream-5.0-lite',
      'animator.mid.seedance-2.0-fast',
      'image_editor.mid.riverflow-2.0-fast',
    ]) {
      const w = catalog.workers.find((row) => row.id === id);
      expect(w?.runtime_ready).toBe(true);
      expect(w?.bindings?.length).toBeGreaterThan(0);
      expect(w?.io_contract?.input_mimes?.length).toBeGreaterThan(0);
      expect(w?.io_contract?.output_mimes?.length).toBeGreaterThan(0);
    }
  });
});
