/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * Adds a strict Content-Security-Policy to the PRODUCTION html only
 * (in development Vite needs inline scripts for hot reload).
 * The same rules should also be sent as a real HTTP header by your web server; see docs/SECURITY.md.
 */
function productionCsp(apiOrigin: string): Plugin {
  const api = apiOrigin ? ` ${apiOrigin}` : '';
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' blob: data:${api}`,
    `media-src 'self' blob:${api}`,
    "font-src 'self'",
    `connect-src 'self'${api}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    name: 'banglarmokh-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_DEV_API_TARGET || 'http://localhost:4000';
  const apiOrigin = (env.VITE_API_ORIGIN || '').replace(/\/$/, '');

  return {
    plugins: [react(), tailwindcss(), productionCsp(apiOrigin)],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5173,
      strictPort: true,
      // In development the browser talks only to Vite; Vite forwards to the API.
      // This keeps the refresh cookie on one origin, exactly like production behind a proxy.
      proxy: {
        '/v1': { target: apiTarget, changeOrigin: false },
        '/uploads': { target: apiTarget, changeOrigin: false },
      },
    },
    preview: { port: 4173, proxy: { '/v1': { target: apiTarget }, '/uploads': { target: apiTarget } } },
    build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 700 },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./vitest.setup.ts'],
      css: false,
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
