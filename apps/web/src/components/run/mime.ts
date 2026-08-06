export function isTextPreviewMime(mime: string | null | undefined): boolean {
  if (!mime) return false;
  const lower = mime.toLowerCase();
  if (lower.includes('pdf')) return false;
  return (
    lower.startsWith('text/') ||
    lower.includes('markdown') ||
    lower.includes('json')
  );
}

export function isPdfMime(mime: string | null | undefined): boolean {
  return Boolean(mime && mime.toLowerCase().includes('pdf'));
}

export function isImageMime(mime: string | null | undefined): boolean {
  return Boolean(mime && mime.toLowerCase().startsWith('image/'));
}

export function isVideoMime(mime: string | null | undefined): boolean {
  return Boolean(mime && mime.toLowerCase().startsWith('video/'));
}

export function isAudioMime(mime: string | null | undefined): boolean {
  return Boolean(mime && mime.toLowerCase().startsWith('audio/'));
}
