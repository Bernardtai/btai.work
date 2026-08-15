import { describe, expect, it } from 'vitest';
import { ILLUSTRATED_PDF_LOOP_N, parseT2iImageCount, t2iChapterSlices } from './dispatch';

describe('parseT2iImageCount', () => {
  it('returns 1 for standalone T2I without count hint', () => {
    expect(parseT2iImageCount('A beautiful sunset', false)).toBe(1);
  });

  it('returns ILLUSTRATED_PDF_LOOP_N (2) for illustrated doc without count hint (default)', () => {
    expect(parseT2iImageCount('A beautiful sunset for my PDF', true)).toBe(ILLUSTRATED_PDF_LOOP_N);
    expect(ILLUSTRATED_PDF_LOOP_N).toBe(2);
  });

  it('parses explicit 數量 2 for illustrated doc', () => {
    expect(parseT2iImageCount('請產生插圖，數量 2', true)).toBe(2);
    expect(parseT2iImageCount('count: 2', true)).toBe(2);
  });

  it('parses explicit count: N for standalone T2I', () => {
    expect(parseT2iImageCount('Generate images count: 3', false)).toBe(3);
    expect(parseT2iImageCount('Generate images count 2', false)).toBe(2);
  });

  it('caps illustrated doc at ILLUSTRATED_PDF_LOOP_N (2) even if STEP says higher', () => {
    // If STEP wrongly says 数量 5 from old parser, still use 2 for illustrated docs
    expect(parseT2iImageCount('数量 5', true)).toBe(2);
    expect(parseT2iImageCount('數量 3', true)).toBe(2);
    expect(parseT2iImageCount('count: 4', true)).toBe(2);
  });

  it('scale patterns like "3–5 張圖" do not affect illustrated doc (always 2)', () => {
    // Scale patterns are descriptions, not N-loop directives
    expect(parseT2iImageCount('請產生 2–3 張圖', true)).toBe(2);
    expect(parseT2iImageCount('Generate 3-5 images', true)).toBe(2);
    expect(parseT2iImageCount('需要 2~3 張插圖', true)).toBe(2);
  });

  it('minimum is 1', () => {
    expect(parseT2iImageCount('數量 0', true)).toBe(1);
    expect(parseT2iImageCount('count: 0', false)).toBe(1);
  });

  it('non-illustrated T2I with explicit 數量 1 stays 1', () => {
    expect(parseT2iImageCount('數量 1', false)).toBe(1);
    expect(parseT2iImageCount('count: 1', false)).toBe(1);
  });

  it('scale "精简版（5-10页）" does not cause N=5 for illustrated doc', () => {
    // This was the bug: page count leaked into image count
    expect(parseT2iImageCount('精简版（5-10页）', true)).toBe(2);
    expect(parseT2iImageCount('精簡版（5–10 頁）', true)).toBe(2);
  });

  it('scale "約 1500–2500 字／3–5 張圖" defaults to 2 for illustrated doc', () => {
    // Even with image count in scale, illustrated doc uses fixed N=2
    expect(parseT2iImageCount('中（約 1500–2500 字／3–5 張圖）', true)).toBe(2);
    expect(parseT2iImageCount('約 2000 字／2-3 張圖', true)).toBe(2);
  });

  it('designer STEP with 插畫風 and no 數量 defaults to 2', () => {
    expect(parseT2iImageCount('使用插畫風格繪製', true)).toBe(2);
    expect(parseT2iImageCount('cinematic style', true)).toBe(2);
    expect(parseT2iImageCount('清晰寫實風格', true)).toBe(2);
  });

  it('quality sample → 5 for illustrated doc', () => {
    expect(parseT2iImageCount('品質樣本 test', true)).toBe(5);
    expect(parseT2iImageCount('quality sample run', true)).toBe(5);
  });

  it('slice prompts do not contain 數量/count digits', () => {
    const prompts = t2iChapterSlices('Generate images 數量 3', 3);
    for (const p of prompts) {
      expect(p).not.toMatch(/數量\s*3/);
      expect(p).not.toMatch(/数量\s*3/);
    }
  });
});

describe('t2iChapterSlices', () => {
  it('returns single prompt for n=1', () => {
    const prompts = t2iChapterSlices('A beautiful sunset', 1);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toBe('A beautiful sunset');
  });

  it('generates N distinct prompts with view labels for generic prompt', () => {
    const prompts = t2iChapterSlices('A beautiful sunset', 3);
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain('[Image 1 of 3');
    expect(prompts[1]).toContain('[Image 2 of 3');
    expect(prompts[2]).toContain('[Image 3 of 3');
    // Each should have the base prompt
    for (const p of prompts) {
      expect(p).toContain('A beautiful sunset');
    }
  });

  it('generates Chinese labels for Chinese prompts', () => {
    const prompts = t2iChapterSlices('美麗的日落', 2);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('總覽');
    expect(prompts[1]).toContain('細節');
  });

  it('strips count hints from subdivided prompts', () => {
    const prompts = t2iChapterSlices('A sunset 數量 3 in the sky', 2);
    expect(prompts).toHaveLength(2);
    // The count hint should be removed
    expect(prompts[0]).not.toMatch(/數量\s*3/);
  });

  it('splits by numbered items when present', () => {
    const prompt = `請繪製以下插圖：
1. 城市天際線
2. 公園綠地
3. 街道咖啡店`;
    const prompts = t2iChapterSlices(prompt, 3);
    expect(prompts).toHaveLength(3);
    // Each chunk should be a separate section
    expect(prompts[0]).toContain('城市天際線');
    expect(prompts[1]).toContain('公園綠地');
    expect(prompts[2]).toContain('街道咖啡店');
  });

  it('splits by section markers (###) when present', () => {
    const prompt = `### Scene 1
A dramatic sunrise over mountains

### Scene 2
A peaceful lake at noon

### Scene 3
A fiery sunset`;
    const prompts = t2iChapterSlices(prompt, 3);
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain('Scene 1');
    expect(prompts[1]).toContain('Scene 2');
    expect(prompts[2]).toContain('Scene 3');
  });

  it('handles 第N章 markers', () => {
    const prompt = `第一章 早晨
描述早晨的景色

第二章 中午
描述中午的景色`;
    const prompts = t2iChapterSlices(prompt, 2);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('第一章');
    expect(prompts[1]).toContain('第二章');
  });
});

describe('one-image-per-call rule', () => {
  it('each prompt should generate exactly one image', () => {
    const basePrompt = 'Generate images 數量 3';
    const prompts = t2iChapterSlices(basePrompt, 3);
    
    // Each prompt should NOT contain instructions for multiple images
    for (const p of prompts) {
      // Should not say "2 images", "3 張", etc.
      expect(p).not.toMatch(/(?:^|\s)2\s*(?:images?|張|张)/i);
      expect(p).not.toMatch(/(?:^|\s)3\s*(?:images?|張|张)/i);
      // Should have its own [Image X of N] marker
      expect(p).toMatch(/\[Image \d+ of \d+/);
    }
  });
});
