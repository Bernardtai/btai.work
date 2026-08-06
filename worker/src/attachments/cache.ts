/**
 * Attachment parse cache — KV by content hash + asset_id→hash ref (skip R2 on hit).
 * Payload / queue stores refs only.
 */

import type { AttachmentManifest } from './types';
import { ATTACHMENT_PARSER_VERSION } from './types';

const TTL_SECONDS = 7 * 24 * 60 * 60;

export function attachmentCacheKey(contentHash: string): string {
  return `attparse:${ATTACHMENT_PARSER_VERSION}:${contentHash}`;
}

export function attachmentAssetRefKey(assetId: string): string {
  return `attasset:${ATTACHMENT_PARSER_VERSION}:${assetId}`;
}

export type AttachmentAssetRef = {
  asset_id: string;
  content_hash: string;
  byte_size: number;
  mime: string;
};

export type AttachmentCache = {
  get(hash: string): Promise<AttachmentManifest | null>;
  put(manifest: AttachmentManifest): Promise<void>;
  getAssetRef(assetId: string): Promise<AttachmentAssetRef | null>;
  putAssetRef(ref: AttachmentAssetRef): Promise<void>;
};

export function createKvAttachmentCache(kv: KVNamespace | null | undefined): AttachmentCache {
  return {
    async get(hash) {
      if (!kv) return null;
      try {
        const raw = await kv.get(attachmentCacheKey(hash), 'text');
        if (!raw) return null;
        const parsed = JSON.parse(raw) as AttachmentManifest;
        if (!parsed?.content_hash || !parsed?.asset_id) return null;
        return parsed;
      } catch {
        return null;
      }
    },
    async put(manifest) {
      if (!kv) return;
      try {
        // Cache stores parse result keyed by hash; asset_id is overwritten by caller on hit.
        const { full_text, ...rest } = manifest;
        const payload = {
          ...rest,
          // Cap cached full_text to keep KV values reasonable.
          full_text: full_text?.slice(0, 100_000),
        };
        await kv.put(attachmentCacheKey(manifest.content_hash), JSON.stringify(payload), {
          expirationTtl: TTL_SECONDS,
        });
      } catch {
        // cache write best-effort
      }
    },
    async getAssetRef(assetId) {
      if (!kv) return null;
      try {
        const raw = await kv.get(attachmentAssetRefKey(assetId), 'text');
        if (!raw) return null;
        const parsed = JSON.parse(raw) as AttachmentAssetRef;
        if (!parsed?.content_hash || !parsed?.asset_id) return null;
        return parsed;
      } catch {
        return null;
      }
    },
    async putAssetRef(ref) {
      if (!kv) return;
      try {
        await kv.put(attachmentAssetRefKey(ref.asset_id), JSON.stringify(ref), {
          expirationTtl: TTL_SECONDS,
        });
      } catch {
        // best-effort
      }
    },
  };
}

/** In-memory cache for unit tests. */
export function createMemoryAttachmentCache(): AttachmentCache & {
  store: Map<string, AttachmentManifest>;
  assetRefs: Map<string, AttachmentAssetRef>;
} {
  const store = new Map<string, AttachmentManifest>();
  const assetRefs = new Map<string, AttachmentAssetRef>();
  return {
    store,
    assetRefs,
    async get(hash) {
      return store.get(hash) ?? null;
    },
    async put(manifest) {
      store.set(manifest.content_hash, manifest);
    },
    async getAssetRef(assetId) {
      return assetRefs.get(assetId) ?? null;
    },
    async putAssetRef(ref) {
      assetRefs.set(ref.asset_id, ref);
    },
  };
}
