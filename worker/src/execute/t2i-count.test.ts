import { describe, expect, it } from 'vitest';
import { parseT2iImageCount } from './dispatch';

describe('parseT2iImageCount', () => {
  it('reads 数量 / 3–5 張 / scale buckets', () => {
    expect(parseT2iImageCount('构图：信息图友好；数量 5；比例约 4:3', false)).toBe(5);
    expect(parseT2iImageCount('構圖：數量 2；比例約 4:3', true)).toBe(2);
    expect(parseT2iImageCount('Scale: 中（約 1500–2500 字／3–5 張圖）', true)).toBe(4);
    expect(parseT2iImageCount('短（約 800 字／2–3 張圖）', true)).toBe(4);
    expect(parseT2iImageCount('較長（3000+ 字／6–10 張圖）', true)).toBe(4);
    expect(parseT2iImageCount('a single wallpaper, 9:16', false)).toBe(1);
  });
});
