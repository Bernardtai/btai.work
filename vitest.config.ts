import { defineConfig } from 'vitest/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    {
      name: 'ttf-as-uint8array',
      enforce: 'pre',
      load(id) {
        const file = id.split('?')[0] ?? id;
        if (!file.endsWith('.ttf')) return undefined;
        return `import { readFileSync } from 'node:fs';
export default new Uint8Array(readFileSync(${JSON.stringify(file)}));`;
      },
    },
  ],
  resolve: {
    alias: {
      '@btai/official-crew-input-modes': path.join(
        rootDir,
        'plan/official-crew-input-modes.json',
      ),
    },
  },
  test: {
    environment: 'node',
    include: [
      'worker/src/**/*.test.ts',
      'apps/web/src/lib/**/*.test.ts',
      'apps/web/src/components/chat/**/*.test.ts',
      'apps/web/src/components/chat/**/*.test.tsx',
      'apps/web/src/components/tasks/**/*.test.tsx',
      'apps/web/src/components/crew/**/*.test.tsx',
      'apps/web/src/components/run/**/*.test.ts',
      'apps/web/src/components/credits/**/*.test.ts',
      'apps/web/src/pages/**/*.test.tsx',
      'apps/web/src/components/home/**/*.test.tsx',
    ],
  },
});
