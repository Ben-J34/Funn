import { describe, expect, it } from 'vitest';
import { generate } from '../world/generate';
import { setIsle, type IsleId } from '../world/isle';
import { WORLD_SIZE, heightAt } from '../world/terrain';
import { lappingAt } from '../world/tide';
import { SHORE, sheet } from './shore';

const NOISE = 256, SMALL = 16;
/** Le décalage tel que le lit la carte graphique : l'image du bruit, réduite seize fois, lue avec un fondu. */
const small = (() => {
  const full = generate({ kind: 'noise', size: NOISE }), out = new Float32Array(SMALL * SMALL), k = NOISE / SMALL;
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) out[Math.floor(y / k) * SMALL + Math.floor(x / k)] += full[(y * NOISE + x) * 4] / 255 / k / k;
  return out;
})();
const drift = (x: number, z: number): number => {
  const u = x * SHORE.spread * SMALL - 0.5, v = z * SHORE.spread * SMALL - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (p: number, q: number) => small[(((q % SMALL) + SMALL) % SMALL) * SMALL + (((p % SMALL) + SMALL) % SMALL)];
  return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) * SHORE.drift;
};

describe('bord de mer', () => {
  it('monte vite, redescend lentement, et ne saute jamais', () => {
    let top = 0, at = 0, before = sheet(0, 0.4, 0);
    const beat = 1 / SHORE.beat;
    for (let t = 0; t < beat * 40; t += 0.02) {
      const y = sheet(t, 0.4, 0);
      expect(Math.abs(y - before)).toBeLessThan(0.02);
      expect(y).toBeGreaterThanOrEqual(SHORE.low - 1e-6);
      expect(y).toBeLessThanOrEqual(SHORE.low + SHORE.reach + 1e-6);
      if (t < beat && y > top) [top, at] = [y, t];
      before = y;
    }
    expect(top).toBeGreaterThan(0.05);
    expect(at).toBeGreaterThan(0);
  });

  it('n’atteint jamais le haut du sable', () => {
    for (let t = 0; t < 70; t += 0.1) expect(sheet(t, 0, SHORE.dry)).toBeLessThanOrEqual(0);
  });

  it('ne fait jamais sourdre d’eau au milieu de la plage : toute l’eau vient de la mer', () => {
    for (const [id, seed] of [['epave', 1], ['grande', 1], ['ile-1', 5], ['ile-3', 9], ['ile-4', 2]] as [IsleId, number][]) {
      setIsle(id, seed);
      const n = Math.round(WORLD_SIZE), h = new Float32Array(n * n), d = new Float32Array(n * n), share = new Float32Array(n * n), edge: number[] = [];
      for (let k = 0; k < n * n; k++) {
        const x = (k % n) - n / 2 + 0.5, z = Math.floor(k / n) - n / 2 + 0.5;
        h[k] = heightAt(x, z);
        if (h[k] > -0.1 && h[k] < 0.5) {
          edge.push(k);
          d[k] = drift(x, z);
          share[k] = lappingAt(x, z);
        }
      }
      let lost = 0, wet = 0;
      for (let t = 0; t < 14; t += 0.7) {
        const covered = (k: number) => h[k] <= -0.1 || (h[k] < 0.5 && sheet(t, d[k], h[k]) * share[k] > h[k] + 0.03);
        for (const k of edge) {
          if (h[k] < 0 || !covered(k)) continue;
          wet++;
          // De proche en proche, vers plus bas, on rejoint l'eau permanente.
          let at = k;
          for (let step = 0; step < 40 && h[at] > -0.1; step++) {
            let low = at;
            for (const o of [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1]) if (h[at + o] < h[low]) low = at + o;
            const pit = low === at;
            at = low;
            // Une mare sous le niveau de la mer garde son eau : rien d'étrange.
            if ((pit && h[at] > 0) || (!covered(at) && h[at] > SHORE.low)) {
              lost++;
              break;
            }
          }
        }
      }
      expect(wet).toBeGreaterThan(50);
      expect(lost / wet, id).toBeLessThan(0.01);
    }
  });
});
