import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveCatalogCrews } from './catalogCrews';

const getCrews = vi.fn();

vi.mock('./api', () => ({
  api: {
    getCrews: (...args: unknown[]) => getCrews(...args),
  },
}));

describe('resolveCatalogCrews', () => {
  beforeEach(() => {
    getCrews.mockReset();
  });

  it('prefers bootstrap crews when present', async () => {
    const result = await resolveCatalogCrews({
      bootstrap: {
        catalog_version: 'pub-v1',
        crews: [{ id: 'official.snow-scene-short', title: 'Snow', executable: true }],
      },
    });

    expect(result.source).toBe('bootstrap');
    expect(result.catalog_version).toBe('pub-v1');
    expect(getCrews).not.toHaveBeenCalled();
  });

  it('falls back to getCrews when bootstrap has no crews', async () => {
    getCrews.mockResolvedValue({
      catalog_version: 'pub-v1',
      crews: [{ id: 'official.snow-scene-short', title: 'Snow', executable: true }],
    });

    const result = await resolveCatalogCrews({
      bootstrap: { catalog_version: 'pub-v1', crews: [] },
    });

    expect(result.source).toBe('crews');
    expect(result.crews).toHaveLength(1);
    expect(getCrews).toHaveBeenCalledOnce();
  });

  it('re-bootstraps on catalog_version mismatch instead of mixing', async () => {
    getCrews.mockResolvedValue({
      catalog_version: 'pub-v2',
      crews: [{ id: 'from-crews', title: 'Crews', executable: true }],
    });
    const rebootstrap = vi.fn().mockResolvedValue({
      catalog_version: 'pub-v2',
      crews: [{ id: 'from-bootstrap', title: 'Bootstrap', executable: true }],
    });

    const result = await resolveCatalogCrews({
      bootstrap: { catalog_version: 'pub-v1', crews: [] },
      rebootstrap,
    });

    expect(rebootstrap).toHaveBeenCalledOnce();
    expect(result.source).toBe('bootstrap');
    expect(result.crews[0]?.id).toBe('from-bootstrap');
    expect(result.catalog_version).toBe('pub-v2');
  });

  it('uses getCrews alone when mismatch and rebootstrap yields no crews', async () => {
    getCrews.mockResolvedValue({
      catalog_version: 'pub-v2',
      crews: [{ id: 'from-crews', title: 'Crews', executable: true }],
    });

    const result = await resolveCatalogCrews({
      bootstrap: { catalog_version: 'pub-v1', crews: [] },
      rebootstrap: async () => ({ catalog_version: 'pub-v2', crews: [] }),
    });

    expect(result.source).toBe('crews');
    expect(result.catalog_version).toBe('pub-v2');
    expect(result.crews[0]?.id).toBe('from-crews');
  });
});
