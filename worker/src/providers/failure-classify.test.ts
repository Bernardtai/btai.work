import { describe, expect, it } from 'vitest';
import {
  inferConsumerErrorModality,
  sanitizeProviderErrorForConsumer,
} from './failure-classify';

describe('inferConsumerErrorModality', () => {
  it('prefers explicit modality', () => {
    expect(
      inferConsumerErrorModality({
        modality: 'text',
        workerId: 'graphic_designer.junior.seedream-5.0-lite',
      }),
    ).toBe('text');
  });

  it('infers text from researcher / writer worker ids', () => {
    expect(
      inferConsumerErrorModality({ workerId: 'researcher.junior.deepseek-v4-flash' }),
    ).toBe('text');
    expect(
      inferConsumerErrorModality({ workerId: 'writer.mid.gemini-3.5-flash-lite' }),
    ).toBe('text');
  });

  it('infers image from graphic_designer / capability', () => {
    expect(
      inferConsumerErrorModality({
        workerId: 'graphic_designer.junior.seedream-5.0-lite',
      }),
    ).toBe('image');
    expect(inferConsumerErrorModality({ capability: 'image_generate' })).toBe('image');
  });
});

describe('sanitizeProviderErrorForConsumer · modality-aware copy', () => {
  const laneBTimeout =
    'openrouter:deepseek/deepseek-v4-flash-0731: PROVIDER_TIMEOUT: openrouter call exceeded 35s. | runware:deepseek:v4@flash: RUNWARE_API_KEY_MISSING';

  it('text worker timeout/api_key is NOT remapped to 影像供應商 copy', () => {
    const msg = sanitizeProviderErrorForConsumer(laneBTimeout, {
      workerId: 'researcher.junior.deepseek-v4-flash',
      modality: 'text',
    });
    expect(msg).not.toMatch(/影像/);
    expect(msg).toMatch(/文字/);
    expect(msg).not.toMatch(/openrouter|runware|deepseek|api.?key/i);
  });

  it('infers text from worker id alone when modality omitted', () => {
    const msg = sanitizeProviderErrorForConsumer(laneBTimeout, {
      workerId: 'researcher.junior.deepseek-v4-flash',
    });
    expect(msg).not.toMatch(/影像/);
    expect(msg).toMatch(/文字/);
  });

  it('image worker keeps 影像 wording for timeout / api_key', () => {
    const timeout = sanitizeProviderErrorForConsumer(
      'runware seedream timed out after 35s',
      { workerId: 'graphic_designer.junior.seedream-5.0-lite' },
    );
    expect(timeout).toMatch(/影像步驟逾時/);

    const missing = sanitizeProviderErrorForConsumer('RUNWARE_API_KEY_MISSING', {
      capability: 'image_generate',
    });
    expect(missing).toMatch(/影像供應商/);
  });

  it('unknown modality uses generic (not image) copy for timeout/api_key', () => {
    const timeout = sanitizeProviderErrorForConsumer('PROVIDER_TIMEOUT: call timed out');
    expect(timeout).not.toMatch(/影像/);
    expect(timeout).toMatch(/步驟逾時/);

    const missing = sanitizeProviderErrorForConsumer('RUNWARE_API_KEY_MISSING');
    expect(missing).not.toMatch(/影像/);
    expect(missing).toMatch(/供應商暫時無法使用/);
  });

  it('still strips model/provider/catalog ids from generic failures', () => {
    const msg = sanitizeProviderErrorForConsumer(
      'Runware deepseek:v4@flash failed via openrouter for graphic_designer.junior.seedream-5.0-lite',
    );
    expect(msg).not.toMatch(/runware|openrouter|deepseek|seedream|graphic_designer/i);
  });
});
