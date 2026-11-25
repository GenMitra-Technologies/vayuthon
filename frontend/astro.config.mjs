import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { fileURLToPath } from 'node:url';

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

const isDev = process.argv.includes('dev') || process.env.NODE_ENV !== 'production';

// https://astro.build/config
export default defineConfig({
  site: 'https://vayuthon.genmitra.com',
  output: 'static',
  trailingSlash: isDev ? 'ignore' : 'always',
  integrations: [react()],
  vite: {
    cacheDir: process.env.NODE_ENV === 'production' ? 'node_modules/.vite-build' : 'node_modules/.vite',
    plugins: [
      {
        name: 'dev-token-rewrite',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url) {
              const pathname = req.url.split('?')[0];
              if (pathname === '/register' || pathname === '/register/') {
                res.writeHead(302, { Location: '/dashboard?action=register' });
                res.end();
                return;
              }
              if (pathname.startsWith('/confirm/') && pathname !== '/confirm/member' && pathname !== '/confirm/member/') {
                req.url = req.url.replace(/^\/confirm\/[^/?#]+/, '/confirm/member');
              } else if (pathname.startsWith('/guardian/') && pathname !== '/guardian/member' && pathname !== '/guardian/member/') {
                req.url = req.url.replace(/^\/guardian\/[^/?#]+/, '/guardian/member');
              }
            }
            next();
          });
        },
      },
    ],
    optimizeDeps: {
      include: ['html5-qrcode', 'qrcode', 'react', 'react-dom'],
    },
    server: {
      proxy: {
        '/api': {
          target: process.env.PUBLIC_API_URL || 'http://localhost:8787',
          changeOrigin: true,
        },
      },
      fs: {
        // pnpm hoists the React integration into the workspace store.
        // Permit that real path while retaining the app directory itself.
        allow: [frontendRoot, workspaceRoot],
      },
    },
  },
});
