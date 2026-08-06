import { describe, expect, it } from 'vitest';
import { buildRecoveryOffer, pickRecoveryStrategy } from './recovery';

describe('HITL recovery strategy', () => {
  it('appends image_converter for wrong aspect', () => {
    const picked = pickRecoveryStrategy({
      reason: 'wrong_aspect',
      target_aspect: '9:16',
    });
    expect(picked.strategy).toBe('append_fit');
    expect(picked.workerId).toBe('image_converter.utility.local');
    expect(picked.config?.aspect_ratio).toBe('9:16');
    expect(picked.config?.fit_mode).toBe('cover');
  });

  it('appends image_extender for need_extend', () => {
    const picked = pickRecoveryStrategy({ reason: 'need_extend' });
    expect(picked.strategy).toBe('append_outpaint');
    expect(picked.workerId).toBe('image_extender.utility.runware');
  });

  it('retries same crew for size_reject without append', () => {
    const picked = pickRecoveryStrategy({
      reason: 'size_reject',
      error_message: 'pixels out of range 3686400',
    });
    expect(picked.strategy).toBe('retry_same');
    expect(picked.workerId).toBeNull();
  });

  it('builds yes/no offer pills', () => {
    const offer = buildRecoveryOffer({ reason: 'wrong_aspect', target_aspect: '9:16' });
    expect(offer.options.map((o) => o.id)).toEqual(['recovery_yes', 'recovery_no']);
    expect(offer.strategy).toBe('append_fit');
  });
});
