import { describe, expect, it } from 'vitest';
import { getCrewDetailCopy, getCrewPreviewSlides } from './crewMarketing';

describe('crewMarketing previews', () => {
  it('uses catalog scaffolds without inventing live sample URLs', () => {
    const slides = getCrewPreviewSlides('en', {
      id: 'official.snow-scene-short',
      title: 'Snow',
      executable: true,
      samples: [{ kind: 'image', is_scaffold: true, alt: { en: 'Scaffold poster' } }],
    });
    expect(slides).toHaveLength(1);
    expect(slides[0]?.is_scaffold).toBe(true);
    expect(slides[0]?.url).toBeUndefined();
    expect(slides[0]?.label).toBe('Scaffold poster');
  });

  it('returns honest snow / proposal / idea copy keys', () => {
    expect(getCrewDetailCopy('en', 'official.snow-scene-short').description).toMatch(
      /do not guarantee face lock/i,
    );
    expect(getCrewDetailCopy('en', 'official.structured-pdf-studio').description).toMatch(
      /editable/i,
    );
    expect(getCrewDetailCopy('en', 'official.structured-pdf-studio').description).toMatch(
      /not yet included|DOCX is the deliverable/i,
    );
    expect(getCrewDetailCopy('en', 'official.idea-to-video-concept').description).toMatch(
      /not pure text-to-video/i,
    );
    expect(getCrewDetailCopy('en', 'official.idea-to-video-concept').description).toMatch(
      /silent preview|BGM mux deferred/i,
    );
  });
});
