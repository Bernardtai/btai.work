/**
 * Unit tests: asset ownership normalize / merge / legacy scrape.
 */
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_CHAT_MIMES,
  AssetOwnershipError,
  initialAvailableFromAssetIds,
  inputArtifactsFromAssets,
  legacyScrapeAssetIdsFromText,
  mergeAssetIds,
  normalizeAssetIds,
  parseAssetIdsJson,
  serializeAssetIdsJson,
} from './ownership';

describe('asset ownership helpers', () => {
  it('normalizes and caps asset ids', () => {
    expect(normalizeAssetIds(['  asset_abcdef12  ', 'asset_abcdef12'])).toEqual([
      'asset_abcdef12',
    ]);
    expect(() => normalizeAssetIds('x')).toThrow(AssetOwnershipError);
    expect(() => normalizeAssetIds(['bad id!'])).toThrow(/Invalid asset id/);
  });

  it('serializes / parses JSON column', () => {
    expect(serializeAssetIdsJson([])).toBeNull();
    const json = serializeAssetIdsJson(['asset_abcdef12']);
    expect(parseAssetIdsJson(json)).toEqual(['asset_abcdef12']);
    expect(parseAssetIdsJson(null)).toEqual([]);
    expect(parseAssetIdsJson('{broken')).toEqual([]);
  });

  it('merges lists without duplicates', () => {
    expect(mergeAssetIds(['a_12345678'], ['a_12345678', 'b_12345678'])).toEqual([
      'a_12345678',
      'b_12345678',
    ]);
  });

  it('builds input_artifacts without putting ids into prompts', () => {
    const arts = inputArtifactsFromAssets([
      { id: 'asset_abcdef12', mime_type: 'image/jpeg', byte_size: 10, status: 'ready' },
    ]);
    expect(arts[0]).toMatchObject({
      kind: 'asset',
      asset_id: 'asset_abcdef12',
      mime: 'image/jpeg',
      role: 'source_image',
    });
  });

  it('legacy scrape is dual-read only and drops short tokens', () => {
    expect(legacyScrapeAssetIdsFromText('see asset:abc_123456 and asset:abc_123456')).toEqual([
      'abc_123456',
    ]);
    expect(legacyScrapeAssetIdsFromText('legacy asset:a1 ignored')).toEqual([]);
  });

  it('builds PlanVerifier initialAvailable seeds without prompt scrape', () => {
    expect(initialAvailableFromAssetIds(['asset_abcdef12'])).toEqual([
      'user_input',
      'asset:asset_abcdef12',
    ]);
    expect(initialAvailableFromAssetIds([])).toEqual(['user_input']);
  });

  it('chat ownership allowlist includes documents + webp', () => {
    expect(ALLOWED_CHAT_MIMES.has('application/pdf')).toBe(true);
    expect(ALLOWED_CHAT_MIMES.has('image/webp')).toBe(true);
    expect(
      ALLOWED_CHAT_MIMES.has(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    ).toBe(true);
    expect(
      ALLOWED_CHAT_MIMES.has(
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ),
    ).toBe(true);
  });
});
