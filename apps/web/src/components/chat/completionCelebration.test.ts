import { describe, expect, it } from 'vitest';
import { shouldCelebrateTaskCompletion } from './completionCelebration';

describe('task completion celebration', () => {
  it('celebrates a live transition to succeeded exactly once', () => {
    expect(
      shouldCelebrateTaskCompletion({
        previousStatus: 'running',
        nextStatus: 'succeeded',
        source: 'live',
        reducedMotion: false,
        alreadyCelebrated: false,
      }),
    ).toBe(true);
    expect(
      shouldCelebrateTaskCompletion({
        previousStatus: 'running',
        nextStatus: 'succeeded',
        source: 'live',
        reducedMotion: false,
        alreadyCelebrated: true,
      }),
    ).toBe(false);
  });

  it('does not replay when a completed historical task is hydrated', () => {
    expect(
      shouldCelebrateTaskCompletion({
        previousStatus: 'running',
        nextStatus: 'succeeded',
        source: 'hydrate',
        reducedMotion: false,
        alreadyCelebrated: false,
      }),
    ).toBe(false);
  });

  it('respects reduced-motion and ignores non-transition states', () => {
    expect(
      shouldCelebrateTaskCompletion({
        previousStatus: 'running',
        nextStatus: 'succeeded',
        source: 'live',
        reducedMotion: true,
        alreadyCelebrated: false,
      }),
    ).toBe(false);
    expect(
      shouldCelebrateTaskCompletion({
        previousStatus: 'succeeded',
        nextStatus: 'succeeded',
        source: 'live',
        reducedMotion: false,
        alreadyCelebrated: false,
      }),
    ).toBe(false);
  });
});
