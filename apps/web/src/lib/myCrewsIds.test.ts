import { describe, expect, it } from 'vitest';
import { isApiMyCrewId, isLocalDemoCrewId } from '../state/myCrewsStore';

describe('myCrewsStore crew id gates', () => {
  it('treats crew-snow-remix as local demo — never API hydrate', () => {
    expect(isLocalDemoCrewId('crew-snow-remix')).toBe(true);
    expect(isApiMyCrewId('crew-snow-remix')).toBe(false);
  });

  it('treats API crew_ ids as remote My Crews', () => {
    expect(isApiMyCrewId('crew_01hxyz')).toBe(true);
    expect(isLocalDemoCrewId('crew_01hxyz')).toBe(false);
  });
});
