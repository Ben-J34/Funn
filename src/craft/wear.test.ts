import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assemble, usesOf } from './assemble';
import { Bag } from './bag';
import { Belt } from './belt';
import { bake } from './kiln';
import { BASES as B, type Matter } from './matter';
import { fits } from './plans';
import { DULLEST, dulled, edged, honed, keenness, lasts, plainKey, THINNEST, wearOf } from './wear';

const make = (...p: Matter[]) => assemble(p).item;
const eclat = make(B.silex, B.pierre), hache = make(eclat, B.bois, B.liane);
const times = (n: number, f: (m: Matter) => Matter, m: Matter) => Array.from({ length: n }).reduce<Matter>((a) => f(a), m);

it('émousse sans jamais rendre un outil inutile', () => {
  const dead = times(9, dulled, hache);
  expect(wearOf(dead)).toEqual({ dull: DULLEST, thin: 0 });
  expect(keenness(hache)).toBeCloseTo(1, 1);
  expect(keenness(dead)).toBeGreaterThan(0.3);
  expect([dead.name, dead.plan, plainKey(dead)]).toEqual([hache.name, hache.plan, hache.key]);
  expect(hache.wear).toBeUndefined();
});

it('ne touche que ce qui a un fil', () => {
  expect([hache, eclat, make(eclat, B.liane)].every(edged)).toBe(true);
  expect([make(B.pierre, B.bois, B.liane), B.pierre, make(B.bois, B.resine)].some(edged)).toBe(false);
});

it('rend le fil : l’établi n’en prend rien, la roche amincit la lame', () => {
  const dull = times(2, dulled, hache), fine = times(2, (m) => honed(m, true), dull);
  expect(fine).toEqual(hache);
  let rough = hache;
  for (let k = 0; k < 8; k++) rough = honed(dulled(rough), false);
  expect(wearOf(rough)).toEqual({ dull: 0, thin: THINNEST });
  expect(lasts(rough)).toBeGreaterThan(lasts(hache) / 3);
  expect(lasts(rough)).toBeLessThan(lasts(hache) / 2);
  expect(honed(hache, false)).toBe(hache);
});

it('fait tenir le métal plus longtemps que la pierre, et la pierre plus que le verre', () => {
  const lame = bake(make(bake(make(B.argile, eclat))!, B.cuivre, B.cuivre))!, cognee = make(lame, B.bois, B.liane), coupe = make(B.obsidienne, B.obsidienne, B.bois, B.liane);
  expect([cognee.plan, coupe.plan]).toEqual(['cognee', 'coupecoupe']);
  expect(lasts(cognee)).toBeGreaterThan(2 * lasts(hache));
  expect(lasts(coupe)).toBeLessThan(lasts(hache));
});

it('laisse un éclat émoussé servir de lame, et l’outil neuf s’empile avec les neufs', () => {
  const old = times(3, dulled, eclat);
  expect(fits('lame', old, usesOf(old))).toBe(true);
  expect(make(old, B.bois, B.liane).key).toBe(hache.key);
});

it('change d’état dans le sac et à la ceinture sans quitter sa place', () => {
  const bag = new Bag(), belt = new Belt(), next = dulled(hache);
  let turns = 0;
  bag.add(hache, 2);
  bag.onChange = () => turns++;
  belt.place('autre');
  belt.place(hache.key);
  expect(bag.swap(hache, next)).toBe(true);
  belt.rename(hache.key, next.key);
  expect([bag.count(hache.key), bag.count(next.key), turns, belt.slots[1]]).toEqual([1, 1, 1, next.key]);
  expect(bag.swap(eclat, next)).toBe(false);
  expect(Bag.restore(bag.serialize()).list().some((s) => s.matter.wear?.dull === 1)).toBe(true);
});

it('ne nomme aucune matière', () => {
  const code = readFileSync(new URL('./wear.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  for (const id of Object.keys(B)) expect(code).not.toMatch(new RegExp(`['.]${id}\\b`));
});

it('supporte un état illisible venu d’une sauvegarde', () => {
  const odd = { ...hache, wear: { dull: 'x', thin: 40 } } as unknown as Matter;
  expect([wearOf(odd), keenness(odd) === keenness(hache)]).toEqual([{ dull: 0, thin: THINNEST }, true]);
});
