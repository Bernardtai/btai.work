import { describe, it, expect } from 'vitest';
import { getWaitingCopy, waitingReasonKey } from './waitingCopy';

describe('waitingCopy', () => {
  describe('waitingReasonKey', () => {
    it('returns unavailableSuggest for geo_denied', () => {
      expect(waitingReasonKey('geo_denied')).toBe('geo.unavailableSuggest');
    });

    it('returns remapAlternative for geo_remapped', () => {
      expect(waitingReasonKey('geo_remapped')).toBe('geo.remapAlternative');
    });

    it('returns capacityWaiting for capacity', () => {
      expect(waitingReasonKey('capacity')).toBe('geo.capacityWaiting');
    });

    it('returns empty string for null', () => {
      expect(waitingReasonKey(null)).toBe('');
    });
  });

  describe('getWaitingCopy', () => {
    const t = (key: string) => `__${key}__`;

    it('returns geo denied copy for geo_denied', () => {
      expect(getWaitingCopy('geo_denied', t)).toBe('__geo.unavailableSuggest__');
    });

    it('returns geo remap copy for geo_remapped', () => {
      expect(getWaitingCopy('geo_remapped', t)).toBe('__geo.remapAlternative__');
    });

    it('returns capacity copy for capacity', () => {
      expect(getWaitingCopy('capacity', t)).toBe('__geo.capacityWaiting__');
    });

    it('returns null for null reason', () => {
      expect(getWaitingCopy(null, t)).toBeNull();
    });
  });
});
