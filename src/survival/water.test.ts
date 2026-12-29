import { expect, it } from 'vitest';
import { stormAt } from './climate';
import { damp, growth, irrigate, type Crop } from './garden';
import { BASES } from '../craft/matter';
import { HEAD, PIPE, endOf, holds, lay, mouthOf, running, tapNear, watered, type Duct } from './water';

/** Une averse, et un long temps sec après elle. */
const dry = Array.from({ length: 6000 }, (_, i) => 3 + i * 0.05).find((d) => Array.from({ length: 70 }, (_, k) => stormAt(d - 3 + k * 0.05)).every((s) => s < 0.55))!;
const wet = Array.from({ length: 400 }, (_, i) => i * 0.05).find((d) => stormAt(d) > 0.65)!;
const slope = (x: number) => 3 - x * 0.1, flat = () => 1;
const tank = (x = 0): Duct => ({ matter: { plan: 'citerne' }, x, z: 0, yaw: 0 });
const chain = (all: Duct[], n: number, ground: (x: number, z: number) => number, dx = 1) => {
  for (let i = 0; i < n; i++) {
    const last = all.at(-1)!, [x, z] = last.flow ? endOf(last) : [last.x, last.z], tap = tapNear(all, x, z, 1, ground, () => 0)!;
    const p = lay(tap, dx, 0, last.flow ? 0 : 0.9, ground);
    if (typeof p === 'string') return p;
    all.push({ matter: { plan: 'conduite' }, ...p });
  }
  return null;
};

it('mène l’eau bout à bout, toujours en descendant', () => {
  const all = [tank()];
  expect(chain(all, 3, slope)).toBeNull();
  for (let i = 1; i < all.length; i++) {
    expect(all[i].flow![1]).toBeLessThan(all[i].flow![0]);
    if (i > 1) expect(Math.hypot(mouthOf(all[i])[0] - endOf(all[i - 1])[0], mouthOf(all[i])[1] - endOf(all[i - 1])[1])).toBeLessThan(1e-6);
  }
  const on = running(all, wet);
  expect([...on.values()]).toEqual([1, 2, 3]);
  const [x, z] = endOf(all[3]);
  expect([watered(x, z + 1.5, on.keys()), watered(x, z + 4, on.keys())]).toEqual([true, false]);
  // Une conduite retirée, et la suite se tait.
  expect(running(all.filter((_, i) => i !== 2), wet).size).toBe(1);
});

it('dit que l’eau ne remonte pas, et qu’on ne bâtit pas d’échasses sans fin', () => {
  const tap = { x: 0, z: 0, level: 2 };
  expect(lay(tap, 1, 0, 0, (x) => 1 + x * 0.4)).toBe('monte');
  expect(lay(tap, 1, 0, 0, (x) => (x > 1 && x < 3 ? -4 : 1))).toBe('haut');
  // Sur le plat, elle finit par toucher le sol.
  const all = [tank()];
  expect(chain(all, 40, flat)).toBe('monte');
  expect(all.length).toBeGreaterThan(5);
  expect(HEAD.roue).toBeGreaterThan(HEAD.citerne + 2);
});

it('garde l’averse plus de deux jours, puis se tait', () => {
  expect([holds(tank(), wet), holds(tank(), dry), holds({ ...tank(), since: dry - 0.2 }, dry), holds({ ...tank(), since: dry - 2 }, dry)]).toEqual([true, false, true, false]);
  const all = [tank()];
  chain(all, 2, slope);
  expect(running(all, dry).size).toBe(0);
  expect(PIPE.long).toBeGreaterThan(3);
});

it('tient la terre humide tant que l’eau court, et garde ce qui est bu', () => {
  const c: Crop = { matter: BASES.igname, since: dry, water: [] }, bare: Crop = { ...c, water: [] };
  irrigate(c, true, dry);
  expect(damp(c, dry + 0.3)).toBe(true);
  const before = growth(c, dry + 0.35);
  expect(before).toBeGreaterThan(growth(bare, dry + 0.35) * 1.8);
  irrigate(c, false, dry + 0.35);
  expect(c.fed).toBeUndefined();
  expect(Math.abs(growth(c, dry + 0.35) - before)).toBeLessThan(0.08);
});
