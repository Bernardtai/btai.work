import { describe, expect, it } from 'vitest';
import { resolveCrewRunInputMode } from './crewRunInput';

/** All Markets-executable official crew ids (featured_rank order). */
const ALL_12 = [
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
] as const;

describe('resolveCrewRunInputMode', () => {
  it('covers all 12 Markets crews with an explicit purpose', () => {
    const byId = Object.fromEntries(
      ALL_12.map((id) => [id, resolveCrewRunInputMode(id).purpose]),
    );
    expect(byId).toEqual({
      'official.structured-pdf-studio': 'text_brief',
      'official.idea-to-video-concept': 'text_brief',
      'official.social-post-pack': 'text_brief',
      'official.qa-polished-brief-pack': 'text_brief',
      'official.brand-visual-draft': 'text_brief',
      'official.photo-restyle-size-pack': 'image_edit',
      'official.mobile-wallpaper-outpaint': 'text_brief',
      'official.structured-illustrated-pdf': 'text_brief',
      'official.research-brief': 'text_brief',
      'official.document-intelligence': 'document_upload',
      'official.short-video-mux': 'video_audio_mux',
      'official.snow-scene-short': 'snow_photo',
    });
  });

  it('uses text brief for idea-to-video (not snow photo)', () => {
    const mode = resolveCrewRunInputMode('official.idea-to-video-concept');
    expect(mode.needsImage).toBe(false);
    expect(mode.needsText).toBe(true);
    expect(mode.purpose).toBe('text_brief');
    expect(mode.accept).toMatch(/markdown|plain|\.md/i);
  });

  it('uses text brief for proposal / social / qa / brand / illustrated / knowledge / wallpaper', () => {
    for (const id of [
      'official.structured-pdf-studio',
      'official.social-post-pack',
      'official.qa-polished-brief-pack',
      'official.brand-visual-draft',
      'official.structured-illustrated-pdf',
      'official.research-brief',
      'official.mobile-wallpaper-outpaint',
    ]) {
      const mode = resolveCrewRunInputMode(id);
      expect(mode.needsImage).toBe(false);
      expect(mode.needsText).toBe(true);
      expect(mode.purpose).toBe('text_brief');
    }
  });

  it('uses document upload for document-intelligence', () => {
    const mode = resolveCrewRunInputMode('official.document-intelligence');
    expect(mode.purpose).toBe('document_upload');
    expect(mode.needsDocument).toBe(true);
    expect(mode.needsImage).toBe(false);
    expect(mode.needsText).toBe(false);
    expect(mode.accept).toMatch(/pdf|docx/i);
  });

  it('requires image for snow photo', () => {
    const mode = resolveCrewRunInputMode('official.snow-scene-short');
    expect(mode.needsImage).toBe(true);
    expect(mode.purpose).toBe('snow_photo');
  });

  it('uses image_edit for photo restyle (not snow_photo label)', () => {
    const mode = resolveCrewRunInputMode('official.photo-restyle-size-pack');
    expect(mode.needsImage).toBe(true);
    expect(mode.purpose).toBe('image_edit');
  });

  it('uses video + optional audio for short-video-mux (not snow photo / text brief)', () => {
    const mode = resolveCrewRunInputMode('official.short-video-mux');
    expect(mode.purpose).toBe('video_audio_mux');
    expect(mode.needsVideo).toBe(true);
    expect(mode.needsImage).toBe(false);
    expect(mode.needsText).toBe(false);
    expect(mode.accept).toMatch(/video\/mp4|\.mp4/i);
    expect(mode.acceptAudio).toMatch(/audio|mp3/i);
  });

  it('fails closed on unknown crew id (no snow_photo fallback)', () => {
    expect(() => resolveCrewRunInputMode('official.unknown-not-in-map')).toThrow(/fail closed|Unknown/i);
    expect(() => resolveCrewRunInputMode('something-else')).toThrow(/fail closed|Unknown/i);
  });
});
