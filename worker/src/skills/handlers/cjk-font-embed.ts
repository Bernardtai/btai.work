/**
 * Embedded Noto Sans CJK TC subset (CIDFontType0 + FontFile3 /OpenType).
 * Replaces name-only MSung-Light, which renders as tofu without Adobe Asian fonts.
 */

import {
  CJK_ASCENT,
  CJK_BBOX,
  CJK_CID_ADVANCE,
  CJK_CID_TO_GID,
  CJK_DESCENT,
  CJK_FONT_FLATE_B64,
  CJK_FONT_LENGTH1,
  CJK_UNICODE_TO_CID,
  CJK_UPEM,
} from './cjk-font-data';

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function cjkCidHex(text: string): string {
  let hex = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const cid = CJK_UNICODE_TO_CID[cp.toString(16).toUpperCase().padStart(4, '0')] ?? 0;
    hex += cid.toString(16).toUpperCase().padStart(4, '0');
  }
  return hex;
}

function cidToGidMap(): Uint8Array {
  let maxCid = 0;
  for (const k of Object.keys(CJK_CID_TO_GID)) {
    const cid = Number(k);
    if (cid > maxCid) maxCid = cid;
  }
  const out = new Uint8Array((maxCid + 1) * 2);
  for (const [k, gid] of Object.entries(CJK_CID_TO_GID)) {
    const cid = Number(k);
    out[cid * 2] = (gid >> 8) & 0xff;
    out[cid * 2 + 1] = gid & 0xff;
  }
  return out;
}

function widthArray(): string {
  const items = Object.entries(CJK_CID_ADVANCE)
    .map(([cid, adv]) => [Number(cid), Math.round((adv * 1000) / CJK_UPEM)] as const)
    .sort((a, b) => a[0] - b[0]);
  return `[ ${items.map(([cid, w]) => `${cid} [${w}]`).join(' ')} ]`;
}

function toUnicodeCmap(): string {
  const pairs: string[] = [];
  for (const [uni, cid] of Object.entries(CJK_UNICODE_TO_CID)) {
    pairs.push(`<${cid.toString(16).toUpperCase().padStart(4, '0')}> <${uni}>`);
  }
  const chunks: string[] = [];
  for (let i = 0; i < pairs.length; i += 100) {
    const slice = pairs.slice(i, i + 100);
    chunks.push(`${slice.length} beginbfchar\n${slice.join('\n')}\nendbfchar`);
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...chunks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

export type EmbeddedCjkRefs = {
  type0Id: number;
  streamObjNums: number[];
  streamBytes: Record<number, Uint8Array>;
};

export function registerEmbeddedCjkFont(add: (body: string) => number): EmbeddedCjkRefs {
  const fontFlate = b64ToBytes(CJK_FONT_FLATE_B64);
  const gidMap = cidToGidMap();
  const tu = toUnicodeCmap();
  const streamBytes: Record<number, Uint8Array> = {};
  const streamObjNums: number[] = [];

  const tuId = add(`<< /Length ${tu.length} >>\nstream\n${tu}\nendstream`);
  const fileId = add(
    `<< /Length ${fontFlate.byteLength} /Length1 ${CJK_FONT_LENGTH1} /Filter /FlateDecode /Subtype /OpenType >>\nstream\n`,
  );
  streamBytes[fileId] = fontFlate;
  streamObjNums.push(fileId);

  const mapId = add(`<< /Length ${gidMap.byteLength} >>\nstream\n`);
  streamBytes[mapId] = gidMap;
  streamObjNums.push(mapId);

  const descId = add(
    `<< /Type /FontDescriptor /FontName /NotoSansTC /Flags 4 ` +
      `/FontBBox [${CJK_BBOX.join(' ')}] /ItalicAngle 0 /Ascent ${CJK_ASCENT} ` +
      `/Descent ${CJK_DESCENT} /CapHeight ${CJK_ASCENT} /StemV 80 /FontFile3 ${fileId} 0 R >>`,
  );
  const cidId = add(
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /NotoSansTC ` +
      `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
      `/FontDescriptor ${descId} 0 R /DW 1000 /W ${widthArray()} /CIDToGIDMap ${mapId} 0 R >>`,
  );
  const type0Id = add(
    `<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansTC /Encoding /Identity-H ` +
      `/DescendantFonts [${cidId} 0 R] /ToUnicode ${tuId} 0 R >>`,
  );
  return { type0Id, streamObjNums, streamBytes };
}
