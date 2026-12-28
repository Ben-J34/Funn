import { describe, expect, it } from 'vitest';
import { FADE_OUT, VEIL, raysAt } from './sunrays';

const deg = (d: number) => Math.cos((d * Math.PI) / 180);

describe('rayons de soleil', () => {
  it('ne se montrent que si le soleil est dans le champ, ou tout près', () => {
    for (const aspect of [0.5, 16 / 9, 2.2]) {
      expect(raysAt(1, 70, aspect)).toBe(1);
      expect(raysAt(deg(100), 70, aspect)).toBe(0);
      expect(raysAt(-1, 70, aspect)).toBe(0);
    }
    expect(raysAt(deg(60), 70, 0.5)).toBe(0); // un téléphone debout voit moins large
  });

  it('naissent et s’effacent sans à-coup quand on tourne la tête', () => {
    let last = raysAt(1, 70, 16 / 9);
    for (let a = 0; a <= 180; a += 0.5) {
      const now = raysAt(deg(a), 70, 16 / 9);
      expect(now).toBeLessThanOrEqual(last + 1e-9);
      expect(last - now).toBeLessThan((0.5 * Math.PI) / 180 / FADE_OUT * 1.6);
      last = now;
    }
  });

  it('laissent nettes les bêtes proches', () => {
    expect(VEIL.clear).toBeGreaterThan(2);
    expect(VEIL.most).toBeLessThan(0.25);
  });
});
