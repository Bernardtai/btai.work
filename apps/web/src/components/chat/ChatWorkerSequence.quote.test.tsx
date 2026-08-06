import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChatWorkerSequence } from '../showcase/ChatWorkerSequence';

const workers = [
  {
    id: 'w1',
    name: '中級設計師',
    role: '中級設計師',
    description: '風格轉換',
    status: 'waiting' as const,
  },
];

describe('ChatWorkerSequence quote top', () => {
  it('shows estimated Credits at top with tabular nums; 0 Credits allowed', () => {
    const html = renderToStaticMarkup(
      createElement(ChatWorkerSequence, {
        workers,
        mode: 'plan',
        quoteStatus: 'ready',
        quoteEstimateLabel: '預估 0 Credits',
        quoteMaxLabel: '最高預留 0',
        showActions: true,
        startLabel: '開始製作',
      }),
    );
    expect(html).toContain('data-testid="crew-quote-top"');
    expect(html).toContain('data-testid="crew-quote-estimated"');
    expect(html).toContain('預估 0 Credits');
    expect(html).toContain('tabular-nums');
    expect(html).toContain('開始製作');
  });

  it('shows skeleton while quote loading', () => {
    const html = renderToStaticMarkup(
      createElement(ChatWorkerSequence, {
        workers,
        mode: 'plan',
        quoteStatus: 'loading',
      }),
    );
    expect(html).toContain('data-testid="crew-quote-skeleton"');
  });

  it('shows retry on quote error without hiding Start', () => {
    const html = renderToStaticMarkup(
      createElement(ChatWorkerSequence, {
        workers,
        mode: 'plan',
        quoteStatus: 'error',
        quoteError: '無法載入 Credits 預估',
        onRetryQuote: () => undefined,
        retryQuoteLabel: '重試預估',
        showActions: true,
        startLabel: '開始製作',
      }),
    );
    expect(html).toContain('data-testid="crew-quote-retry"');
    expect(html).toContain('重試預估');
    expect(html).toContain('data-testid="crew-run-start"');
  });
});
