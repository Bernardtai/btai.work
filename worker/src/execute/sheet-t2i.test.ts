import { describe, expect, it } from 'vitest';
import {
  composeDocImageSheetPrompt,
  DOC_IMAGE_SHEET_MAX,
  parseSheetPanelCount,
} from './sheet-t2i';
import { bindExtraArtifactsToWrites } from './step-writes';

describe('parseSheetPanelCount', () => {
  it('defaults to 4 and never exceeds 4', () => {
    expect(parseSheetPanelCount('幫文件畫插圖')).toBe(DOC_IMAGE_SHEET_MAX);
    expect(parseSheetPanelCount('數量 9')).toBe(4);
    expect(parseSheetPanelCount('count: 3')).toBe(3);
    expect(parseSheetPanelCount('數量 1')).toBe(1);
    expect(parseSheetPanelCount('quality sample')).toBe(4);
  });
});

describe('bindExtraArtifactsToWrites', () => {
  it('maps sheet extras onto illus-2..4 instead of aliasing the primary key', () => {
    const bound = bindExtraArtifactsToWrites(
      ['illus-1.png', 'illus-2.png', 'illus-3.png', 'illus-4.png'],
      { artifact_key: 'r2/a.png', mime: 'image/jpeg' },
      [
        { artifact_key: 'r2/b.jpg', mime: 'image/jpeg', label: '圖 2' },
        { artifact_key: 'r2/c.jpg', mime: 'image/jpeg', label: '圖 3' },
        { artifact_key: 'r2/d.jpg', mime: 'image/jpeg', label: '圖 4' },
      ],
    );
    expect(bound.map((b) => b.r2_key)).toEqual(['r2/a.png', 'r2/b.jpg', 'r2/c.jpg', 'r2/d.jpg']);
    expect(new Set(bound.map((b) => b.r2_key)).size).toBe(4);
  });
});

describe('parseSheetPanelCount', () => {
  it('defaults to 4 and never exceeds 4', () => {
    expect(parseSheetPanelCount('幫文件畫插圖')).toBe(DOC_IMAGE_SHEET_MAX);
    expect(parseSheetPanelCount('數量 9')).toBe(4);
    expect(parseSheetPanelCount('count: 3')).toBe(3);
    expect(parseSheetPanelCount('數量 1')).toBe(1);
    expect(parseSheetPanelCount('quality sample')).toBe(4);
  });
});

describe('composeDocImageSheetPrompt', () => {
  it('asks for a square 2x2 sheet with no text/labels', () => {
    const prompt = composeDocImageSheetPrompt(
      `請繪製：
1. 社區咖啡市集封面
2. 攤位特寫
3. 手沖咖啡
4. 週末夜燈`,
      4,
    );
    expect(prompt).toMatch(/1024x1024/);
    expect(prompt).toMatch(/2x2/);
    expect(prompt).toMatch(/No text, numbers/i);
    expect(prompt).toContain('社區咖啡市集封面');
    expect(prompt).toContain('週末夜燈');
    expect(prompt).toContain('top-left');
    expect(prompt).toContain('bottom-right');
  });

  it('marks unused panels as solid white when N<4', () => {
    const prompt = composeDocImageSheetPrompt('1. 封面圖\n2. 內頁場景', 2);
    expect(prompt).toMatch(/solid white empty cell/);
    expect(prompt).toContain('封面圖');
  });
});
