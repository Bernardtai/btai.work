/**
 * Artifact envelope — disk SHA recompute, MIME/magic, exact preview lineage.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, normalize, resolve } from 'node:path';
import {
  assertPreviewLineage,
  type PreviewLineage,
} from '../catalog/preview-lineage';
import type { ArtifactEnvelope } from './types';

const SHA256_RE = /^[a-f0-9]{64}$/i;

export function sha256Hex(bytes: Uint8Array | Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export type EnvelopeValidation =
  | { ok: true; envelope: ArtifactEnvelope }
  | { ok: false; reason: string };

function sniffMime(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString('utf8') === '%PDF-') {
    return 'application/pdf';
  }
  if (bytes.length >= 12) {
    const head = bytes.subarray(0, 64).toString('latin1');
    if (head.includes('ftyp')) return 'video/mp4';
  }
  if (bytes.length > 0 && (bytes[0] === 0x23 || bytes[0] === 0x2d || bytes[0] >= 0x20)) {
    // Likely text/markdown
    return 'text/markdown; charset=utf-8';
  }
  return null;
}

export function validateArtifactEnvelope(raw: unknown): EnvelopeValidation {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'envelope missing' };
  }
  const o = raw as Record<string, unknown>;
  const crewId = typeof o.crew_id === 'string' ? o.crew_id : '';
  if (!crewId) return { ok: false, reason: 'crew_id missing' };

  const mime = typeof o.mime === 'string' ? o.mime : '';
  if (!mime) return { ok: false, reason: 'mime missing' };

  const outputHashes = asHashMap(o.output_hashes);
  if (!outputHashes) return { ok: false, reason: 'output_hashes invalid' };
  if (Object.keys(outputHashes).length === 0) {
    return { ok: false, reason: 'output_hashes empty' };
  }

  const sourceHashes = asHashMap(o.source_hashes) ?? {};

  const envelope: ArtifactEnvelope = {
    crew_id: crewId,
    source_hashes: sourceHashes,
    output_hashes: outputHashes,
    mime,
  };

  if (o.dimensions && typeof o.dimensions === 'object') {
    const d = o.dimensions as Record<string, unknown>;
    if (typeof d.width === 'number' && typeof d.height === 'number') {
      envelope.dimensions = { width: d.width, height: d.height };
    }
  }
  if (typeof o.duration_sec === 'number') {
    envelope.duration_sec = o.duration_sec;
  }

  if (o.lineage !== undefined) {
    const lin = assertPreviewLineage(o.lineage);
    if (!lin.ok) return { ok: false, reason: `lineage: ${lin.reason}` };
    envelope.lineage = lin.lineage;
  }

  if (o.semantic_result && typeof o.semantic_result === 'object') {
    const s = o.semantic_result as Record<string, unknown>;
    envelope.semantic_result = {
      ok: s.ok === true,
      gate_ids: Array.isArray(s.gate_ids)
        ? s.gate_ids.filter((x): x is string => typeof x === 'string')
        : [],
      detail: typeof s.detail === 'string' ? s.detail : '',
    };
  }

  if (o.review_evidence && typeof o.review_evidence === 'object') {
    const r = o.review_evidence as Record<string, unknown>;
    envelope.review_evidence = {
      independent: r.independent === true,
      avg: typeof r.avg === 'number' ? r.avg : 0,
      min: typeof r.min === 'number' ? r.min : 0,
      has_one: r.has_one === true,
      pass: r.pass === true,
      evidence_path: typeof r.evidence_path === 'string' ? r.evidence_path : undefined,
    };
  }

  return { ok: true, envelope };
}

function asHashMap(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== 'string' || !SHA256_RE.test(v)) return null;
    out[k] = v.toLowerCase();
  }
  return out;
}

export function assertExactPreviewLineage(
  envelope: ArtifactEnvelope,
  lineage: PreviewLineage | unknown,
): { ok: true; lineage: PreviewLineage } | { ok: false; reason: string } {
  const checked = assertPreviewLineage(lineage);
  if (!checked.ok) return checked;

  const source = checked.lineage.source_artifact_sha256;
  const outputs = Object.values(envelope.output_hashes);
  if (!outputs.includes(source)) {
    return {
      ok: false,
      reason: `preview lineage source_artifact_sha256 ${source.slice(0, 12)}… not in output_hashes (preview/download not homologous)`,
    };
  }
  return { ok: true, lineage: checked.lineage };
}

const ALLOWED_PREFIXES = [
  'design/official-crews/',
  'apps/web/public/crew-samples/',
] as const;

function resolveAllowlisted(root: string, rel: string): { ok: true; abs: string } | { ok: false; reason: string } {
  if (!rel || isAbsolute(rel) || rel.includes('\0')) {
    return { ok: false, reason: 'path must be relative allowlisted' };
  }
  const norm = normalize(rel).replace(/\\/g, '/');
  if (norm.startsWith('..') || norm.includes('/../')) {
    return { ok: false, reason: 'path traversal rejected' };
  }
  if (!ALLOWED_PREFIXES.some((p) => norm.startsWith(p))) {
    return { ok: false, reason: `path not allowlisted: ${norm}` };
  }
  const abs = resolve(root, norm);
  const rootResolved = resolve(root);
  if (!abs.startsWith(rootResolved + '/') && abs !== rootResolved) {
    return { ok: false, reason: 'resolved path escaped root' };
  }
  if (!existsSync(abs)) {
    return { ok: false, reason: `path missing on disk: ${norm}` };
  }
  return { ok: true, abs };
}

export type DiskEnvelopeInput = {
  crew_id: string;
  mime: string;
  root: string;
  outputs: Array<{ name: string; path: string; claimed_sha256: string }>;
  preview?: { path: string; claimed_sha256: string };
  lineage?: unknown;
};

/**
 * Recompute SHA from disk; verify claimed hashes; sniff MIME/magic.
 */
export function validateArtifactEnvelopeOnDisk(
  input: DiskEnvelopeInput,
): EnvelopeValidation {
  const output_hashes: Record<string, string> = {};
  let primaryBytes: Buffer | null = null;

  for (const out of input.outputs) {
    const resolved = resolveAllowlisted(input.root, out.path);
    if (!resolved.ok) return { ok: false, reason: resolved.reason };
    const bytes = readFileSync(resolved.abs);
    const diskSha = sha256Hex(bytes);
    if (diskSha !== out.claimed_sha256.toLowerCase()) {
      return {
        ok: false,
        reason: `output SHA mismatch for ${out.name}: disk≠claimed (tamper or stale manifest)`,
      };
    }
    output_hashes[out.name] = diskSha;
    if (!primaryBytes) primaryBytes = bytes;
  }

  if (input.preview) {
    const resolved = resolveAllowlisted(input.root, input.preview.path);
    if (!resolved.ok) return { ok: false, reason: `preview ${resolved.reason}` };
    const bytes = readFileSync(resolved.abs);
    const diskSha = sha256Hex(bytes);
    if (diskSha !== input.preview.claimed_sha256.toLowerCase()) {
      return {
        ok: false,
        reason: `preview SHA mismatch / tamper: disk≠claimed preview_sha256`,
      };
    }
  }

  if (primaryBytes) {
    const sniffed = sniffMime(primaryBytes);
    if (sniffed) {
      const want = input.mime.split(';')[0]!.trim().toLowerCase();
      const got = sniffed.split(';')[0]!.trim().toLowerCase();
      // docx vs zip PK — accept ooxml family; markdown loose
      const ok =
        want === got ||
        (want.includes('wordprocessingml') && got.includes('wordprocessingml')) ||
        (want.startsWith('text/') && got.startsWith('text/'));
      if (!ok && want !== 'application/octet-stream') {
        return {
          ok: false,
          reason: `MIME/magic mismatch: claimed ${input.mime} sniffed ${sniffed}`,
        };
      }
    }
  }

  const env = validateArtifactEnvelope({
    crew_id: input.crew_id,
    mime: input.mime,
    source_hashes: {},
    output_hashes,
    lineage: input.lineage,
  });
  if (!env.ok) return env;

  if (input.lineage) {
    const exact = assertExactPreviewLineage(env.envelope, input.lineage);
    if (!exact.ok) return { ok: false, reason: exact.reason };
    if (input.preview) {
      const lin = exact.lineage;
      if (lin.preview_sha256 !== input.preview.claimed_sha256.toLowerCase()) {
        return { ok: false, reason: 'lineage.preview_sha256 ≠ preview file claim' };
      }
    }
  }

  return env;
}

export function buildEnvelopeFromManifest(args: {
  crew_id: string;
  mime: string;
  artifact_hash: Record<string, string>;
  source_sha256?: string;
  preview_lineage?: unknown;
  quality?: {
    independent_review?: {
      independent?: boolean;
      avg?: number;
      min?: number;
      has_one?: boolean;
      pass?: boolean;
      evidence?: string;
    };
    automated_pass?: boolean;
  };
  media_probe?: { width?: number; height?: number; duration?: number };
}): EnvelopeValidation {
  const source_hashes: Record<string, string> = {};
  if (args.source_sha256 && SHA256_RE.test(args.source_sha256)) {
    source_hashes.source = args.source_sha256.toLowerCase();
  }
  return validateArtifactEnvelope({
    crew_id: args.crew_id,
    mime: args.mime,
    source_hashes,
    output_hashes: args.artifact_hash,
    dimensions:
      args.media_probe?.width && args.media_probe?.height
        ? { width: args.media_probe.width, height: args.media_probe.height }
        : undefined,
    duration_sec: args.media_probe?.duration,
    lineage: args.preview_lineage,
    semantic_result: args.quality
      ? {
          ok: args.quality.automated_pass === true,
          gate_ids: [],
          detail: args.quality.automated_pass ? 'automated_pass' : 'automated_fail',
        }
      : undefined,
    review_evidence: args.quality?.independent_review
      ? {
          independent: args.quality.independent_review.independent === true,
          avg: args.quality.independent_review.avg ?? 0,
          min: args.quality.independent_review.min ?? 0,
          has_one: args.quality.independent_review.has_one === true,
          pass: args.quality.independent_review.pass === true,
          evidence_path: args.quality.independent_review.evidence,
        }
      : undefined,
  });
}
