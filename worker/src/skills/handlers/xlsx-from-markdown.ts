/**
 * Minimal Workers-compatible XLSX (OOXML ZIP, store-only) from Markdown tables / lines.
 * No SheetJS — hand-built sharedStrings + single sheet.
 */

import type { DocumentManifest } from '../document-manifest';
import { encodeUtf8, zipStore } from './ooxml-zip';

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colName(index: number): string {
  let n = index;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

/** Parse markdown into rows: pipe tables preferred; else non-empty lines as single-column. */
export function markdownToSheetRows(markdown: string, title: string): string[][] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const rows: string[][] = [[title]];
  let inTable = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\|/.test(line)) {
      if (/^\|?\s*:?-{2,}/.test(line.replace(/\|/g, '|'))) continue; // separator
      const cells = line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim().replace(/[*_`]/g, ''));
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
        inTable = true;
      }
      continue;
    }
    if (inTable) inTable = false;
    if (/^#{1,3}\s+/.test(line)) {
      rows.push([line.replace(/^#{1,3}\s+/, '').replace(/[*_`]/g, '').trim()]);
    } else {
      rows.push([line.replace(/[*_`]/g, '').trim()]);
    }
  }
  return rows.length > 1 ? rows : [[title], ['(empty)']];
}

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function assembleMarkdownToXlsx(manifest: DocumentManifest): Uint8Array {
  const rows = markdownToSheetRows(manifest.markdown, manifest.title || 'Sheet');
  const shared: string[] = [];
  const indexOf = (s: string) => {
    let i = shared.indexOf(s);
    if (i < 0) {
      shared.push(s);
      i = shared.length - 1;
    }
    return i;
  };

  const sheetRowsXml: string[] = [];
  rows.forEach((row, rIdx) => {
    const cells = row.map((cell, cIdx) => {
      const si = indexOf(cell.slice(0, 32_000));
      const ref = `${colName(cIdx)}${rIdx + 1}`;
      return `<c r="${ref}" t="s"><v>${si}</v></c>`;
    });
    sheetRowsXml.push(`<row r="${rIdx + 1}">${cells.join('')}</row>`);
  });

  const sharedXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">
${shared.map((s) => `<si><t>${xmlEscape(s)}</t></si>`).join('\n')}
</sst>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${sheetRowsXml.join('\n    ')}
  </sheetData>
</worksheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sheet1" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;

  return zipStore([
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypes) },
    { name: '_rels/.rels', data: encodeUtf8(rootRels) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRels) },
    { name: 'xl/worksheets/sheet1.xml', data: encodeUtf8(sheetXml) },
    { name: 'xl/sharedStrings.xml', data: encodeUtf8(sharedXml) },
  ]);
}
