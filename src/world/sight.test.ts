import { describe, expect, it } from 'vitest';
import { hiddenByRelief } from './sight';

const eye = { x: 0, y: 2, z: 0 };
const flat = () => 0;
/** Mur de 8 m de haut, à 20 m devant, sur toute la largeur ou avec une brèche. */
const wall = (_x: number, z: number) => (z > 19 && z < 23 ? 8 : 0);
const gap = (x: number, z: number) => (Math.abs(x) < 2 ? 0 : wall(x, z));

describe('ce que le relief cache', () => {
  it('ne cache rien en terrain plat', () => {
    for (const d of [12, 40, 90]) expect(hiddenByRelief(flat, eye, 0, d, 1, 2)).toBe(false);
  });

  it('cache ce qui est derrière un mur, pas ce qui est devant ou le dépasse', () => {
    expect(hiddenByRelief(wall, eye, 0, 50, 6, 3)).toBe(true);
    expect(hiddenByRelief(wall, eye, 0, 16, 6, 1)).toBe(false);
    expect(hiddenByRelief(wall, eye, 0, 50, 30, 3)).toBe(false);
  });

  it('garde ce qui se voit par une brèche', () => {
    expect(hiddenByRelief(gap, eye, 0, 50, 6, 6)).toBe(false);
    expect(hiddenByRelief(gap, eye, 25, 50, 6, 3)).toBe(true);
  });

  it('garde toujours ce qui est tout près', () => {
    expect(hiddenByRelief(wall, { x: 0, y: 2, z: 18 }, 0, 26, 1, 1)).toBe(false);
  });
});
