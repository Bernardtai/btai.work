import { useCallback, useRef, useState, type ChangeEvent } from 'react';
import {
  ApiError,
  uploadFile,
  type Asset,
} from '../lib/api';

/** Keep in sync with worker/src/assets/mime-allowlist.ts ALLOWED_CHAT_MIMES. */
export const CLOUD_ATTACH_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  'text/markdown',
  'text/plain',
  '.md',
  '.txt',
  'application/pdf',
  '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pptx',
].join(',');

export type CloudAttachment = {
  /** Same as assetId once uploaded. */
  id: string;
  name: string;
  assetId: string;
  downloadUrl?: string | null;
  mimeType?: string;
};

type UseCloudAttachmentsOptions = {
  /** Override purpose (Execute page uses snow_photo / pdf_markdown). */
  purpose?: string;
  onError?: (message: string) => void;
  onUploaded?: (asset: Asset, file: File) => void;
};

/**
 * Upload selected files through Worker → R2 (`upload-intents` → PUT → complete).
 * No local-only permanent blob storage on the production path.
 */
export function useCloudAttachments(options: UseCloudAttachmentsOptions = {}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [attachments, setAttachments] = useState<CloudAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);

  const openPicker = useCallback(() => {
    if (uploadingRef.current) return;
    fileRef.current?.click();
  }, []);

  const remove = useCallback((id: string) => {
    setAttachments((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    setAttachments([]);
  }, []);

  const uploadFiles = useCallback(async (files: File[]) => {
    if (!files.length || uploadingRef.current) return;
    uploadingRef.current = true;
    setUploading(true);
    const { purpose, onError, onUploaded } = optionsRef.current;
    try {
      for (const file of files) {
        try {
          const asset = await uploadFile(file, purpose);
          const next: CloudAttachment = {
            id: asset.id,
            assetId: asset.id,
            name: file.name,
            downloadUrl: asset.download_url,
            mimeType: asset.mime_type,
          };
          setAttachments((current) => [...current, next]);
          onUploaded?.(asset, file);
        } catch (err) {
          const message =
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Upload failed';
          onError?.(message);
        }
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }, []);

  const onInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      void uploadFiles(files);
    },
    [uploadFiles],
  );

  return {
    attachments,
    assetIds: attachments.map((item) => item.assetId),
    uploading,
    fileRef,
    openPicker,
    remove,
    clear,
    setAttachments,
    onInputChange,
    uploadFiles,
  };
}
