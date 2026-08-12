import { beforeEach, describe, expect, it } from 'vitest';
import {
  bumpCounter,
  getCounter,
  resetCounters,
  emitProviderEvent,
  emitMetric,
  getAllCounters,
} from './provider-events';

describe('provider-events telemetry', () => {
  beforeEach(() => {
    resetCounters();
  });

  it('counters increment monotonically', () => {
    expect(getCounter('test_kind')).toBe(0);
    bumpCounter('test_kind');
    expect(getCounter('test_kind')).toBe(1);
    bumpCounter('test_kind');
    expect(getCounter('test_kind')).toBe(2);
    bumpCounter('other_kind');
    expect(getCounter('other_kind')).toBe(1);
  });

  it('resetCounters clears all counters', () => {
    bumpCounter('a');
    bumpCounter('a');
    bumpCounter('b');
    resetCounters();
    expect(getCounter('a')).toBe(0);
    expect(getCounter('b')).toBe(0);
  });

  it('getAllCounters returns a snapshot copy', () => {
    bumpCounter('x');
    bumpCounter('y');
    const snapshot = getAllCounters();
    expect(snapshot.get('x')).toBe(1);
    expect(snapshot.get('y')).toBe(1);
  });

  it('emitProviderEvent logs without PII fields', () => {
    const lines: string[] = [];
    const originalInfo = console.info;
    console.info = (...args: unknown[]) => {
      lines.push(args.map((a) => String(a)).join(' '));
    };

    try {
      emitProviderEvent({
        kind: 'MEDIA_STEP',
        provider: 'runware',
        mart: 'idea-to-video-concept',
        signal: 'dispatch',
        apiKey: 'super-secret-fake-key-12345',
        stage: 't2i',
      });

      expect(lines.length).toBeGreaterThanOrEqual(1);
      const logged = lines[0]!;
      // Must contain the structured marker
      expect(logged).toContain('[btai-telemetry]');
      // Must NOT contain the fake secret
      expect(logged).not.toContain('super-secret-fake-key-12345');
      // Must contain expected safe fields
      expect(logged).toContain('MEDIA_STEP');
      expect(logged).toContain('runware');
      expect(logged).toContain('dispatch');
    } finally {
      console.info = originalInfo;
    }
  });

  it('counter increments on emitProviderEvent', () => {
    expect(getCounter('test_signal')).toBe(0);
    emitProviderEvent({
      kind: 'test_signal',
      provider: 'test',
      signal: 'test',
    });
    expect(getCounter('test_signal')).toBe(1);
  });

  it('emitMetric logs without PII and bumps metric.<name> counter', () => {
    const lines: string[] = [];
    const originalInfo = console.info;
    console.info = (...args: unknown[]) => {
      lines.push(args.map((a) => String(a)).join(' '));
    };
    try {
      emitMetric({
        name: 'grill_turn',
        value: 1,
        scope: 'chat',
        user_id: 'secret-user',
        email: 'secret@example.com',
      });
      expect(lines[0]).toContain('[btai-metric]');
      expect(lines[0]).toContain('"name":"grill_turn"');
      // PII stripped
      expect(lines[0]).not.toContain('secret-user');
      expect(lines[0]).not.toContain('secret@example.com');
      expect(getCounter('metric.grill_turn')).toBe(1);
    } finally {
      console.info = originalInfo;
    }
  });

  it('emitMetric bumps a metric-scoped counter idempotently', () => {
    emitMetric({ name: 'delivery_qa', outcome: 'pass' });
    emitMetric({ name: 'delivery_qa', outcome: 'fail' });
    expect(getCounter('metric.delivery_qa')).toBe(2);
  });
});
