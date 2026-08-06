import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSeedCatalog } from './seed';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const LEDGER = join(root, 'design/official-crews/cost-ledger.json');

describe('official crew cost ledger invariants', () => {
  it('sums entry actual_provider_usd to total; remaining and ceiling consistent; cleared stops match catalog', () => {
    const ledger = JSON.parse(readFileSync(LEDGER, 'utf8')) as {
      entries: Array<{ actual_provider_usd?: number; crew?: string }>;
      total_actual_provider_usd: number;
      remaining_usd_strict_lt: number;
      within_ceiling: boolean;
      photo_restyle_stop?: { executable?: boolean };
      illustrated_pdf_stop?: { executable?: boolean };
      wallpaper_outpaint_stop?: { executable?: boolean };
      snow_stop?: { executable?: boolean };
      knowledge_brief_stop?: { executable?: boolean };
      snow_unpublished?: { executable?: boolean };
    };

    const sum = ledger.entries.reduce(
      (acc, row) => acc + (typeof row.actual_provider_usd === 'number' ? row.actual_provider_usd : 0),
      0,
    );
    expect(Math.abs(sum - ledger.total_actual_provider_usd)).toBeLessThan(1e-6);
    expect(ledger.total_actual_provider_usd).toBeLessThan(4.5);
    expect(ledger.within_ceiling).toBe(true);
    expect(
      Math.abs(ledger.remaining_usd_strict_lt - (4.5 - ledger.total_actual_provider_usd)),
    ).toBeLessThan(1e-6);

    const seed = loadSeedCatalog();
    const exec = (id: string) => seed.crews.find((c) => c.id === id)?.executable === true;

    expect(ledger.photo_restyle_stop?.executable).toBe(true);
    expect(exec('official.photo-restyle-size-pack')).toBe(true);
    expect(ledger.illustrated_pdf_stop?.executable).toBe(true);
    expect(exec('official.structured-illustrated-pdf')).toBe(true);
    expect(ledger.wallpaper_outpaint_stop?.executable).toBe(true);
    expect(exec('official.mobile-wallpaper-outpaint')).toBe(true);
    expect(ledger.snow_stop?.executable).toBe(true);
    expect(ledger.snow_unpublished?.executable).toBe(true);
    expect(exec('official.snow-scene-short')).toBe(true);
    expect(ledger.knowledge_brief_stop?.executable).toBe(true);
    expect(exec('official.research-brief')).toBe(true);
  });
});
