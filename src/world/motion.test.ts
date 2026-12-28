import { describe, expect, it } from 'vitest';
import { BASES } from '../craft/matter';
import { sunAt } from '../survival/climate';
import { bodyOf, densityOf, fall, swim } from './motion';
import type { Vec } from './solids';
import { BLOW, STEADY, Wind, forceAt, headingAt } from './wind';

const H = 0.008;
/** Lâche un objet de `high` mètres dans un vent donné : temps de chute et chemin emporté. */
const dropped = (id: keyof typeof BASES, high: number, blow: number): { time: number; away: number } => {
  const body = bodyOf(BASES[id]), v: Vec = [0, 0, 0];
  let y = high, x = 0, time = 0;
  while (y > 0 && time < 60) {
    fall(v, body, [blow, 0], H);
    x += v[0] * H;
    y += v[1] * H;
    time += H;
  }
  return { time, away: x };
};

describe('poids, air et eau', () => {
  it('fait tomber une pierre comme il se doit', () => {
    const { time, away } = dropped('pierre', 5, 8);
    expect(time).toBeCloseTo(Math.sqrt(10 / 9.81), 1);
    expect(away).toBeLessThan(0.4);
  });

  it('laisse le vent emporter ce qui est léger et large', () => {
    const cloth = dropped('toile', 5, 8), stone = dropped('pierre', 5, 8);
    expect(cloth.time).toBeGreaterThan(stone.time * 1.15);
    expect(cloth.away).toBeGreaterThan(stone.away * 4);
  });

  it('fait flotter ce qui flotte, et couler le reste', () => {
    for (const id of ['bois', 'bambou', 'liane', 'fougere', 'resine', 'algue', 'toile', 'baies'] as const) expect(bodyOf(BASES[id]).floats, id).toBe(true);
    for (const id of ['pierre', 'silex', 'fer', 'cuivre', 'argile', 'os'] as const) expect(bodyOf(BASES[id]).floats, id).toBe(false);
    for (const m of Object.values(BASES)) expect(densityOf(m)).toBeGreaterThan(0.1);
  });

  it('pose le bois sur l’eau et le ramène vers la rive', () => {
    const p: Vec = [0, 0.8, 0], v: Vec = [2, -3, 0], body = bodyOf(BASES.bois);
    for (let t = 0; t < 12; t += H) swim(p, v, body, 0, [-1, 0], [0, 0], H);
    expect(Math.abs(p[1])).toBeLessThan(0.08);
    expect(p[0]).toBeLessThan(-2);
    const q: Vec = [0, 0, 0], w: Vec = [0, 0, 0];
    for (let t = 0; t < 2; t += H) swim(q, w, bodyOf(BASES.pierre), 0, [-1, 0], [0, 0], H);
    expect(q[1]).toBeLessThan(-0.6);
  });
});

describe('vent', () => {
  it('avance sans à-coup, même quand il forcit', () => {
    const w = new Wind();
    w.update(0, 0.4, 0.6, 0);
    let last = w.gust(12, -30);
    for (let i = 0; i < 6000; i++) {
      w.update(1 / 60, 0.4 + i / 60 / 1200, 0.6, Math.min(1, i / 3000));
      const g = w.gust(12, -30);
      expect(Math.abs(g - last)).toBeLessThan(0.03);
      expect(g).toBeGreaterThan(0);
      last = g;
    }
  });

  it('souffle de STEADY en moyenne, et moins sous la jungle', () => {
    const w = new Wind();
    let sum = 0;
    for (let i = 0; i < 4000; i++) sum += w.gust((i % 63) * 9, Math.floor(i / 63) * 11);
    expect(sum / 4000).toBeCloseTo(STEADY, 1);
    const [x, z] = w.at(0, 0), [a, b] = w.at(0, 0, 2, 1);
    expect(Math.hypot(a, b)).toBeLessThan(Math.hypot(x, z) * 0.3);
    expect(Math.hypot(x, z)).toBeLessThan(BLOW * 1.5);
  });

  it('tombe la nuit, double avec la dépression, tourne lentement', () => {
    expect(forceAt(-0.4, 0)).toBeLessThan(forceAt(sunAt(0.33)[1], 0));
    expect(forceAt(0.5, 1)).toBeGreaterThan(forceAt(0.5, 0) * 1.7);
    for (let d = 0; d < 6; d += 0.01) expect(Math.abs(headingAt(d + 0.01) - headingAt(d))).toBeLessThan(0.05);
  });
});
