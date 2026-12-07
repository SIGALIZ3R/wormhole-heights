import { defineConfig } from 'vitest/config';

// On GitHub Pages the site is served from /wormhole-heights/.
export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/wormhole-heights/' : '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
