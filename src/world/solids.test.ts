import { expect, it } from 'vitest';
import { board, bounce, moved, rod, shove, touch, type Vec } from './solids';

/** Le pan d'une tente : du faîte au sol, derrière. */
const pan = board([0, 1.84, 0], [0, 0, -1.5], [1, 0, 0], 2.7, 0.08);

it('mesure la distance à une perche et à une planche', () => {
  expect(touch([0.5, 1, 0], rod([0, 0, 0], [0, 2, 0], 0.1)).gap).toBeCloseTo(0.4);
  const wall = board([0, 0, 0], [0, 2, 0], [1, 0, 0], 2, 0.1);
  expect(touch([0, 1, 0.5], wall).gap).toBeCloseTo(0.45);
  expect(touch([0, 1, 0.5], wall).n[2]).toBeCloseTo(1);
  expect(touch([0, 1, 0.02], wall).gap).toBeCloseTo(-0.03);
});

it('on ne traverse le pan d’une tente ni de dehors ni de dedans', () => {
  for (const [from, step] of [[-3, 0.03], [0, -0.03]]) {
    let z = from;
    for (let i = 0; i < 200; i++) {
      z += step;
      z += shove(0, z, 0, [pan], 0.3)?.[1] ?? 0;
    }
    if (from < 0) expect(z).toBeLessThan(-1.4);
    else expect(z).toBeGreaterThan(-0.5);
  }
});

it('on passe à côté de la tente, et sous une traverse haute', () => {
  expect(shove(2, -0.7, 0, [pan], 0.3)).toBeNull();
  expect(shove(0, 0, 0, [rod([-1, 1.78, 0], [1, 1.78, 0], 0.045)], 0.3)).toBeNull();
});

it('tourne avec l’ouvrage', () => {
  const s = moved(rod([0, 0, 1], [0, 1, 1], 0.1), 10, 0, 5, Math.PI / 2);
  expect(touch([11, 0.5, 5], s).gap).toBeLessThan(0);
});

it('rebondit, puis se pose', () => {
  const v: Vec = [2, -4, 0];
  bounce(v, [0, 1, 0], 0.4, 0.2);
  expect(v[1]).toBeCloseTo(1.6);
  expect(v[0]).toBeCloseTo(1.6);
  const soft: Vec = [0.1, -0.3, 0];
  bounce(soft, [0, 1, 0], 0.4, 0.2);
  expect(soft[1]).toBe(0);
});
