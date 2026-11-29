import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' = relatieve paden: werkt op GitHub Pages ongeacht de repositorynaam
// (https://<user>.github.io/<repo>/) en ook lokaal vanaf een map.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['src/tests/**/*.test.ts'] },
} as any);
