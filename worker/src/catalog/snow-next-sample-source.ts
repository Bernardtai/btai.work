/**
 * Snow next-sample source gate — single SSOT:
 * design/official-crews/snow-scene-short/next-sample-quote.json
 *
 * Blocks historical design/snow likeness / moderation-fail retries before any
 * Quote→Reserve→provider spend. Does not itself call providers.
 *
 * Existing paths are realpath'd (symlink targets) before blocked_sources match.
 * Missing / broken symlink / outside-repo → fail-closed (never fail-open).
 */

import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';

/** Platform Credits→USD map (display only; same as sample scripts). */
export const SNOW_SAMPLE_USD_PER_CREDIT = 12 / 1_000_000;

export const SNOW_NEXT_SAMPLE_QUOTE_REL =
  'design/official-crews/snow-scene-short/next-sample-quote.json';

export type SnowBlockedSource = {
  path: string;
  reason?: string;
};

export type SnowNextSampleQuoteDoc = {
  session_paid_spend_usd?: number;
  status?: string;
  not_executed?: boolean;
  policy?: {
    no_paid_call_this_session?: boolean;
    [key: string]: unknown;
  };
  blocked_sources: SnowBlockedSource[];
  recommended_candidate: {
    path: string;
    sha256?: string;
    width?: number;
    height?: number;
    [key: string]: unknown;
  };
  quote: {
    estimated_credits: number;
    max_reserved_credits: number;
    est_platform_usd: number;
    hard_cap_usd: number;
    line_items: Array<{ label: string; credits: number }>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type SnowSourceGateResult = {
  /** Absolute path after realpath (symlink target when applicable). */
  real_abs: string;
  /** Repo-relative POSIX path used for blocked_sources matching. */
  repo_rel: string;
  /** Absolute path before realpath follow. */
  input_abs: string;
};

export class SnowSourceBlockedError extends Error {
  readonly code = 'SNOW_SOURCE_BLOCKED';
  constructor(
    readonly source_rel: string,
    readonly matched_rule: string,
  ) {
    super(
      `SNOW_SOURCE_BLOCKED: ${source_rel} matched blocked_sources rule ${matched_rule} — no paid retry`,
    );
    this.name = 'SnowSourceBlockedError';
  }
}

export class SnowSourceInvalidError extends Error {
  readonly code = 'SNOW_SOURCE_INVALID';
  constructor(
    readonly reason:
      | 'missing'
      | 'broken_symlink'
      | 'outside_repo'
      | 'not_a_file'
      | 'unreadable',
    readonly detail: string,
  ) {
    super(`SNOW_SOURCE_INVALID:${reason}: ${detail}`);
    this.name = 'SnowSourceInvalidError';
  }
}

export function snowNextSampleQuotePath(repoRoot: string): string {
  return join(repoRoot, SNOW_NEXT_SAMPLE_QUOTE_REL);
}

export function loadSnowNextSampleQuote(repoRoot: string): SnowNextSampleQuoteDoc {
  const path = snowNextSampleQuotePath(repoRoot);
  if (!existsSync(path)) {
    throw new Error(`SNOW_NEXT_SAMPLE_QUOTE_MISSING: ${path}`);
  }
  const body = JSON.parse(readFileSync(path, 'utf8')) as SnowNextSampleQuoteDoc;
  if (!Array.isArray(body.blocked_sources) || body.blocked_sources.length === 0) {
    throw new Error('SNOW_NEXT_SAMPLE_QUOTE_INVALID: blocked_sources required');
  }
  if (!body.recommended_candidate?.path) {
    throw new Error('SNOW_NEXT_SAMPLE_QUOTE_INVALID: recommended_candidate.path required');
  }
  if (!body.quote) {
    throw new Error('SNOW_NEXT_SAMPLE_QUOTE_INVALID: quote required');
  }
  return body;
}

function toPosix(p: string): string {
  return p.split(sep).join('/').replace(/^\.\//, '');
}

/** Absolute path for an input (does not follow symlinks). */
export function resolveSnowSourceInputAbs(repoRoot: string, sourcePath: string): string {
  return isAbsolute(sourcePath) ? resolve(sourcePath) : resolve(repoRoot, sourcePath);
}

/**
 * Repo-relative POSIX for an absolute path that must stay inside the repo.
 * Throws SnowSourceInvalidError(outside_repo) — never fail-open on escape.
 */
export function repoRelativeFromRealAbs(repoRoot: string, realAbs: string): string {
  const rootAbs = resolve(repoRoot);
  const rel = relative(rootAbs, realAbs);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    // path.relative returns absolute on Windows when different drives; always fail-closed
    throw new SnowSourceInvalidError(
      'outside_repo',
      `realpath ${realAbs} is outside repo root ${rootAbs}`,
    );
  }
  return toPosix(rel);
}

/**
 * Logical repo-relative path without requiring the file to exist (no realpath).
 * Used only as a secondary match key; live gate still realpaths when present.
 */
export function toRepoRelativePosix(repoRoot: string, sourcePath: string): string {
  const abs = resolveSnowSourceInputAbs(repoRoot, sourcePath);
  const rootAbs = resolve(repoRoot);
  const rel = relative(rootAbs, abs);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    // Preserve a stable marker for callers; matching treats outside as blocked via gate.
    return toPosix(normalize(sourcePath));
  }
  return toPosix(rel);
}

/** Match a repo-relative POSIX path against blocked_sources rules. */
export function matchBlockedSourceRule(
  repoRel: string,
  blocked: SnowBlockedSource[],
): { blocked: boolean; matched_rule?: string } {
  const rel = toPosix(repoRel);
  for (const entry of blocked) {
    const rule = entry.path.replaceAll('\\', '/');
    if (rule.endsWith('/*')) {
      const prefix = rule.slice(0, -1);
      const dir = rule.slice(0, -2);
      if (rel === dir || rel.startsWith(prefix)) {
        return { blocked: true, matched_rule: rule };
      }
      continue;
    }
    if (rel === rule || rel.endsWith(`/${rule}`)) {
      return { blocked: true, matched_rule: rule };
    }
  }
  return { blocked: false };
}

function isSymlinkPath(abs: string): boolean {
  try {
    return lstatSync(abs).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Resolve realpath for an existing path (follows symlink).
 * Broken symlink / unreadable → null (caller fail-closes).
 */
export function tryRealpathAbs(abs: string): string | null {
  try {
    return realpathSync(abs);
  } catch {
    return null;
  }
}

/**
 * True when source matches blocked_sources.
 * Existing paths (incl. symlinks) are realpath'd first — symlink→blocked target is denied.
 * Outside-repo after realpath is treated as blocked (fail-closed).
 * Broken symlink is treated as blocked (fail-closed), not allowed.
 */
export function isSnowSourceBlocked(
  repoRoot: string,
  sourcePath: string,
  blocked: SnowBlockedSource[] = loadSnowNextSampleQuote(repoRoot).blocked_sources,
): { blocked: boolean; matched_rule?: string } {
  const inputAbs = resolveSnowSourceInputAbs(repoRoot, sourcePath);
  const logicalRel = toRepoRelativePosix(repoRoot, sourcePath);

  // Logical path match (covers missing alternate.jpg etc.)
  const logicalHit = matchBlockedSourceRule(logicalRel, blocked);
  if (logicalHit.blocked) return logicalHit;

  const symlink = isSymlinkPath(inputAbs);
  const exists = existsSync(inputAbs);

  if (symlink && !exists) {
    // Broken symlink — fail-closed
    return { blocked: true, matched_rule: '__broken_symlink__' };
  }

  if (symlink || exists) {
    const real = tryRealpathAbs(inputAbs);
    if (!real) {
      return { blocked: true, matched_rule: symlink ? '__broken_symlink__' : '__unreadable__' };
    }
    try {
      const realRel = repoRelativeFromRealAbs(repoRoot, real);
      const realHit = matchBlockedSourceRule(realRel, blocked);
      if (realHit.blocked) return realHit;
    } catch (err) {
      if (err instanceof SnowSourceInvalidError && err.reason === 'outside_repo') {
        return { blocked: true, matched_rule: '__outside_repo__' };
      }
      throw err;
    }
  }

  // Relative escape that still lands outside before existing — fail-closed if logical escaped
  const rootAbs = resolve(repoRoot);
  const probeRel = relative(rootAbs, inputAbs);
  if (!probeRel || probeRel.startsWith(`..${sep}`) || probeRel === '..' || isAbsolute(probeRel)) {
    return { blocked: true, matched_rule: '__outside_repo__' };
  }

  return { blocked: false };
}

/**
 * Full live-source gate: realpath + blocked_sources + must exist as a file.
 * Call before any provider / paid path. Fail-closed on missing/broken/outside.
 */
export function gateSnowSampleSource(
  repoRoot: string,
  sourcePath: string,
  blocked?: SnowBlockedSource[],
): SnowSourceGateResult {
  const rules = blocked ?? loadSnowNextSampleQuote(repoRoot).blocked_sources;
  const inputAbs = resolveSnowSourceInputAbs(repoRoot, sourcePath);
  const logicalRel = toRepoRelativePosix(repoRoot, sourcePath);

  // Deny known blocked names even if missing (no paid retry of historical fails).
  const logicalHit = matchBlockedSourceRule(logicalRel, rules);
  if (logicalHit.blocked) {
    throw new SnowSourceBlockedError(logicalRel, logicalHit.matched_rule ?? 'unknown');
  }

  const symlink = isSymlinkPath(inputAbs);
  if (symlink) {
    const real = tryRealpathAbs(inputAbs);
    if (!real) {
      throw new SnowSourceInvalidError(
        'broken_symlink',
        `${sourcePath} → ${inputAbs}`,
      );
    }
    let repoRel: string;
    try {
      repoRel = repoRelativeFromRealAbs(repoRoot, real);
    } catch (err) {
      if (err instanceof SnowSourceInvalidError) throw err;
      throw new SnowSourceInvalidError('outside_repo', String(err));
    }
    const hit = matchBlockedSourceRule(repoRel, rules);
    if (hit.blocked) {
      throw new SnowSourceBlockedError(repoRel, hit.matched_rule ?? 'unknown');
    }
    let st;
    try {
      st = lstatSync(real);
    } catch {
      throw new SnowSourceInvalidError('unreadable', real);
    }
    if (!st.isFile()) {
      throw new SnowSourceInvalidError('not_a_file', repoRel);
    }
    return { real_abs: real, repo_rel: repoRel, input_abs: inputAbs };
  }

  if (!existsSync(inputAbs)) {
    // Outside-repo missing paths: fail-closed
    const rootAbs = resolve(repoRoot);
    const probeRel = relative(rootAbs, inputAbs);
    if (!probeRel || probeRel.startsWith(`..${sep}`) || probeRel === '..' || isAbsolute(probeRel)) {
      throw new SnowSourceInvalidError('outside_repo', logicalRel);
    }
    throw new SnowSourceInvalidError('missing', logicalRel);
  }

  const real = tryRealpathAbs(inputAbs);
  if (!real) {
    throw new SnowSourceInvalidError('unreadable', inputAbs);
  }
  let repoRel: string;
  try {
    repoRel = repoRelativeFromRealAbs(repoRoot, real);
  } catch (err) {
    if (err instanceof SnowSourceInvalidError) throw err;
    throw new SnowSourceInvalidError('outside_repo', String(err));
  }
  const hit = matchBlockedSourceRule(repoRel, rules);
  if (hit.blocked) {
    throw new SnowSourceBlockedError(repoRel, hit.matched_rule ?? 'unknown');
  }
  let st;
  try {
    st = lstatSync(real);
  } catch {
    throw new SnowSourceInvalidError('unreadable', real);
  }
  if (!st.isFile()) {
    throw new SnowSourceInvalidError('not_a_file', repoRel);
  }
  return { real_abs: real, repo_rel: repoRel, input_abs: inputAbs };
}

/** Throws on blocked / invalid — call before any provider / paid path. */
export function assertSnowSampleSourceAllowed(
  repoRoot: string,
  sourcePath: string,
  blocked?: SnowBlockedSource[],
): void {
  gateSnowSampleSource(repoRoot, sourcePath, blocked);
}

/** Absolute realpath of recommended next Snow sample source (SSOT). */
export function resolveDefaultSnowSampleSource(repoRoot: string): string {
  const doc = loadSnowNextSampleQuote(repoRoot);
  const gated = gateSnowSampleSource(
    repoRoot,
    doc.recommended_candidate.path,
    doc.blocked_sources,
  );
  return gated.real_abs;
}

export function snowSourceMime(sourcePath: string): 'image/png' | 'image/jpeg' | 'image/webp' {
  const lower = sourcePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export function creditsToPlatformUsd(credits: number): number {
  return +(credits * SNOW_SAMPLE_USD_PER_CREDIT).toFixed(6);
}
