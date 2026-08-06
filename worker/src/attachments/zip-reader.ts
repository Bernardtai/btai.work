/**
 * Safe ZIP reader for OOXML attachments.
 * Prefer central-directory sizes/offsets (supports GP bit 3 / data descriptors).
 * Never trusts local-header sizes when CD is available. Fail-closed on ZIP bomb / traversal / ZIP64.
 */

import { inflateSync } from 'node:zlib';

export const MAX_ZIP_ENTRIES = 2_000;
export const MAX_UNCOMPRESSED_TOTAL = 80 * 1024 * 1024;
export const MAX_SINGLE_ENTRY = 32 * 1024 * 1024;
export const MAX_COMPRESSION_RATIO = 100;

export type SafeZipEntry = {
  name: string;
  compression: number;
  compSize: number;
  uncompSize: number;
  crc: number;
  data: Uint8Array;
  gpFlag: number;
};

export type SafeZipListResult =
  | { ok: true; entries: SafeZipEntry[] }
  | { ok: false; error: string };

function isUnsafePath(name: string): boolean {
  if (!name || name.includes('\0')) return true;
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  if (name.includes('..')) return true;
  // Absolute Windows / drive-like
  if (/^[a-zA-Z]:/.test(name)) return true;
  return false;
}

function findEocdOffset(buf: Buffer): number | null {
  const maxBack = Math.min(buf.length, 0xffff + 22);
  for (let i = buf.length - 22; i >= buf.length - maxBack; i -= 1) {
    if (i < 0) break;
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return null;
}

/**
 * List ZIP entries using the end-of-central-directory + central directory.
 * Local headers are only used to locate the payload start (name/extra lengths).
 */
export function listZipEntriesFromCentralDirectory(buf: Buffer): SafeZipListResult {
  if (buf.length < 22) return { ok: false, error: 'zip_truncated_or_corrupt' };
  const eocd = findEocdOffset(buf);
  if (eocd == null) return { ok: false, error: 'zip_eocd_missing' };

  const diskEntries = buf.readUInt16LE(eocd + 8);
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);

  if (totalEntries > MAX_ZIP_ENTRIES || diskEntries > MAX_ZIP_ENTRIES) {
    return { ok: false, error: 'zip_bomb_or_entry_limit' };
  }
  // ZIP64: sizes/offsets all-ones — not supported in this Workers-safe reader.
  if (cdOffset === 0xffff_ffff || cdSize === 0xffff_ffff || totalEntries === 0xffff) {
    return { ok: false, error: 'zip64_unsupported' };
  }
  if (cdOffset + cdSize > buf.length || cdOffset + 46 > buf.length) {
    return { ok: false, error: 'zip_truncated_or_corrupt' };
  }

  const entries: SafeZipEntry[] = [];
  let uncompressedTotal = 0;
  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdEnd || cursor + 46 > buf.length) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    if (buf.readUInt32LE(cursor) !== 0x02014b50) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    const gpFlag = buf.readUInt16LE(cursor + 8);
    const compression = buf.readUInt16LE(cursor + 10);
    const crc = buf.readUInt32LE(cursor + 16);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);

    if (localOffset === 0xffff_ffff || compSize === 0xffff_ffff || uncompSize === 0xffff_ffff) {
      return { ok: false, error: 'zip64_unsupported' };
    }
    if (cursor + 46 + nameLen + extraLen + commentLen > buf.length) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (isUnsafePath(name)) {
      return { ok: false, error: 'zip_path_traversal' };
    }
    if (uncompSize > MAX_SINGLE_ENTRY) {
      return { ok: false, error: 'zip_bomb_or_entry_limit' };
    }
    uncompressedTotal += uncompSize;
    if (uncompressedTotal > MAX_UNCOMPRESSED_TOTAL) {
      return { ok: false, error: 'zip_bomb_or_entry_limit' };
    }
    if (compSize > 0 && uncompSize / compSize > MAX_COMPRESSION_RATIO) {
      return { ok: false, error: 'zip_bomb_or_entry_limit' };
    }
    if (compression !== 0 && compression !== 8) {
      return { ok: false, error: 'zip_compression_unsupported' };
    }

    // Locate payload via local header; sizes come from CD (supports GP bit 3).
    if (localOffset + 30 > buf.length) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > buf.length || dataStart < localOffset) {
      return { ok: false, error: 'zip_truncated_or_corrupt' };
    }
    const data = buf.subarray(dataStart, dataStart + compSize);

    entries.push({
      name,
      compression,
      compSize,
      uncompSize,
      crc,
      data,
      gpFlag,
    });

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return { ok: true, entries };
}

export function inflateZipEntry(entry: SafeZipEntry): Buffer | null {
  try {
    if (entry.compression === 0) {
      if (entry.uncompSize > 0 && entry.data.length !== entry.uncompSize) {
        // Store method: lengths should match; allow empty.
        if (entry.data.length > entry.uncompSize) return null;
      }
      return Buffer.from(entry.data);
    }
    if (entry.compression === 8) {
      const out = inflateSync(entry.data);
      if (out.length > MAX_SINGLE_ENTRY) return null;
      if (entry.uncompSize > 0 && out.length > entry.uncompSize) return null;
      // Soft check: CD uncompSize should match inflate output when trusted.
      if (entry.uncompSize > 0 && out.length !== entry.uncompSize) {
        // Some producers lie slightly; allow under-size only within same cap.
        if (out.length > entry.uncompSize) return null;
      }
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

export function readZipEntryByName(buf: Buffer, entryName: string): Buffer | null {
  const listed = listZipEntriesFromCentralDirectory(buf);
  if (!listed.ok) return null;
  const entry = listed.entries.find((e) => e.name === entryName);
  if (!entry) return null;
  return inflateZipEntry(entry);
}

export function inflateZipEntryToString(entry: SafeZipEntry): string | null {
  const buf = inflateZipEntry(entry);
  return buf ? buf.toString('utf8') : null;
}
