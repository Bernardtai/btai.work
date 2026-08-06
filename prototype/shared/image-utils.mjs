import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export function getImageDimensions(path) {
  const out = execSync(`sips -g pixelWidth -g pixelHeight "${path}"`, { encoding: 'utf8' });
  const width = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const height = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1]);
  return { width, height };
}

/**
 * Resize so longest edge ≤ maxEdge, return data URL + metadata.
 */
export function prepareImageDataUrl(srcPath, tmpDir, { maxEdge = 1280 } = {}) {
  mkdirSync(tmpDir, { recursive: true });
  const stem = basename(srcPath).replace(/\.[^.]+$/, '');
  const resized = join(tmpDir, `${stem}-${maxEdge}.jpg`);
  execSync(`sips -Z ${maxEdge} "${srcPath}" --out "${resized}"`, { stdio: 'pipe' });
  const { width, height } = getImageDimensions(resized);
  const b64 = readFileSync(resized).toString('base64');
  return {
    dataUrl: `data:image/jpeg;base64,${b64}`,
    width,
    height,
    resizedPath: resized,
  };
}
