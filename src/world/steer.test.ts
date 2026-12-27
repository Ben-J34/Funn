import { expect, it } from 'vitest';
import { Route, findWay, type Blocked, type Walker } from './steer';

function go(to: [number, number], blocked: Blocked, seconds = 40) {
  const w: Walker = { x: 0, z: 0, yaw: 0, speed: 0 }, r = new Route();
  r.to(...to);
  let inside = false, t = 0;
  for (; t < seconds && r.walking; t += 1 / 30) {
    r.update(w, 1 / 30, 1.1, blocked);
    inside ||= blocked(w.x, w.z);
  }
  return { w, inside, t, off: Math.hypot(w.x - to[0], w.z - to[1]) };
}

it('va au but et s’y arrête', () => {
  const { off, t } = go([3, -6], () => false);
  expect(off).toBeLessThan(0.3);
  expect(t).toBeLessThan(12);
});

it('contourne ce qui gêne sans jamais y entrer', () => {
  const stones = [[0, 3, 0.9], [1.4, 4.4, 0.7], [-1.2, 5.6, 0.8]], blocked: Blocked = (x, z) => stones.some(([a, b, r]) => Math.hypot(x - a, z - b) < r);
  const { off, inside } = go([0, 9], blocked);
  expect(inside).toBe(false);
  expect(off).toBeLessThan(0.3);
});

it('renonce plutôt que de pousser un mur', () => {
  const { inside, t } = go([0, 6], (_, z) => z > 2);
  expect(inside).toBe(false);
  expect(t).toBeLessThan(30);
});

it('sort d’un cul-de-sac, et sait quand rien ne mène au but', () => {
  // Un U ouvert vers l'arrière : à vue, on y resterait.
  const trap: Blocked = (x, z) => (Math.abs(z - 3) < 0.3 && Math.abs(x) < 3) || (Math.abs(Math.abs(x) - 3) < 0.3 && z > -1 && z < 3.3);
  const way = findWay(0, 0, 0, 7, trap)!, w: Walker = { x: 0, z: 0, yaw: 0, speed: 0 }, r = new Route();
  expect(way.length).toBeGreaterThan(1);
  r.to(0, 7, way);
  for (let t = 0; t < 40 && r.walking; t += 1 / 30) r.update(w, 1 / 30, 1.1, trap);
  expect(Math.hypot(w.x, w.z - 7)).toBeLessThan(0.3);
  expect(findWay(0, 0, 5, 0, () => false)).toEqual([]);
  expect(findWay(0, 0, 0, 9, (_, z) => Math.abs(z - 4) < 0.5)).toBeNull();
});
