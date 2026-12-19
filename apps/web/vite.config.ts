import { cloudflare } from '@cloudflare/vite-plugin';
import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { ssr } from './react-router.config.ts';

export default defineConfig({
  plugins: [
    ...(ssr ? [cloudflare({ viteEnvironment: { name: 'ssr' }, configPath: './wrangler.ssr.jsonc' })] : []),
    tailwindcss(),
    reactRouter(),
  ],
  server: {
    proxy: {
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:8787', changeOrigin: true, ws: true },
    },
  },
});
