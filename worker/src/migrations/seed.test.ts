import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalog = JSON.parse(
  readFileSync(join(root, 'plan/worker-catalog.json'), 'utf8'),
) as {
  workers: Array<{ executable: boolean }>;
  crews: Array<{ executable: boolean }>;
};

describe('mvp seed catalog contract', () => {
  it('matches the executable worker and crew counts', () => {
    // Includes P1/P2 local tools (audio/text/transcript/media) as executable.
    expect(catalog.workers.filter((worker) => worker.executable)).toHaveLength(48);
    expect(catalog.workers.filter((worker) => !worker.executable).length).toBeGreaterThanOrEqual(7);
    expect(catalog.crews.filter((crew) => crew.executable)).toHaveLength(12);
    expect(catalog.crews.filter((crew) => !crew.executable)).toHaveLength(0);
  });
});

describe('mvp seed migration file', () => {
  it('includes locale, trial credits, and catalog seed statements', () => {
    const sql = readFileSync(join(root, 'worker/migrations/0002_mvp_seed.sql'), 'utf8');
    expect(sql).toContain("locale TEXT NOT NULL DEFAULT 'en'");
    expect(sql).toContain("UPDATE studio_profiles SET locale = 'zh-TW' WHERE locale = 'zh-Hant-HK'");
    expect(sql).toContain("'new_user_signup', 420000, 'trial_grant'");
    expect(sql).toContain("'official.snow-scene-short'");
    expect(sql).toContain("'official.structured-pdf-studio'");
    expect(sql).toContain("'official.idea-to-video-concept'");
    expect(sql).toContain("'docx'");
    // 0002 may lag plan/worker-catalog.json; GAP-30 Catalog bootstrap uses JSON documents.
    const workerInserts = (sql.match(/INSERT INTO workers /g) ?? []).length;
    expect(workerInserts).toBeGreaterThanOrEqual(30);
    expect(workerInserts).toBeLessThanOrEqual(catalog.workers.length);
    const crewInserts = (sql.match(/INSERT INTO crews /g) ?? []).length;
    expect(crewInserts).toBeGreaterThanOrEqual(6);
    expect(crewInserts).toBeLessThanOrEqual(catalog.crews.length);
  });
});
