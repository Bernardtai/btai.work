/**
 * P1-7 / mock gate: MOCK only when ENVIRONMENT ∈ {development,test} + explicit flag.
 * SCRIPTED_PLANNER is a separate seam (see planner-env.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  isLegacySolidBlueMockPng,
  isMockAiProvidersEnabled,
  mockI2iTransformPng,
  mockPngBytes,
} from './mock-ai';
import { decodePngRgba, encodePngRgba } from '../skills/handlers/png-fit';

describe('isMockAiProvidersEnabled fail-closed', () => {
  it('allows development/test when flag on', () => {
    expect(isMockAiProvidersEnabled({ ENVIRONMENT: 'development', MOCK_AI_PROVIDERS: '1' })).toBe(
      true,
    );
    expect(isMockAiProvidersEnabled({ ENVIRONMENT: 'test', MOCK_AI_PROVIDERS: 'true' })).toBe(true);
  });

  it('blocks staging/preview/production/unknown even with flag', () => {
    for (const environment of ['staging', 'preview', 'production', 'unknown', '', undefined]) {
      expect(
        isMockAiProvidersEnabled({
          ENVIRONMENT: environment,
          MOCK_AI_PROVIDERS: '1',
        }),
        String(environment),
      ).toBe(false);
    }
  });

  it('blocks development without explicit flag', () => {
    expect(isMockAiProvidersEnabled({ ENVIRONMENT: 'development' })).toBe(false);
    expect(isMockAiProvidersEnabled({ ENVIRONMENT: 'test', MOCK_AI_PROVIDERS: '0' })).toBe(false);
  });
});

describe('mockI2iTransformPng (not solid-blue placeholder)', () => {
  it('PNG source: tint + structure stripe; not legacy solid blue', async () => {
    const rgba = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 90;
      rgba[i + 1] = 140;
      rgba[i + 2] = 200;
      rgba[i + 3] = 255;
    }
    const src = await encodePngRgba({ width: 16, height: 16, rgba });
    const out = await mockI2iTransformPng(src);
    expect(out[0]).toBe(0x89);
    expect(isLegacySolidBlueMockPng(out)).toBe(false);
    expect(out.byteLength).not.toBe(mockPngBytes().byteLength);

    const decoded = await decodePngRgba(out);
    // Left stripe is magenta marker
    expect(decoded.rgba[0]).toBe(220);
    expect(decoded.rgba[1]).toBe(40);
    expect(decoded.rgba[2]).toBe(180);
    // Interior is not uniform solid blue
    const interior = decoded.rgba.slice(8 * 4, 8 * 4 + 12);
    expect([interior[0], interior[1], interior[2]]).not.toEqual([40, 120, 200]);
  });

  it('JPEG-ish source: deterministic non-blue canvas derived from bytes', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 11, 22, 33, 44, 55]);
    const a = await mockI2iTransformPng(jpeg);
    const b = await mockI2iTransformPng(jpeg);
    expect(isLegacySolidBlueMockPng(a)).toBe(false);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const other = await mockI2iTransformPng(new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 99]));
    expect(Buffer.from(a).equals(Buffer.from(other))).toBe(false);
  });
});
