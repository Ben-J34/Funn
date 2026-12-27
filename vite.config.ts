import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Chemins relatifs : le même build marche à la racine ou sous /<depot>/ (GitHub Pages).
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4500 },
  test: { include: ['src/**/*.test.ts'] },
});
