import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_MARKETS_CREW_ORDER,
  filterExecutableOfficialCrews,
  formatIoLabel,
  isScaffoldPreview,
  pickLocalized,
  resolveCrewDescription,
  sortMarketsCrews,
} from './marketsCrews';

describe('marketsCrews helpers', () => {
  it('locks OFFICIAL_MARKETS_CREW_ORDER to 12 ids matching featured_rank 1..12', () => {
    expect(OFFICIAL_MARKETS_CREW_ORDER).toHaveLength(12);
    expect([...OFFICIAL_MARKETS_CREW_ORDER]).toEqual([
      'official.structured-pdf-studio',
      'official.idea-to-video-concept',
      'official.social-post-pack',
      'official.qa-polished-brief-pack',
      'official.brand-visual-draft',
      'official.photo-restyle-size-pack',
      'official.mobile-wallpaper-outpaint',
      'official.structured-illustrated-pdf',
      'official.research-brief',
      'official.document-intelligence',
      'official.short-video-mux',
      'official.snow-scene-short',
    ]);
  });

  it('sorts by featured_rank then official order', () => {
    const sorted = sortMarketsCrews([
      { id: 'official.snow-scene-short', featured_rank: 12 },
      { id: 'official.idea-to-video-concept', featured_rank: 2 },
      { id: 'official.social-post-pack', featured_rank: 3 },
      { id: 'official.qa-polished-brief-pack', featured_rank: 4 },
      { id: 'official.brand-visual-draft', featured_rank: 5 },
      { id: 'official.photo-restyle-size-pack', featured_rank: 6 },
      { id: 'official.mobile-wallpaper-outpaint', featured_rank: 7 },
      { id: 'official.structured-illustrated-pdf', featured_rank: 8 },
      { id: 'official.research-brief', featured_rank: 9 },
      { id: 'official.document-intelligence', featured_rank: 10 },
      { id: 'official.short-video-mux', featured_rank: 11 },
      { id: 'official.structured-pdf-studio', featured_rank: 1 },
    ]);
    expect(sorted.map((c) => c.id)).toEqual([...OFFICIAL_MARKETS_CREW_ORDER]);
  });

  it('filters to executable official only', () => {
    const crews = filterExecutableOfficialCrews([
      { id: 'official.snow-scene-short', title: 'Snow', executable: true, official: true },
      { id: 'official.structured-pdf-studio', title: 'Proposal', executable: true, official: true },
      { id: 'official.research-brief', title: 'Honest Knowledge Brief', executable: true, official: true },
      { id: 'user.crew', title: 'Mine', executable: true, official: false },
      { id: 'official.blocked', title: 'Blocked', executable: false, official: true },
    ]);
    expect(crews.map((c) => c.id).sort()).toEqual([
      'official.research-brief',
      'official.snow-scene-short',
      'official.structured-pdf-studio',
    ]);
  });

  it('formats IO labels and scaffold detection', () => {
    expect(
      formatIoLabel(
        'en',
        {
          id: 'x',
          title: 'x',
          executable: true,
          input_label: { en: 'Photo' },
          output_label: { en: 'MP4' },
        },
        '→',
      ),
    ).toBe('Photo → MP4');
    expect(isScaffoldPreview({ kind: 'video', is_scaffold: true })).toBe(true);
    expect(isScaffoldPreview({ kind: 'image', is_scaffold: false, url: '/a.webp' })).toBe(false);
    expect(pickLocalized('zh-TW', { en: 'A', 'zh-TW': '甲' })).toBe('甲');
  });

  it('resolves description_i18n and does not crash on LocalizedCopy description', () => {
    expect(
      resolveCrewDescription(
        'zh-TW',
        {
          id: 'official.structured-pdf-studio',
          title: '提案',
          executable: true,
          description_i18n: {
            en: 'DOCX proposal',
            'zh-TW': '可編輯提案',
          },
        },
      ),
    ).toBe('可編輯提案');

    expect(
      resolveCrewDescription(
        'en',
        {
          id: 'official.structured-pdf-studio',
          title: '提案',
          executable: true,
          description: {
            en: 'Editable DOCX proposal',
            'zh-TW': '可編輯提案',
          },
        },
      ),
    ).toBe('Editable DOCX proposal');

    expect(
      resolveCrewDescription(
        'en',
        {
          id: 'x',
          title: 'x',
          executable: true,
          description: '  plain string  ',
        },
      ),
    ).toBe('plain string');
  });
});
