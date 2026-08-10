import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../../app-version';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  version: string;
};

describe('release version drift guard', () => {
  it('APP_VERSION matches package.json version', () => {
    // Single product-version source is APP_VERSION (surfaces in /v1/health + Profile).
    // Keep package.json in sync so git tags and npm metadata never diverge silently.
    expect(APP_VERSION).toBe(pkg.version);
  });
});
