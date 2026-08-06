/**
 * Dev/test-only AI provider mock boundary.
 * Fail-closed unless ENVIRONMENT is exactly development|test AND flag is on.
 * production / staging / preview / unknown → never mock.
 *
 * NOTE: MOCK_AI_PROVIDERS does NOT enable the scripted planner — see
 * planner/planner-env.ts `isScriptedPlannerEnabled` (SCRIPTED_PLANNER).
 */

import { decodePngRgba, encodePngRgba, isPng } from '../skills/handlers/png-fit';

export type MockAiEnv = {
  ENVIRONMENT?: string;
  MOCK_AI_PROVIDERS?: string;
};

const MOCK_OK_ENV = new Set(['development', 'test']);

/** Solid blue RGB used by legacy mockPngBytes — must not be I2I "success" delivery. */
export const MOCK_SOLID_BLUE_RGB = [40, 120, 200] as const;

export function isMockAiProvidersEnabled(env: MockAiEnv): boolean {
  const environment = (env.ENVIRONMENT ?? '').trim().toLowerCase();
  if (!MOCK_OK_ENV.has(environment)) return false;
  const raw = env.MOCK_AI_PROVIDERS?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

/** Minimal valid 32×32 opaque PNG (round-trips png-fit decode / assembler embed). */
export function mockPngBytes(): Uint8Array {
  const b64 =
    'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAL0lEQVR4nO3OIQEAAAgDMOIQkYi0ghg3E/Ornr2kEhAQEBAQEBAQEBAQEBAQSAcesCiciKcA8YUAAAAASUVORK5CYII=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Deterministic mock I2I: derive a non-solid-blue PNG from the source image bytes.
 * PNG sources get a verifiable tint + structure stripe on the decoded pixels;
 * JPEG/WebP (no decoder in Worker) get a hash/content-mapped canvas with an orange stripe.
 * Never returns mockPngBytes() solid blue — that was the chat_133edd false "success".
 */
export async function mockI2iTransformPng(source: Uint8Array): Promise<Uint8Array> {
  if (source.byteLength === 0) {
    throw new Error('mockI2iTransformPng requires non-empty source bytes');
  }

  if (isPng(source)) {
    const img = await decodePngRgba(source);
    const { width, height, rgba } = img;
    const stripe = Math.max(2, Math.floor(width / 16));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (x < stripe) {
          // Magenta structure marker (verifiable edge)
          rgba[i] = 220;
          rgba[i + 1] = 40;
          rgba[i + 2] = 180;
          rgba[i + 3] = 255;
          continue;
        }
        // Warm tint — push red/green, pull blue so solid-blue mock cannot match.
        const r = rgba[i] ?? 0;
        const g = rgba[i + 1] ?? 0;
        const b = rgba[i + 2] ?? 0;
        rgba[i] = Math.min(255, Math.floor(r * 1.15 + 24));
        rgba[i + 1] = Math.min(255, Math.floor(g * 1.05 + 12));
        rgba[i + 2] = Math.max(0, Math.floor(b * 0.55));
      }
    }
    return encodePngRgba({ width, height, rgba });
  }

  // JPEG / WebP / unknown: content-derived canvas (proves we read source; not solid blue).
  const width = 64;
  const height = 64;
  const rgba = new Uint8Array(width * height * 4);
  const stripe = 8;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (x < stripe) {
        rgba[i] = 255;
        rgba[i + 1] = 128;
        rgba[i + 2] = 0;
        rgba[i + 3] = 255;
        continue;
      }
      const b = source[(y * width + x) % source.byteLength] ?? 0;
      rgba[i] = (b * 3 + 40) & 0xff;
      rgba[i + 1] = (b * 5 + 90) & 0xff;
      rgba[i + 2] = (b * 7 + 20) & 0xff;
      rgba[i + 3] = 255;
    }
  }
  return encodePngRgba({ width, height, rgba });
}

/** True when bytes are the legacy solid-blue mock PNG (32×32). */
export function isLegacySolidBlueMockPng(bytes: Uint8Array): boolean {
  if (bytes.byteLength !== mockPngBytes().byteLength) return false;
  const mock = mockPngBytes();
  for (let i = 0; i < bytes.byteLength; i += 1) {
    if (bytes[i] !== mock[i]) return false;
  }
  return true;
}

/** Minimal MP4-ish ftyp header for mock I2V. */
export function mockMp4Bytes(): Uint8Array {
  return new Uint8Array([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x00, 0x01,
    0x69, 0x73, 0x6f, 0x6d, 0x61, 0x76, 0x63, 0x31,
  ]);
}

export function mockPdfBytes(title = 'Mock illustrated PDF'): Uint8Array {
  const body = `%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>endobj\n4 0 obj<< /Length 44 >>stream\nBT /F1 12 Tf 72 720 Td (${title}) Tj ET\nendstream\nendobj\nxref\n0 5\ntrailer<< /Size 5 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`;
  return new TextEncoder().encode(body);
}
