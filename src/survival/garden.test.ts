import { expect, it } from 'vitest';
import { assemble, cook } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { stormAt } from './climate';
import { damp, growth, mingle, readCrop, reap, soil, sprouts, yieldOf, type Crop } from './garden';

/** Un matin sans pluie devant soi, ni derrière. */
const dry = Array.from({ length: 4000 }, (_, i) => 1 + i * 0.05).find((d) => Array.from({ length: 60 }, (_, k) => stormAt(d - 0.4 + k * 0.05)).every((s) => s < 0.5))!;
const ripe = (matter: Matter, water: (d: number) => number[]) => {
  for (let d = 0; d < 4; d += 0.02) if (growth({ matter, since: dry, water: water(dry) }, dry + d) >= 1) return d;
  return Infinity;
};

it('fait pousser ce qui vit, jamais une chair', () => {
  const { igname, baies, liane, algue, chair, poisson, bois, fougere, pierre, bambou } = BASES;
  expect([igname, baies, liane, algue].map(sprouts)).toEqual([true, true, true, true]);
  expect([chair, poisson, bois, fougere, pierre, bambou, cook(igname)!, assemble([liane, liane]).item].some(sprouts)).toBe(false);
  for (const m of [igname, baies, liane, algue]) expect(yieldOf(m)).toBeGreaterThanOrEqual(3);
});

it('va deux fois plus vite quand la terre a bu, et plus vite encore si elle remue', () => {
  const none = () => [], often = (d: number) => [0, 0.3, 0.6, 0.9].map((k) => d + k);
  const thirsty = ripe(BASES.igname, none), wet = ripe(BASES.igname, often);
  expect(thirsty).toBeGreaterThan(1);
  expect(thirsty / wet).toBeGreaterThan(1.9);
  expect(ripe(BASES.algue, none)).toBeLessThan(thirsty * 0.7);
});

it('garde l’eau un moment, et boit la pluie', () => {
  expect([damp({ water: [dry] }, dry + 0.1), damp({ water: [dry] }, dry + 0.5), damp({ water: [] }, dry)]).toEqual([true, false, false]);
  const storm = Array.from({ length: 400 }, (_, i) => i * 0.05).find((d) => stormAt(d) > 0.65)!;
  expect([damp({ water: [] }, storm), damp({ water: [] }, storm + 0.3)]).toEqual([true, true]);
});

it('relit une culture, ou l’oublie si elle est illisible', () => {
  const c = { matter: BASES.igname, since: 3, water: [3.2] };
  expect(readCrop(JSON.parse(JSON.stringify(c)))).toEqual(c);
  expect(readCrop({ ...c, water: 'non' })!.water).toEqual([]);
  for (const bad of [undefined, null, {}, { matter: {}, since: 1 }, { ...c, since: 'x' }]) expect(readCrop(bad)).toBeUndefined();
});

it('mêle deux semis voisins : la moitié de la cueillette est une variété nouvelle', () => {
  const a: Crop = { matter: BASES.igname, since: 5, water: [] }, b: Crop = { matter: BASES.liane, since: 5.5, water: [] };
  expect(reap(a)).toEqual([[BASES.igname, yieldOf(BASES.igname)]]);
  mingle(a, b);
  const [[same, n], [child, k]] = reap(a);
  expect(same).toBe(BASES.igname);
  expect(n + k).toBe(yieldOf(BASES.igname));
  expect(sprouts(child)).toBe(true);
  expect(reap(b)[1][0].key).not.toBe(child.key);
  expect(readCrop(JSON.parse(JSON.stringify(a)))).toEqual(a);
  const twin: Crop = { ...a, beside: undefined };
  mingle(twin, { ...a });
  expect(twin.beside).toBeUndefined();
});

it('pousse plus vite quand l’île s’éveille au vivant', () => {
  const c: Crop = { matter: BASES.igname, since: 0, water: [] }, slow = growth(c, 0.3);
  soil.rich = 0.6;
  expect(growth(c, 0.3)).toBeGreaterThan(slow);
  soil.rich = 0;
});
