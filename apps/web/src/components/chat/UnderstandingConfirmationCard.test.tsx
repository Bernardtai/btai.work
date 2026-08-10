/**
 * Production Chat build-crew CTA — not rendered in ChatScreen (diagnostic component only).
 * ChatScreen uses server build_crew_cta + POST build-crew; see ChatScreen.buildCrew.test.tsx.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ConsumerTaskContract } from '../../lib/api';
import { UnderstandingConfirmationCard } from './UnderstandingConfirmationCard';

const contract: ConsumerTaskContract = {
  version: 1,
  locale: 'en',
  confirmation_status: 'unconfirmed',
  objective: {
    value: 'Create an editable launch proposal',
    confirmation: 'user_confirmed',
  },
  inputs: [
    {
      mime: 'application/pdf',
      role: 'reference_document',
      understanding_status: 'partial',
      limitations: ['Scanned pages may be incomplete'],
      coverage: 'Launch notes',
    },
  ],
  deliverables: [
    {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      purpose: 'editable_business_proposal',
      required: true,
    },
  ],
  must_include: [{ value: 'Timeline', confirmation: 'user_confirmed' }],
  must_avoid: [{ value: 'Unverified claims', confirmation: 'system_inferred' }],
  acceptance: [{ value: 'Editable headings', confirmation: 'system_inferred' }],
  preferences: {
    quality_tier: 'balanced',
    optimize_for: 'balanced',
    latency_preference: 'normal',
  },
  assumptions: ['Balanced quality'],
  unconfirmed_facts: ['Unverified claims'],
};

describe('UnderstandingConfirmationCard (diagnostic — not production Chat render)', () => {
  it.each([
    ['zh-TW' as const, '理解確認', '尚未確認', '確認理解', '修改需求'],
    ['zh-CN' as const, '理解确认', '尚未确认', '确认理解', '修改需求'],
    ['en' as const, 'Confirm understanding', 'Not confirmed', 'Confirm understanding', 'Modify request'],
  ])('renders complete semantics in %s', (locale, title, status, confirm, modify) => {
    const html = renderToStaticMarkup(
      createElement(UnderstandingConfirmationCard, {
        contract,
        locale,
        canConfirm: true,
        onConfirm: () => undefined,
        onModify: () => undefined,
      }),
    );
    expect(html).toContain(title);
    expect(html).toContain(status);
    expect(html).toContain(confirm);
    expect(html).toContain(modify);
    expect(html).toContain('Create an editable launch proposal');
    expect(html).toContain('Scanned pages may be incomplete');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('min-h-11');
    expect(html).not.toMatch(/authority|contract_hash|provider|model|internal-parser/i);
  });

  it('never claims confirmed without validated status', () => {
    const unconfirmed = renderToStaticMarkup(
      createElement(UnderstandingConfirmationCard, {
        contract,
        locale: 'en',
        canConfirm: false,
        onConfirm: () => undefined,
        onModify: () => undefined,
      }),
    );
    expect(unconfirmed).toContain('Not confirmed');
    expect(unconfirmed).not.toContain('Confirmed by you');
    expect(unconfirmed).not.toContain('>Confirm understanding</button>');

    const confirmed = renderToStaticMarkup(
      createElement(UnderstandingConfirmationCard, {
        contract: { ...contract, confirmation_status: 'confirmed' },
        locale: 'en',
        canConfirm: false,
        onConfirm: () => undefined,
        onModify: () => undefined,
      }),
    );
    expect(confirmed).toContain('Confirmed by you');
  });

  it('localizes preference labels without leaking internal enum keys', () => {
    const html = renderToStaticMarkup(
      createElement(UnderstandingConfirmationCard, {
        contract,
        locale: 'zh-TW',
        canConfirm: true,
        onConfirm: () => undefined,
        onModify: () => undefined,
      }),
    );
    expect(html).toContain('平衡');
    expect(html).toContain('一般速度');
    expect(html).not.toContain('latency_preference');
    expect(html).not.toContain('quality_tier');
  });

  it('uses headings, lists, and native buttons for accessible structure', () => {
    const html = renderToStaticMarkup(
      createElement(UnderstandingConfirmationCard, {
        contract,
        locale: 'en',
        canConfirm: true,
        onConfirm: () => undefined,
        onModify: () => undefined,
      }),
    );
    expect(html).toContain('<h3');
    expect(html).toContain('<dl');
    expect(html).toContain('<ul');
    expect(html).toContain('<button');
  });
});
