import { defineConfig } from 'vitest/config';

/** ez-tree embarque 4 Mo d'écorces et de feuilles que le jeu remplace par les siennes : le build les vide. */
const bareTrees = {
  name: 'funn-arbres-nus',
  transform(code: string, id: string) {
    if (!id.includes('@dgreenheck/ez-tree')) return null;
    return { code: code.replace(/data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+/g, 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='), map: null };
  },
};

export default defineConfig({
  plugins: [bareTrees],
  // Chemins relatifs : le même build marche à la racine ou sous /<depot>/ (GitHub Pages).
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4500 },
  // Des journées entières se jouent d'un trait : sur une machine chargée, cinq secondes ne suffisent pas.
  test: { include: ['src/**/*.test.ts'], testTimeout: 20000 },
});
