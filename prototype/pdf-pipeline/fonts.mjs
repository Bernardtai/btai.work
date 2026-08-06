import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = resolve(__dirname, 'fonts');

/** macOS system CJK fonts (prototype — not bundled in repo) */
const SYSTEM_CANDIDATES = [
  {
    path: '/System/Library/Fonts/STHeiti Medium.ttc',
    family: 'HeitiTC',
    postScript: 'STHeitiTC-Medium',
  },
  {
    path: '/System/Library/Fonts/Supplemental/Songti.ttc',
    family: 'SongtiTC',
    postScript: 'STSongti-SC-Regular',
  },
  {
    path: '/Library/Fonts/Arial Unicode.ttf',
    family: 'ArialUnicode',
    postScript: 'ArialUnicodeMS',
  },
];

/**
 * Resolve embeddable CJK font for pdfkit.
 * Prefers bundled Noto under fonts/, else macOS system fonts.
 */
export function resolveCjkFont() {
  const bundled = [
    resolve(FONTS_DIR, 'NotoSansTC-Regular.otf'),
    resolve(FONTS_DIR, 'NotoSansSC-Regular.otf'),
    resolve(FONTS_DIR, 'NotoSansCJKtc-Regular.otf'),
  ];
  for (const p of bundled) {
    if (existsSync(p)) {
      return { path: p, family: 'NotoCJK', source: 'bundled' };
    }
  }

  for (const c of SYSTEM_CANDIDATES) {
    if (existsSync(c.path)) {
      return { path: c.path, family: c.family, postScript: c.postScript, source: 'system' };
    }
  }

  throw new Error(
    'No CJK font found. Install PingFang/STHeiti on macOS or add Noto Sans TC to prototype/pdf-pipeline/fonts/',
  );
}

export function registerCjkFont(doc) {
  const font = resolveCjkFont();
  if (font.postScript) {
    doc.registerFont(font.family, font.path, font.postScript);
  } else {
    doc.registerFont(font.family, font.path);
  }
  return font;
}
