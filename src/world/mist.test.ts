import { describe, expect, it } from 'vitest';
import { EDGE, LAYERS, edgeOf, mean } from './mist';

/** Part de brume à cette distance, pour une densité donnée. */
function hidden(dist: number, from: number, to: number, density: number): number {
  const { ground, air } = LAYERS;
  return 1 - Math.exp(-dist * density * (mean(from, to, ground.high) * ground.much + mean(from, to, air.high) * air.much));
}

describe('brume', () => {
  it('donne la même épaisseur qu’un parcours pas à pas', () => {
    for (const [a, b] of [[1.7, 1.7], [2, 30], [40, 0.5], [0, 12]]) {
      let sum = 0;
      for (let i = 0; i < 4000; i++) sum += Math.exp(-(a + ((b - a) * (i + 0.5)) / 4000) / 6.5) / 4000;
      expect(mean(a, b, 6.5)).toBeCloseTo(sum, 4);
    }
  });

  it('est dense au ras du sol, légère en altitude', () => {
    expect(hidden(80, 1.7, 1.7, 0.0085)).toBeGreaterThan(hidden(80, 30, 30, 0.0085) * 2);
  });

  it('laisse voir une bête à portée de lance, même à l’aube', () => {
    expect(hidden(12, 1.7, 0.4, 0.0085)).toBeLessThan(0.25);
  });

  it('cache le bout du monde, avant la fin du ciel', () => {
    for (const size of [240, 420]) {
      const [from, to] = edgeOf(size);
      expect(from).toBeLessThan(to);
      expect(from).toBeGreaterThan(size * 0.9);
      expect(to).toBeLessThanOrEqual(EDGE.farthest);
    }
  });
});
