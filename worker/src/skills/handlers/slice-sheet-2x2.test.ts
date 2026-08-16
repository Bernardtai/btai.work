import { describe, expect, it } from 'vitest';
import { encodePngRgba, decodePngRgba } from './png-fit';
import {
  cropSheet2x2Rgba,
  isMostlyWhiteRgba,
  selectRealSheetPanels,
  sliceSheet2x2,
  sliceSheet2x2Detailed,
} from './slice-sheet-2x2';

const COLORS: Array<[number, number, number]> = [
  [220, 40, 40],
  [40, 180, 60],
  [40, 80, 220],
  [230, 160, 20],
];

async function paintSheet(
  size: number,
  colors: Array<[number, number, number] | 'white'>,
  gutter = 0,
): Promise<Uint8Array> {
  const rgba = new Uint8Array(size * size * 4);
  const cell = Math.floor((size - gutter) / 2);
  const origins: Array<[number, number]> = [
    [0, 0],
    [cell + gutter, 0],
    [0, cell + gutter],
    [cell + gutter, cell + gutter],
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      rgba[i] = 255;
      rgba[i + 1] = 255;
      rgba[i + 2] = 255;
      rgba[i + 3] = 255;
    }
  }
  for (let p = 0; p < 4; p++) {
    const color = colors[p] ?? 'white';
    const rgb = color === 'white' ? ([255, 255, 255] as [number, number, number]) : color;
    const [x0, y0] = origins[p]!;
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const i = ((y0 + y) * size + (x0 + x)) * 4;
        rgba[i] = rgb[0];
        rgba[i + 1] = rgb[1];
        rgba[i + 2] = rgb[2];
        rgba[i + 3] = 255;
      }
    }
  }
  return encodePngRgba({ width: size, height: size, rgba });
}

describe('sliceSheet2x2', () => {
  it('crops a 1024 square into four 512 panels', async () => {
    const sheet = await paintSheet(1024, COLORS);
    const crops = await sliceSheet2x2(sheet);
    expect(crops).toHaveLength(4);
    for (const crop of crops) {
      const img = await decodePngRgba(crop);
      expect(img.width).toBe(512);
      expect(img.height).toBe(512);
    }
    const tl = await decodePngRgba(crops[0]!);
    expect(tl.rgba[0]).toBe(220);
    expect(tl.rgba[1]).toBe(40);
    const br = await decodePngRgba(crops[3]!);
    expect(br.rgba[0]).toBe(230);
    expect(br.rgba[2]).toBe(20);
  });

  it('honors an optional gutter', async () => {
    const sheet = await paintSheet(1024, COLORS, 8);
    const crops = await sliceSheet2x2(sheet, { gutter: 8 });
    expect(crops).toHaveLength(4);
    const img = await decodePngRgba(crops[0]!);
    expect(img.width).toBe(508);
    expect(img.height).toBe(508);
  });

  it('rejects non-square sheets', async () => {
    const rgba = new Uint8Array(64 * 32 * 4).fill(200);
    const png = await encodePngRgba({ width: 64, height: 32, rgba });
    await expect(sliceSheet2x2(png)).rejects.toThrow(/SHEET_NOT_SQUARE/);
  });

  it('drops white empty cells and keeps real panels', async () => {
    const sheet = await paintSheet(256, [COLORS[0]!, COLORS[1]!, 'white', 'white']);
    const detailed = await sliceSheet2x2Detailed(sheet);
    expect(detailed.filter((p) => p.mostly_white)).toHaveLength(2);
    const real = selectRealSheetPanels(detailed, 4);
    expect(real).toHaveLength(2);
    expect(isMostlyWhiteRgba(await decodePngRgba(real[0]!.bytes))).toBe(false);
  });

  it('cropSheet2x2Rgba returns four cells without encoding PNG', async () => {
    const sheet = await paintSheet(256, COLORS);
    const decoded = await decodePngRgba(sheet);
    const crops = cropSheet2x2Rgba(decoded);
    expect(crops).toHaveLength(4);
    expect(crops[0]!.rgba.width).toBe(128);
    expect(crops[0]!.rgba.rgba[0]).toBe(220);
  });
});
