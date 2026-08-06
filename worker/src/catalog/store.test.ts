import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import {
  catalogBaseVersion,
  countRuntimeReadyWorkers,
  ensureCatalogBootstrapped,
  getDraftCatalog,
  getPublishedCatalog,
} from './store';

describe('catalog bootstrap / dev auto-refresh', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(false);
  });

  it('strips publish bump from catalog_version', () => {
    expect(catalogBaseVersion('2026-07-28-rate-formula-v1+p20260728T100253Z')).toBe(
      '2026-07-28-rate-formula-v1',
    );
    expect(catalogBaseVersion('2026-07-28-rate-formula-v1')).toBe(
      '2026-07-28-rate-formula-v1',
    );
  });

  it('bootstraps empty DB from seed into draft + published', async () => {
    const result = await ensureCatalogBootstrapped(db, { environment: 'development' });
    expect(result.bootstrapped).toBe(true);
    const seed = loadSeedCatalog();
    expect(result.catalog_version).toBe(seed.catalog_version);
    const draft = await getDraftCatalog(db, { environment: 'development' });
    expect(draft.payload.workers.length).toBe(seed.workers.length);
  });

  it('dev refreshes stale gap29 draft+published to bundled seed', async () => {
    const now = new Date().toISOString();
    const stale = {
      catalog_version: '2026-07-28-gap29-seed',
      workers: [{ id: 'clerk.intern', tier: 'intern' }],
      crews: [],
      model_routes: {},
      rate_cards: {},
    };
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', stale.catalog_version, JSON.stringify(stale), now)
      .run();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('draft', stale.catalog_version, JSON.stringify(stale), now)
      .run();

    const result = await ensureCatalogBootstrapped(db, { environment: 'development' });
    expect(result.refreshed).toBe(true);
    const seed = loadSeedCatalog();
    expect(result.catalog_version).toBe(seed.catalog_version);

    const draft = await getDraftCatalog(db, { environment: 'development' });
    expect(draft.catalog_version).toBe(seed.catalog_version);
    expect(draft.payload.workers.some((w) => w.id === 'clerk.intern')).toBe(false);
    expect(
      draft.payload.workers.some((w) => w.id === 'document_assembler.utility.local'),
    ).toBe(true);
    expect(draft.payload.workers.length).toBe(seed.workers.length);
  });

  it('dev refreshes same-version published that lacks runtime_ready', async () => {
    const seed = loadSeedCatalog();
    expect(countRuntimeReadyWorkers(seed)).toBeGreaterThan(0);

    // Same catalog_version as seed, but workers missing runtime_ready (local D1 bug).
    const staleWorkers = seed.workers.map((w) => {
      const { runtime_ready: _drop, ...rest } = w;
      return rest;
    });
    const stale = {
      ...seed,
      workers: staleWorkers,
    };
    expect(countRuntimeReadyWorkers(stale)).toBe(0);

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', seed.catalog_version, JSON.stringify(stale), now)
      .run();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('draft', seed.catalog_version, JSON.stringify(stale), now)
      .run();

    const result = await ensureCatalogBootstrapped(db, { environment: 'development' });
    expect(result.refreshed).toBe(true);

    const published = await getPublishedCatalog(db, { environment: 'development' });
    expect(countRuntimeReadyWorkers(published.payload)).toBe(
      countRuntimeReadyWorkers(seed),
    );
    expect(
      published.payload.workers.some(
        (w) => w.id === 'researcher.junior.deepseek-v4-flash' && w.runtime_ready === true,
      ),
    ).toBe(true);
  });

  it('dev refreshes same-version published with fewer runtime_ready than seed', async () => {
    const seed = loadSeedCatalog();
    const seedReady = countRuntimeReadyWorkers(seed);
    expect(seedReady).toBeGreaterThan(1);

    // Keep only one ready worker (text-only era) while seed also has document_assembler.
    const staleWorkers = seed.workers.map((w) => {
      if (w.id === 'writer.mid.gemini-3.5-flash-lite') {
        return { ...w, runtime_ready: true };
      }
      const { runtime_ready: _drop, ...rest } = w;
      return rest;
    });
    const stale = { ...seed, workers: staleWorkers };
    expect(countRuntimeReadyWorkers(stale)).toBe(1);
    expect(countRuntimeReadyWorkers(stale)).toBeLessThan(seedReady);

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', seed.catalog_version, JSON.stringify(stale), now)
      .run();

    const result = await ensureCatalogBootstrapped(db, { environment: 'development' });
    expect(result.refreshed).toBe(true);
    const published = await getPublishedCatalog(db, { environment: 'development' });
    expect(countRuntimeReadyWorkers(published.payload)).toBe(seedReady);
    expect(
      published.payload.workers.some(
        (w) => w.id === 'document_assembler.utility.local' && w.runtime_ready === true,
      ),
    ).toBe(true);
  });

  it('production does not overwrite mismatched published catalog', async () => {
    const now = new Date().toISOString();
    const stale = {
      catalog_version: '2026-07-28-gap29-seed',
      workers: [{ id: 'clerk.intern' }],
      crews: [],
      model_routes: {},
      rate_cards: {},
    };
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', stale.catalog_version, JSON.stringify(stale), now)
      .run();

    const result = await ensureCatalogBootstrapped(db, { environment: 'production' });
    expect(result.refreshed).toBe(false);
    expect(result.catalog_version).toBe('2026-07-28-gap29-seed');
  });

  it('production does not overwrite same-version published lacking runtime_ready', async () => {
    const seed = loadSeedCatalog();
    const staleWorkers = seed.workers.map((w) => {
      const { runtime_ready: _drop, ...rest } = w;
      return rest;
    });
    const stale = { ...seed, workers: staleWorkers };
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', seed.catalog_version, JSON.stringify(stale), now)
      .run();

    const result = await ensureCatalogBootstrapped(db, { environment: 'production' });
    expect(result.refreshed).toBe(false);
    expect(countRuntimeReadyWorkers(stale)).toBe(0);
  });
});
