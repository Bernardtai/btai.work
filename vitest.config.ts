import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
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
