import { describe, expect, it } from 'vitest';
import { emptyBrief, mergeBrief } from './session-brief';
import {
  isFamilyPlaceholderTopic,
  lockGoalsFromText,
} from './lock-goals-from-text';

describe('lockGoalsFromText bilingual token lock', () => {
  it('zh and en research+PDF lock the same goals and format', () => {
    const zh = lockGoalsFromText(emptyBrief(), '幫我做研究並做成 PDF');
    const en = lockGoalsFromText(emptyBrief(), 'create a research and result as pdf');
    expect(zh.goals.document).toBe(true);
    expect(zh.goals.research).toBe(true);
    expect(zh.constraints.format).toBe('pdf');
    expect(zh.deliverables).toContain('pdf');
    expect(en.goals).toEqual(zh.goals);
    expect(en.constraints.format).toBe(zh.constraints.format);
    expect(en.deliverables).toEqual(zh.deliverables);
  });

  it('does not treat family-only sentences as a real topic', () => {
    expect(isFamilyPlaceholderTopic('幫我做研究並做成 PDF')).toBe(true);
    expect(isFamilyPlaceholderTopic('Do the research and make it a PDF')).toBe(true);
    expect(isFamilyPlaceholderTopic('把我的圖改成 16:9 jpg')).toBe(true);
    expect(isFamilyPlaceholderTopic('Taipei EV charging')).toBe(false);
    const locked = lockGoalsFromText(
      { ...emptyBrief(), content_topic: '幫我做研究並做成 PDF' },
      '幫我做研究並做成 PDF',
    );
    expect(locked.content_topic).toBeNull();
  });

  it('glm cannot unset document once server locked', () => {
    const locked = lockGoalsFromText(emptyBrief(), '幫我做研究並做成 PDF');
    const patched = mergeBrief(locked, {
      goals: { ...locked.goals, document: false },
      deliverable: 'markdown',
      deliverables: ['markdown'],
      constraints: { format: 'markdown' },
    });
    expect(patched.goals.document).toBe(true);
    expect(patched.deliverables).toContain('pdf');
    expect(patched.constraints.format).toBe('pdf');
  });

  it('locks crop/convert 16:9 jpg without inventing research', () => {
    const zh = lockGoalsFromText(emptyBrief(), '把我的圖改成 16:9 jpg', {
      ready_image: true,
    });
    const en = lockGoalsFromText(emptyBrief(), 'Convert my image to 16:9 jpg', {
      ready_image: true,
    });
    expect(zh.goals.transform).toBe(true);
    expect(zh.goals.image).toBe(true);
    expect(zh.goals.research).toBe(false);
    expect(zh.goals.document).toBe(false);
    expect(zh.constraints.aspect).toBe('16:9');
    expect(zh.constraints.format).toBe('jpeg');
    expect(en.goals).toEqual(zh.goals);
    expect(en.constraints.aspect).toBe(zh.constraints.aspect);
    expect(en.constraints.format).toBe(zh.constraints.format);
  });
});
