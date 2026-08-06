/**
 * Ingest owned chat assets → AttachmentManifest[] (+ brief).
 * Loads R2 by object_key; never puts binary into planner/queue payloads.
 * Uses asset_id→hash KV ref to skip R2 download on stable ready assets.
 */

import type { OwnedAssetRef } from '../assets/ownership';
import { isChatDocumentMime, isChatImageMime } from '../assets/mime-allowlist';
import { buildAttachmentBrief } from './brief';
import type { AttachmentCache } from './cache';
import { createKvAttachmentCache } from './cache';
import { parseAttachmentLocal, sha256Hex } from './local-parse';
import {
  attachmentToMarkdownEnabled,
  createWorkersAiToMarkdownAdapter,
  mergeToMarkdownEnrichment,
  type AiToMarkdownBinding,
  type ToMarkdownAdapter,
} from './to-markdown-adapter';
import type { AttachmentBrief, AttachmentManifest } from './types';

export type AttachmentIngestEnv = {
  ASSETS?: R2Bucket;
  KV?: KVNamespace;
  AI?: AiToMarkdownBinding;
  ATTACHMENT_TO_MARKDOWN?: string;
};

export type IngestAttachmentsResult = {
  manifests: AttachmentManifest[];
  brief: AttachmentBrief;
};

async function loadAssetBytes(
  db: D1Database,
  assets: R2Bucket,
  userId: string,
  assetId: string,
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const row = await db
    .prepare(
      `SELECT object_key, mime_type, status FROM assets WHERE id = ? AND user_id = ? LIMIT 1`,
    )
    .bind(assetId, userId)
    .first<{ object_key: string; mime_type: string; status: string }>();
  if (!row || row.status !== 'ready') return null;
  const obj = await assets.get(row.object_key);
  if (!obj) return null;
  const ab = await obj.arrayBuffer();
  return { bytes: new Uint8Array(ab), mime: row.mime_type };
}

export async function ingestOwnedAttachments(input: {
  db: D1Database;
  ownerUserId: string;
  owned: OwnedAssetRef[];
  env?: AttachmentIngestEnv;
  cache?: AttachmentCache;
  toMarkdown?: ToMarkdownAdapter | null;
}): Promise<IngestAttachmentsResult> {
  const env = input.env ?? {};
  const cache = input.cache ?? createKvAttachmentCache(env.KV);
  const toMarkdown =
    input.toMarkdown !== undefined
      ? input.toMarkdown
      : attachmentToMarkdownEnabled(env) && env.AI
        ? createWorkersAiToMarkdownAdapter(env.AI)
        : null;

  const manifests: AttachmentManifest[] = [];
  const docs = input.owned.filter(
    (a) => isChatDocumentMime(a.mime_type) || a.mime_type.startsWith('text/'),
  );
  // Images: meta-only manifest (no OCR unless toMarkdown enrich later)
  const images = input.owned.filter((a) => isChatImageMime(a.mime_type));

  for (const asset of [...docs, ...images]) {
    const byteSize = asset.byte_size ?? 0;

    // Fast path: asset_id → content_hash ref + parse cache → skip R2 entirely.
    const assetRef = await cache.getAssetRef(asset.id);
    if (
      assetRef &&
      assetRef.byte_size === byteSize &&
      assetRef.mime === asset.mime_type
    ) {
      const cached = await cache.get(assetRef.content_hash);
      if (cached) {
        manifests.push({
          ...cached,
          asset_id: asset.id,
          content_hash: assetRef.content_hash,
        });
        continue;
      }
    }

    if (!env.ASSETS) {
      manifests.push({
        asset_id: asset.id,
        content_hash: 'unknown',
        mime: asset.mime_type,
        byte_size: byteSize,
        status: 'pending',
        parser: { id: 'ingest', version: 'attparse-v1' },
        provenance: { excerpts: [] },
        limitations: ['assets_bucket_unavailable'],
        security_flags: [],
        evidence: { text_chars: 0, untrusted: true },
      });
      continue;
    }

    const loaded = await loadAssetBytes(input.db, env.ASSETS, input.ownerUserId, asset.id);
    if (!loaded) {
      manifests.push({
        asset_id: asset.id,
        content_hash: 'unknown',
        mime: asset.mime_type,
        byte_size: byteSize,
        status: 'failed',
        parser: { id: 'ingest', version: 'attparse-v1' },
        provenance: { excerpts: [] },
        limitations: ['asset_bytes_not_found'],
        security_flags: [],
        evidence: { text_chars: 0, untrusted: true },
      });
      continue;
    }

    const hash = await sha256Hex(loaded.bytes);
    const cached = await cache.get(hash);
    if (cached) {
      manifests.push({ ...cached, asset_id: asset.id, content_hash: hash });
      await cache.putAssetRef({
        asset_id: asset.id,
        content_hash: hash,
        byte_size: loaded.bytes.byteLength,
        mime: loaded.mime || asset.mime_type,
      });
      continue;
    }

    let manifest = await parseAttachmentLocal({
      asset_id: asset.id,
      bytes: loaded.bytes,
      mime: loaded.mime || asset.mime_type,
    });

    if (
      toMarkdown &&
      (manifest.status === 'partial' || manifest.status === 'ready')
    ) {
      try {
        const enriched = await toMarkdown.convert({
          name: `${asset.id}`,
          bytes: loaded.bytes,
          mime: manifest.mime,
        });
        if (enriched?.markdown) {
          manifest = mergeToMarkdownEnrichment(manifest, enriched.markdown);
        }
      } catch {
        manifest = {
          ...manifest,
          limitations: [...manifest.limitations, 'tomarkdown_adapter_error'],
        };
      }
    }

    await cache.put(manifest);
    await cache.putAssetRef({
      asset_id: asset.id,
      content_hash: manifest.content_hash,
      byte_size: manifest.byte_size,
      mime: manifest.mime,
    });
    manifests.push(manifest);
  }

  return {
    manifests,
    brief: buildAttachmentBrief(manifests),
  };
}

/** Queue / workflow safe ref — never include bytes or full_text. */
export function attachmentRefsFromManifests(
  manifests: AttachmentManifest[],
): Array<{ asset_id: string; content_hash: string; mime: string; status: string }> {
  return manifests.map((m) => ({
    asset_id: m.asset_id,
    content_hash: m.content_hash,
    mime: m.mime,
    status: m.status,
  }));
}
