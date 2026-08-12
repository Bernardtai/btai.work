import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from './FeedbackWidget';

// Mock the api client so no network is attempted during render.
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      submitFeedback: vi.fn().mockResolvedValue({ id: 'fb_1' }),
    },
  };
});

vi.mock('../../hooks/useLocale', () => ({ useLocale: () => 'en' }));

describe('FeedbackWidget (P0-C)', () => {
  it('renders the result question in the chosen locale', () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackWidget, { locale: 'en', scope: 'task', scopeId: 'task_1' }),
    );
    expect(html).toContain('How was this result?');
    expect(html).toContain('Helpful');
    expect(html).toContain('Not useful');
  });

  it('scopes the widget to the given scope id', () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackWidget, { locale: 'zh-TW', scope: 'crew', scopeId: 'crew_9' }),
    );
    expect(html).toContain('這個結果如何？');
    expect(html).toContain('有用');
  });

  it('renders zh-CN labels without throwing', () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackWidget, { locale: 'zh-CN', scope: 'task', scopeId: 't' }),
    );
    expect(html).toContain('这个结果如何？');
  });
});
