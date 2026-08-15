import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export default defineConfig({
  resolve: {
    alias: {
      '@btai/app-version': path.join(rootDir, 'app-version.ts'),
      '@btai/official-crew-input-modes': path.join(
        rootDir,
        'plan/official-crew-input-modes.json',
      ),
    },
  },
  server: {
    port: 5173,
    fs: { allow: [rootDir] },
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,svg,woff,woff2,webmanifest}'],
        globIgnores: ['**/crew-samples/**', '**/avatars/**'],
      },
      manifest: {
        name: 'btai.work Studio',
        short_name: 'btai.work',
        description: 'AI studio for content creators',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
          },
        ],
      },
    }),
  ],
});
