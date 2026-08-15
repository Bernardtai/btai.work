import { describe, expect, it } from 'vitest';
import { chatWorkspaceClass, splitViewContainerClass } from './ChatSplitView';

describe('chatWorkspaceClass', () => {
  it('returns desktop workspace class on desktop', () => {
    expect(chatWorkspaceClass({ isDesktop: true })).toContain('chat-workspace--desktop');
  });

  it('returns mobile workspace class on mobile', () => {
    expect(chatWorkspaceClass({ isDesktop: false })).toContain('chat-workspace--mobile');
  });
});

describe('ChatSplitView', () => {
  it('returns desktop split container class when run is running', () => {
    const cls = splitViewContainerClass({
      runStatus: 'running',
      isDesktop: true,
    });
    expect(cls).toContain('lg:grid');
    expect(cls).toContain('lg:grid-cols-2');
  });

  it('returns desktop split container class when run succeeded', () => {
    const cls = splitViewContainerClass({
      runStatus: 'succeeded',
      isDesktop: true,
    });
    expect(cls).toContain('lg:grid');
    expect(cls).toContain('lg:grid-cols-2');
  });

  it('returns desktop split container class when run failed', () => {
    const cls = splitViewContainerClass({
      runStatus: 'failed',
      isDesktop: true,
    });
    expect(cls).toContain('lg:grid');
    expect(cls).toContain('lg:grid-cols-2');
  });

  it('returns desktop split container when run is idle (workspace always reserved)', () => {
    const cls = splitViewContainerClass({
      runStatus: 'idle',
      isDesktop: true,
    });
    expect(cls).toContain('lg:grid-cols-2');
  });

  it('does NOT return split container on mobile even when run is active', () => {
    const cls = splitViewContainerClass({
      runStatus: 'running',
      isDesktop: false,
    });
    expect(cls).not.toContain('lg:grid-cols-2');
  });

  it('returns empty string for idle on mobile', () => {
    const cls = splitViewContainerClass({
      runStatus: 'idle',
      isDesktop: false,
    });
    expect(cls).toBe('');
  });
});
