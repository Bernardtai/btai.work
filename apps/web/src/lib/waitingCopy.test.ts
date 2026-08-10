import { describe, it, expect } from 'vitest';
import { getWaitingCopy, waitingReasonKey } from './waitingCopy';

describe('waitingCopy', () => {
  describe('waitingReasonKey', () => {
    it('returns geo key for geo reason', () => {
      expect(waitingReasonKey('geo')).toBe('geo.unavailableSuggest');
    });

    it('returns capacity key for capacity reason', () => {
      expect(waitingReasonKey('capacity')).toBe('geo.capacityWaiting');
    });

    it('returns empty string for null', () => {
      expect(waitingReasonKey(null)).toBe('');
    });
  });

  describe('getWaitingCopy', () => {
    const t = (key: string) => `__${key}__`;

    it('returns geo copy for geo reason', () => {
      expect(getWaitingCopy('geo', t)).toBe('__geo.unavailableSuggest__');
    });

    it('returns capacity copy for capacity reason', () => {
      expect(getWaitingCopy('capacity', t)).toBe('__geo.capacityWaiting__');
    });

    it('returns null for null reason', () => {
      expect(getWaitingCopy(null, t)).toBeNull();
    });
  });
});
