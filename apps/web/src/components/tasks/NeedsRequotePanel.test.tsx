import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NeedsRequotePanel, buildNeedsRequoteView } from './NeedsRequotePanel';

const typedFailure = {
  error_code: 'WORKER_GEO_UNAVAILABLE',
  error_message: 'region blocked by provider internal route',
  failure_envelope: {
    error_code: 'WORKER_GEO_UNAVAILABLE',
    failure_kind: 'NEEDS_REQUOTE',
    needs_requote: true,
    retryable: false,
    failed_step_order: 2,
    failed_worker_ref: 'writer.mid.internal-model',
    completed_artifact_ids: ['artifact_checkpoint'],
    recovery_choices: ['retry_same', 'edit_requirement'] as const,
    message: 'region blocked by provider internal route',
  },
  checkpoints: [
    {
      step_order: 1,
      worker_ref: 'writer.mid.internal-model',
      artifact_id: 'artifact_checkpoint',
      mime: 'text/markdown',
    },
  ],
};

describe('NeedsRequotePanel', () => {
  it.each([
    ['zh-TW' as const, '需要新的 Quote', '已完成的 1 個階段成果仍會保留', '重新 Quote'],
    ['zh-CN' as const, '需要新的 Quote', '已完成的 1 个阶段成果仍会保留', '重新 Quote'],
    ['en' as const, 'A new Quote is required', '1 completed checkpoint is still preserved', 'Get a new Quote'],
  ])('renders typed recovery in %s', (locale, title, checkpoint, requote) => {
    const view = buildNeedsRequoteView({ ...typedFailure, locale });
    const html = renderToStaticMarkup(
      createElement(NeedsRequotePanel, {
        view,
        onRequote: () => undefined,
        onEdit: () => undefined,
        onBack: () => undefined,
      }),
    );

    expect(html).toContain(title);
    expect(html).toContain(checkpoint);
    expect(html).toContain(requote);
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('min-h-11');
    expect(html).not.toMatch(/internal-model|provider|worker_ref|contract_hash/i);
  });

  it('maps both typed codes and ignores unrelated failures', () => {
    expect(buildNeedsRequoteView({ locale: 'en', error_code: 'NEEDS_REQUOTE' })).not.toBeNull();
    expect(
      buildNeedsRequoteView({
        locale: 'en',
        failure_envelope: { needs_requote: true },
      }),
    ).not.toBeNull();
    expect(
      buildNeedsRequoteView({
        locale: 'en',
        failure_envelope: { failure_kind: 'NEEDS_REQUOTE' },
      }),
    ).not.toBeNull();
    expect(
      buildNeedsRequoteView({
        locale: 'en',
        error_code: 'SOMETHING_ELSE',
        failure_envelope: null,
      }),
    ).toBeNull();
    expect(
      buildNeedsRequoteView({
        locale: 'en',
        failure_envelope: { class: 'region_policy' } as { class: string },
      }),
    ).toBeNull();
  });
});
