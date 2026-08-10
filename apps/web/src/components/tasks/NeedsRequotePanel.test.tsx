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

const capacityFailure = {
  error_code: 'CAPACITY_WAITING',
  error_message: 'System is busy, please wait',
  failure_envelope: {
    error_code: 'CAPACITY_WAITING',
    failure_kind: 'CAPACITY',
    needs_requote: false,
    retryable: true,
    failed_step_order: 1,
    completed_artifact_ids: ['cp1'],
    recovery_choices: ['wait'] as const,
    message: 'System is busy, please wait',
  },
  checkpoints: [
    {
      step_order: 1,
      worker_ref: 'writer.mid.deepseek-v4-flash',
      artifact_id: 'cp1',
      mime: 'text/markdown',
    },
  ],
};

describe('NeedsRequotePanel', () => {
  it.each([
    ['zh-TW' as const, '此角色在您的區域暫不可用', '同等角色', '已完成的 1 個階段成果仍會保留', '重新報價'],
    ['zh-CN' as const, '此角色在您的区域暂不可用', '同等角色', '已完成的 1 个阶段成果仍会保留', '重新报价'],
    ['en' as const, 'This role is not available in your region', 'equivalent role', '1 completed checkpoint is still preserved', 'Get a new Quote'],
  ])('renders typed recovery in %s', (locale, title, reason, checkpoint, requote) => {
    const view = buildNeedsRequoteView({ ...typedFailure, locale });
    expect(view).not.toBeNull();
    expect(view!.kind).toBe('geo');
    const html = renderToStaticMarkup(
      createElement(NeedsRequotePanel, {
        view: view!,
        onRequote: () => undefined,
        onEdit: () => undefined,
        onBack: () => undefined,
      }),
    );

    expect(html).toContain(title);
    expect(html).toContain(reason);
    expect(html).toContain(checkpoint);
    expect(html).toContain(requote);
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('min-h-11');
    expect(html).not.toMatch(/internal-model|provider|worker_ref|contract_hash/i);
  });

  it.each([
    ['en' as const, 'role is not available', 'equivalent role'],
    ['zh-TW' as const, '角色在您的區域暫不可用', '同等角色'],
    ['zh-CN' as const, '角色在您的区域暂不可用', '同等角色'],
  ])('shows geo copy for geo error_code in %s', (locale, titleHint, reasonHint) => {
    const view = buildNeedsRequoteView({ ...typedFailure, locale });
    expect(view).not.toBeNull();
    expect(view!.kind).toBe('geo');
    expect(view!.title.toLowerCase()).toContain(titleHint.toLowerCase());
    expect(view!.reason.toLowerCase()).toContain(reasonHint.toLowerCase());
  });

  it.each([
    ['en' as const, 'System is busy', 'queue'],
    ['zh-TW' as const, '系統繁忙', '排隊'],
    ['zh-CN' as const, '系统繁忙', '排队'],
  ])('shows capacity copy for capacity error_code in %s', (locale, titleHint, reasonHint) => {
    const view = buildNeedsRequoteView({ ...capacityFailure, locale });
    expect(view).not.toBeNull();
    expect(view!.kind).toBe('capacity');
    expect(view!.title.toLowerCase()).toContain(titleHint.toLowerCase());
    expect(view!.reason.toLowerCase()).toContain(reasonHint.toLowerCase());
    // Capacity should NOT show "Quote" wording
    expect(view!.reason.toLowerCase()).not.toContain('quote');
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
