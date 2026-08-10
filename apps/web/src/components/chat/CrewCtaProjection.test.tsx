import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CrewCtaProjection } from './CrewCtaProjection';
import type { ConsumerTaskContract } from '../../lib/api';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

function makeContract(overrides?: Partial<ConsumerTaskContract>): ConsumerTaskContract {
  return {
    version: 1,
    locale: 'en',
    confirmation_status: 'confirmed',
    objective: { value: 'Create a 10-second product promo video for a new coffee brand', confirmation: 'user_confirmed' },
    inputs: [{ mime: 'image/png', role: 'reference', understanding_status: 'ready', limitations: [''], coverage: null }],
    deliverables: [
      { mime: 'mp4', purpose: 'Promo video for social media', required: true },
      { mime: 'png', purpose: 'Thumbnail image', required: false },
    ],
    must_include: [{ value: 'Brand logo', confirmation: 'user_confirmed' }],
    must_avoid: [{ value: 'Competitor mentions', confirmation: 'user_confirmed' }],
    acceptance: [{ value: '10s, 1080p', confirmation: 'user_confirmed' }],
    preferences: { quality_tier: 'standard', optimize_for: 'speed' },
    assumptions: ['User owns reference photo rights', 'Platform BGM will be used'],
    unconfirmed_facts: [],
    ...overrides,
  };
}

function renderProjection(contract: ConsumerTaskContract | null): string {
  return renderToStaticMarkup(createElement(CrewCtaProjection, { contract }));
}

describe('CrewCtaProjection', () => {
  it('renders objective + deliverable + assumptions when a full contract is passed', () => {
    const html = renderProjection(makeContract());
    expect(html).toContain('Objective');
    expect(html).toContain('Create a 10-second product promo video');
    expect(html).toContain('Deliverable');
    expect(html).toContain('Video');
    expect(html).toContain('Promo video for social media');
    expect(html).toContain('Assumptions');
    expect(html).toContain('User owns reference photo rights');
  });

  it('does NOT render model/provider IDs — even when a fake model id is in unrelated data', () => {
    const html = renderProjection(
      makeContract({
        // Sneak a model id into assumption / objective text
        assumptions: ['Model: claude-sonnet-4-20250514', 'User owns reference photo rights'],
        objective: {
          value: 'Create a video using gpt-4o model',
          confirmation: 'system_inferred',
        },
      }),
    );
    expect(html).not.toContain('claude-sonnet-4');
    expect(html).not.toContain('gpt-4o');
  });

  it('renders nothing when contract is null', () => {
    const html = renderProjection(null);
    expect(html).toBe('');
  });

  it('shows the unconfirmed hint when confirmation_status is unconfirmed', () => {
    const html = renderProjection(
      makeContract({ confirmation_status: 'unconfirmed' }),
    );
    expect(html).toContain('Some details may need your confirmation');
  });

  it('omits the unconfirmed hint when confirmation_status is confirmed', () => {
    const html = renderProjection(
      makeContract({ confirmation_status: 'confirmed' }),
    );
    expect(html).not.toContain('Some details may need your confirmation');
  });

  it('shows avoid items when must_avoid is non-empty', () => {
    const html = renderProjection(
      makeContract({
        must_avoid: [{ value: 'No dark themes', confirmation: 'user_confirmed' }],
      }),
    );
    expect(html).toContain('Avoid');
    expect(html).toContain('No dark themes');
  });

  it('truncates long objectives to ~120 chars', () => {
    const long = 'A'.repeat(200);
    const html = renderProjection(
      makeContract({ objective: { value: long, confirmation: 'user_confirmed' } }),
    );
    // Should contain truncated version plus ellipsis
    expect(html).toContain('A'.repeat(119));
    expect(html).toContain('…');
  });
});
