import { afterAll, beforeAll, expect, it } from 'vitest';
import * as grande from './grande';
import { isle, setIsle } from './isle';
import { WORLD_SIZE, calm, heightAt, jungle, meadow, shoreZ, slopeAt } from './terrain';

const { HEARTH, LAGOON, MANGROVE, RUINS, SIGHTS, VOLCANO, river } = grande;

const before = heightAt(12, 20);
beforeAll(() => setIsle('grande'));
afterAll(() => setIsle('epave'));

const steps = (n: number, from: [number, number], to: [number, number]) => Array.from({ length: n + 1 }, (_, i): [number, number] => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]);

it('change d’île sans toucher à l’autre', () => {
  expect(WORLD_SIZE).toBe(420);
  expect(heightAt(12, 20)).not.toBe(before);
  setIsle('epave');
  expect(heightAt(12, 20)).toBe(before);
  expect(calm(0, 92)).toBe(0);
  setIsle('grande');
});

it('a un relief fini partout, entouré d’eau profonde', () => {
  let land = 0;
  for (let x = -208; x <= 208; x += 4) for (let z = -208; z <= 208; z += 4) {
    const h = heightAt(x, z);
    if (!Number.isFinite(h + jungle(x, z, h) + meadow(x, z, h) + calm(x, z))) expect.fail(`relief illisible en ${x}, ${z}`);
    if (h > 0) land += 16;
    if (Math.max(Math.abs(x), Math.abs(z)) > 200) expect(h).toBeLessThan(-6);
  }
  // Bien plus de terre que sur la première île (environ 10 000 m²).
  expect(land).toBeGreaterThan(28000);
});

it('laisse passer le radeau de la plage au large', () => {
  // Du rivage à la passe, puis droit au sud : toujours assez d'eau.
  const pass = [0, 2, 4, 6, 8, 10, 12].find((x) => steps(60, [x, LAGOON.z], [x, 150]).every(([a, b]) => heightAt(a, b) < -0.6));
  expect(pass).toBeDefined();
  expect(steps(30, [pass!, shoreZ(pass!) + 5], [pass!, LAGOON.z]).every(([a, b]) => heightAt(a, b) < -0.36)).toBe(true);
  expect(calm(LAGOON.x, LAGOON.z)).toBe(1);
  expect(calm(0, 160)).toBe(0);
});

it('mène à pied partout où il y a quelque chose à voir', () => {
  // Parcours en largeur depuis la plage : ni eau trop profonde, ni pente trop raide.
  const key = (x: number, z: number) => `${x},${z}`, seen = new Set<string>(), start: [number, number] = [0, Math.round(shoreZ(0)) - 6], queue = [start];
  while (queue.length) {
    const [x, z] = queue.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = z + dz, h = heightAt(a, b);
      if (seen.has(key(a, b)) || h < -0.75 || slopeAt(a, b) > 1) continue;
      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }
  for (const s of SIGHTS) expect([s.id, [...seen].some((k) => { const [x, z] = k.split(',').map(Number); return Math.hypot(x - s.x, z - s.z) < s.radius * 0.8; })]).toEqual([s.id, true]);
  // Tout droit, la rivière est trop profonde : il faut la remonter jusqu'au gué.
  expect(heightAt(45, 46)).toBeLessThan(-0.9);
}, 20000);

it('donne à chaque milieu ce qui le fait vivre', () => {
  expect(slopeAt(HEARTH.x, HEARTH.z)).toBeLessThan(0.3);
  expect(slopeAt(RUINS.x, RUINS.z)).toBeLessThan(0.3);
  expect(river(HEARTH.x, HEARTH.z)[0]).toBeGreaterThan(8);
  expect(heightAt(VOLCANO.x, VOLCANO.z + VOLCANO.rim + 4)).toBeGreaterThan(VOLCANO.floor + 6);
  const mud = heightAt(MANGROVE.x, MANGROVE.z);
  expect(Math.abs(mud)).toBeLessThan(1.2);
  // On en sort des deux côtés : le levant ramène, le couchant ouvre d'autres îles.
  expect(isle.way).toBe(0);
});
