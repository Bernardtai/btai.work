import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertSnowSampleSourceAllowed,
  creditsToPlatformUsd,
  gateSnowSampleSource,
  isSnowSourceBlocked,
  loadSnowNextSampleQuote,
  resolveDefaultSnowSampleSource,
  SnowSourceBlockedError,
  SnowSourceInvalidError,
  snowSourceMime,
  toRepoRelativePosix,
} from './snow-next-sample-source';

const root = join(import.meta.dirname, '../../..');

const scratchDirs: string[] = [];

afterEach(() => {
  for (const dir of scratchDirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

function tryMakeSymlink(target: string, linkPath: string): boolean {
  try {
    symlinkSync(target, linkPath);
    return true;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    // Windows without privilege, or sandbox restrictions
    if (code === 'EPERM' || code === 'EACCES' || code === 'ENOTSUP') {
      return false;
    }
    throw err;
  }
}

describe('snow next-sample source hard gate', () => {
  it('default recommended source is not blocked and resolves to first-party wallpaper.png', () => {
    const doc = loadSnowNextSampleQuote(root);
    const abs = resolveDefaultSnowSampleSource(root);
    const gated = gateSnowSampleSource(root, doc.recommended_candidate.path);
    expect(gated.repo_rel).toBe(
      'design/official-crews/mobile-wallpaper-outpaint/wallpaper.png',
    );
    expect(gated.real_abs).toBe(abs);
    expect(isSnowSourceBlocked(root, abs, doc.blocked_sources).blocked).toBe(false);
    expect(() => assertSnowSampleSourceAllowed(root, abs)).not.toThrow();
    expect(snowSourceMime(abs)).toBe('image/png');
  });

  it('rejects known moderation-fail / likeness sources before any provider path', () => {
    const blocked = [
      'design/snow/IMG20260626160103.jpg',
      'design/snow/alternate.jpg',
      'design/snow/IMG20260717095318.jpg',
      join(root, 'design/snow/IMG20260626160103.jpg'),
    ];
    for (const src of blocked) {
      expect(isSnowSourceBlocked(root, src).blocked).toBe(true);
      expect(() => assertSnowSampleSourceAllowed(root, src)).toThrow(SnowSourceBlockedError);
      expect(() => assertSnowSampleSourceAllowed(root, src)).toThrow(/SNOW_SOURCE_BLOCKED/);
    }
  });

  it('design/snow/* glob blocks any photo under design/snow without listing each file', () => {
    expect(isSnowSourceBlocked(root, 'design/snow/IMG1.jpg').blocked).toBe(true);
    expect(isSnowSourceBlocked(root, 'design/snow/seedream-50-pro-86dfa286.jpg').blocked).toBe(
      true,
    );
  });

  it('rejects .. / relative forms that resolve into design/snow', () => {
    const escapeForms = [
      'design/official-crews/../snow/IMG20260626160103.jpg',
      join('design', 'official-crews', '..', 'snow', 'IMG20260626160103.jpg'),
    ];
    for (const src of escapeForms) {
      expect(isSnowSourceBlocked(root, src).blocked).toBe(true);
      expect(() => gateSnowSampleSource(root, src)).toThrow(SnowSourceBlockedError);
    }
  });

  it('rejects symlink whose realpath target is a blocked design/snow file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'snow-gate-symlink-'));
    scratchDirs.push(dir);
    const target = join(root, 'design/snow/IMG20260626160103.jpg');
    expect(existsSync(target)).toBe(true);
    const linkPath = join(dir, 'looks-safe.png');
    if (!tryMakeSymlink(target, linkPath)) {
      console.warn(
        '[skip] symlink creation not permitted in this environment (EPERM/EACCES/ENOTSUP)',
      );
      return;
    }
    expect(isSnowSourceBlocked(root, linkPath).blocked).toBe(true);
    expect(() => gateSnowSampleSource(root, linkPath)).toThrow(SnowSourceBlockedError);
    expect(() => gateSnowSampleSource(root, linkPath)).toThrow(/design\/snow|SNOW_SOURCE_BLOCKED/);
  });

  it('rejects symlink planted inside repo that points at blocked design/snow file', () => {
    const dir = join(root, '.scratch', `snow-gate-symlink-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    scratchDirs.push(dir);
    const target = join(root, 'design/snow/IMG20260626160103.jpg');
    const linkPath = join(dir, 'innocent-wallpaper.png');
    if (!tryMakeSymlink(target, linkPath)) {
      console.warn(
        '[skip] in-repo symlink creation not permitted (EPERM/EACCES/ENOTSUP)',
      );
      return;
    }
    expect(() => gateSnowSampleSource(root, linkPath)).toThrow(SnowSourceBlockedError);
    // Also via relative path from repo root
    const rel = toRepoRelativePosix(root, linkPath);
    expect(() => gateSnowSampleSource(root, rel)).toThrow(SnowSourceBlockedError);
  });

  it('fails closed on broken symlink before any paid path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'snow-gate-broken-'));
    scratchDirs.push(dir);
    const missingTarget = join(dir, 'does-not-exist.jpg');
    const linkPath = join(dir, 'broken-link.jpg');
    if (!tryMakeSymlink(missingTarget, linkPath)) {
      console.warn('[skip] broken-symlink test: symlink creation not permitted');
      return;
    }
    expect(isSnowSourceBlocked(root, linkPath).blocked).toBe(true);
    expect(() => gateSnowSampleSource(root, linkPath)).toThrow(SnowSourceInvalidError);
    expect(() => gateSnowSampleSource(root, linkPath)).toThrow(/broken_symlink/);
  });

  it('fails closed on missing non-blocked path (no fail-open)', () => {
    expect(() =>
      gateSnowSampleSource(root, 'design/official-crews/snow-scene-short/no-such-source.png'),
    ).toThrow(SnowSourceInvalidError);
    expect(() =>
      gateSnowSampleSource(root, 'design/official-crews/snow-scene-short/no-such-source.png'),
    ).toThrow(/missing/);
  });

  it('fails closed on outside-repo absolute path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'snow-gate-outside-'));
    scratchDirs.push(dir);
    const outside = join(dir, 'outside.png');
    writeFileSync(outside, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(isSnowSourceBlocked(root, outside).blocked).toBe(true);
    expect(() => gateSnowSampleSource(root, outside)).toThrow(SnowSourceInvalidError);
    expect(() => gateSnowSampleSource(root, outside)).toThrow(/outside_repo/);
  });

  it('optional: recommended wallpaper is PNG magic + 1024×1024 matching manifest', () => {
    const doc = loadSnowNextSampleQuote(root);
    const abs = resolveDefaultSnowSampleSource(root);
    const bytes = readFileSync(abs);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      doc.recommended_candidate.sha256,
    );
    expect(doc.recommended_candidate.width).toBe(1024);
    expect(doc.recommended_candidate.height).toBe(1024);
    expect(existsSync(abs)).toBe(true);
  });

  it('creditsToPlatformUsd matches sample-script USD_PER_CREDIT map', () => {
    expect(creditsToPlatformUsd(64_639)).toBe(0.775668);
  });
});
