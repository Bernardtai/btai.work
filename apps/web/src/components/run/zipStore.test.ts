import { describe, expect, it } from 'vitest';
import { buildStoreZip } from './zipStore';

describe('buildStoreZip', () => {
  it('packs multiple files and starts with local file signature', () => {
    const zip = buildStoreZip([
      { name: 'a.pdf', data: new Uint8Array([0x25, 0x50, 0x44, 0x46]) },
      { name: 'b.md', data: new TextEncoder().encode('# hello') },
    ]);
    expect(zip[0]).toBe(0x50); // P
    expect(zip[1]).toBe(0x4b); // K
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
    expect(zip.byteLength).toBeGreaterThan(40);
    // EOCD signature at end-ish
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let foundEocd = false;
    for (let i = zip.byteLength - 22; i >= 0; i -= 1) {
      if (view.getUint32(i, true) === 0x06054b50) {
        foundEocd = true;
        expect(view.getUint16(i + 8, true)).toBe(2); // total entries
        break;
      }
    }
    expect(foundEocd).toBe(true);
  });
});
