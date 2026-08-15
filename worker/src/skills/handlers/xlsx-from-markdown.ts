/**
 * Minimal Workers-compatible XLSX (OOXML ZIP, store-only) from shared document blocks.
 * Each markdown table → its own sheet; narrative → Notes sheet.
 */

import type { DocumentManifest } from '../document-manifest';
import { parseMarkdownToBlocks } from '../document-blocks';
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

function sheetNameSafe(name: string, used: Set<string>): string {
  let base = name.replace(/[\\/*?:\[\]]/g, '').slice(0, 28).trim() || 'Sheet';
  let candidate = base;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 25)}_${i}`;
    i += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/** @deprecated Prefer assembleMarkdownToXlsx; kept for tests. */
export function markdownToSheetRows(markdown: string, title: string): string[][] {
  const blocks = parseMarkdownToBlocks(markdown);
  const rows: string[][] = [[title]];
  for (const b of blocks) {
    if (b.kind === 'table') {
      rows.push(b.headers);
      for (const r of b.rows) rows.push(r);
    } else if (b.kind === 'heading') {
      rows.push([b.text]);
    } else if (b.kind === 'paragraph') {
      rows.push([b.text]);
    } else if (b.kind === 'list') {
      for (const item of b.items) rows.push([item]);
    }
  }
  return rows.length > 1 ? rows : [[title], ['(empty)']];
}

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type SheetSpec = { name: string; rows: string[][] };

function buildSheets(manifest: DocumentManifest): SheetSpec[] {
  const blocks = parseMarkdownToBlocks(manifest.markdown);
  const used = new Set<string>();
  const sheets: SheetSpec[] = [];
  const notes: string[][] = [[manifest.title || 'Notes']];
  let tableN = 0;
  let lastHeading = 'Table';

  for (const b of blocks) {
    if (b.kind === 'heading') {
      lastHeading = b.text;
      notes.push([b.text]);
    } else if (b.kind === 'paragraph') {
      notes.push([b.text]);
    } else if (b.kind === 'list') {
      for (const item of b.items) notes.push([item]);
    } else if (b.kind === 'table') {
      tableN += 1;
      const name = sheetNameSafe(lastHeading || `Table${tableN}`, used);
      sheets.push({
        name,
        rows: [b.headers, ...b.rows],
      });
    }
  }

  if (!sheets.length) {
    // No tables — single sheet from notes / legacy rows
    return [
      {
        name: sheetNameSafe(manifest.title || 'Sheet1', used),
        rows: notes.length > 1 ? notes : [[manifest.title || 'Sheet'], ['(empty)']],
      },
    ];
  }

  if (notes.length > 1) {
    sheets.push({ name: sheetNameSafe('Notes', used), rows: notes });
  }
  return sheets;
}

function rowsToSheetXml(
  rows: string[][],
  indexOf: (s: string) => number,
): string {
  const sheetRowsXml: string[] = [];
  rows.forEach((row, rIdx) => {
    const cells = row.map((cell, cIdx) => {
      const si = indexOf(cell.slice(0, 32_000));
      const ref = `${colName(cIdx)}${rIdx + 1}`;
      return `<c r="${ref}" t="s"><v>${si}</v></c>`;
    });
    sheetRowsXml.push(`<row r="${rIdx + 1}">${cells.join('')}</row>`);
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${sheetRowsXml.join('\n    ')}
  </sheetData>
</worksheet>`;
}

export function assembleMarkdownToXlsx(manifest: DocumentManifest): Uint8Array {
  const sheets = buildSheets(manifest);
  const shared: string[] = [];
  const indexOf = (s: string) => {
    let i = shared.indexOf(s);
    if (i < 0) {
      shared.push(s);
      i = shared.length - 1;
    }
    return i;
  };

  const sheetXmls = sheets.map((s) => rowsToSheetXml(s.rows, indexOf));

  const sharedXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">
${shared.map((s) => `<si><t>${xmlEscape(s)}</t></si>`).join('\n')}
</sst>`;

  const sheetEntries = sheets
    .map(
      (s, i) =>
        `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('\n    ');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetEntries}
  </sheets>
</workbook>`;

  const workbookRelsParts = [
    ...sheets.map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    ),
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`,
  ];

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRelsParts.join('\n  ')}
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('\n  ');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheetOverrides}
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;

  const files: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypes) },
    { name: '_rels/.rels', data: encodeUtf8(rootRels) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRels) },
    { name: 'xl/sharedStrings.xml', data: encodeUtf8(sharedXml) },
    ...sheetXmls.map((xml, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encodeUtf8(xml),
    })),
  ];

  return zipStore(files);
}
