import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { fileURLToPath } from 'node:url';

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

// https://astro.build/config
export default defineConfig({
  site: 'https://vayuthon.genmitra.com',
  output: 'static',
  integrations: [react()],
  vite: {
    cacheDir: process.env.NODE_ENV === 'production' ? 'node_modules/.vite-build' : 'node_modules/.vite',
    optimizeDeps: {
      include: ['qrcode', 'react', 'react-dom'],
    },
    server: {
      fs: {
        // pnpm hoists the React integration into the workspace store.
        // Permit that real path while retaining the app directory itself.
        allow: [frontendRoot, workspaceRoot],
      },
    },
  },
});
