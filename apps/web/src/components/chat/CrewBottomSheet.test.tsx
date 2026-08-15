import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CrewBottomSheet } from './CrewBottomSheet';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

function renderSheet(
  props: {
    open: boolean;
    title: string;
    primaryAction?: {
      label: string;
      onClick: () => void;
      disabled?: boolean;
      loading?: boolean;
    } | null;
  },
  children: ReactNode,
) {
  return renderToStaticMarkup(
    createElement(
      CrewBottomSheet,
      {
        open: props.open,
        onOpenChange: () => {},
        title: props.title,
        primaryAction: props.primaryAction,
        children,
      },
    ),
  );
}

describe('CrewBottomSheet', () => {
  it('returns null when closed without keepMounted', () => {
    const html = renderSheet({ open: false, title: 'Crew' }, createElement('div', null, 'body'));
    expect(html).toBe('');
  });

  it('renders close and optional primary action when open', () => {
    const html = renderSheet(
      {
        open: true,
        title: 'Crew ready',
        primaryAction: {
          label: 'Start making',
          onClick: () => {},
        },
      },
      createElement('div', { 'data-testid': 'sheet-body' }, 'plan'),
    );
    expect(html).toContain('data-testid="crew-bottom-sheet"');
    expect(html).toContain('data-testid="crew-bottom-sheet-close"');
    expect(html).toContain('data-testid="crew-bottom-sheet-primary"');
    expect(html).toContain('Start making');
    expect(html).toContain('Close');
  });
});
