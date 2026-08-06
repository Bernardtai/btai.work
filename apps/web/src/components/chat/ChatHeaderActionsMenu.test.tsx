import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChatHeaderActionsMenu } from './ChatHeaderActionsMenu';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

describe('ChatHeaderActionsMenu', () => {
  it('orders Favorite, Edit Crew, Delete and disables without crew', () => {
    const html = renderToStaticMarkup(
      createElement(ChatHeaderActionsMenu, {
        open: true,
        onClose: () => {},
        hasCrew: false,
        isFavorite: false,
        onToggleFavorite: () => {},
        onEditCrew: () => {},
        onDelete: () => {},
      }),
    );
    expect(html).toContain('data-testid="chat-header-menu"');
    expect(html.indexOf('Add to Favorite')).toBeLessThan(html.indexOf('Edit Crew'));
    expect(html.indexOf('Edit Crew')).toBeLessThan(html.indexOf('chat-menu-delete'));
    expect(html).toContain('disabled');
    expect(html).toContain('No Crew linked');
  });

  it('shows remove favorite when favorited', () => {
    const html = renderToStaticMarkup(
      createElement(ChatHeaderActionsMenu, {
        open: true,
        onClose: () => {},
        hasCrew: true,
        isFavorite: true,
        onToggleFavorite: () => {},
        onEditCrew: () => {},
        onDelete: () => {},
      }),
    );
    expect(html).toContain('Remove from Favorite');
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled[\s>]/);
  });

  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(
      createElement(ChatHeaderActionsMenu, {
        open: false,
        onClose: () => {},
        hasCrew: true,
        isFavorite: false,
        onToggleFavorite: () => {},
        onEditCrew: () => {},
        onDelete: () => {},
      }),
    );
    expect(html).toBe('');
  });
});
