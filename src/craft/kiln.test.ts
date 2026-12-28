import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assemble, cook, portionsOf, usesOf } from './assemble';
import { bake, filled, smoke } from './kiln';
import { BASES, type Matter } from './matter';
import { fits } from './plans';

const { argile, silex, pierre, minerai, cuivre, fer, bois, liane, igname, baies, sel, obsidienne, chair } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const eclat = make(silex, pierre);

it('durcit la terre, et elle seule', () => {
  const pot = bake(make(argile, argile))!, brique = bake(argile)!;
  expect([pot.plan, pot.name, brique.name]).toEqual(['pot', 'Pot', 'Brique']);
  // La terre cuite ne se pétrit plus, mais elle cogne : une brique remplace une pierre.
  expect([fits('terre', brique, usesOf(brique)), fits('dur', brique, usesOf(brique))]).toEqual([false, true]);
  for (const m of [pot, brique, bois, liane, silex, sel, igname, obsidienne, cuivre]) expect(bake(m)).toBeNull();
});

it('tire le métal de la pierre, puis le coule', () => {
  expect(bake(minerai)).toEqual(cuivre);
  const cru = make(argile, eclat), moule = bake(cru)!;
  expect([cru.plan, cru.keeps, moule.plan, moule.keeps]).toEqual(['moulecru', eclat, 'moule', undefined]);
  const garni = make(moule, cuivre, cuivre), lame = bake(garni)!;
  expect([garni.plan, garni.keeps]).toEqual(['coulee', moule]);
  expect([lame.plan, lame.content]).toEqual(['fonte', { cuivre: 2 }]);
  // Même métal, même lame, quel que soit le moule.
  expect(bake(make(cuivre, moule, cuivre))!.key).toBe(lame.key);
  expect(usesOf(lame).trancher).toBeGreaterThan(usesOf(eclat).trancher);
  expect(usesOf(bake(make(moule, fer, fer))!).trancher).toBeGreaterThan(usesOf(lame).trancher);
  const cognee = make(lame, bois, liane);
  expect([cognee.plan, make(eclat, bois, liane).plan]).toEqual(['cognee', 'hache']);
  expect(usesOf(cognee).trancher).toBeGreaterThan(0.38);
  // Une pierre ne se coule pas.
  expect(assemble([moule, pierre, pierre]).plan).toBeNull();
});

it('rend le pot une fois le potage mangé, et le chaud nourrit double', () => {
  const pot = bake(make(argile, argile))!, eau = filled(pot), potage = make(eau, igname, baies);
  expect([eau.keeps, potage.plan, potage.keeps]).toEqual([pot, 'potage', pot]);
  expect(portionsOf(cook(potage)!)).toBe(2 * portionsOf(potage));
  expect(cook(cook(potage)!)).toBeNull();
  expect(cook(make(igname, chair, sel))).toBeNull();
  // Sans eau, pas de potage.
  expect(assemble([pot, igname, baies]).plan).toBeNull();
});

it('fume ce qui se mange, cru ou cuit, et rien d’autre', () => {
  const f = smoke(BASES.poisson)!;
  expect([f.name, f.mass, smoke(BASES.baies)!.name, smoke(cook(BASES.chair)!)!.name]).toEqual(['Poisson fumé', BASES.poisson.mass / 2, 'Baies fumées', 'Chair fumée']);
  expect(portionsOf(f)).toBeGreaterThan(portionsOf(cook(BASES.poisson)!));
  for (const m of [f, BASES.bois, BASES.liane, BASES.argile, BASES.pierre]) expect(smoke(m)).toBeNull();
  expect(cook(f)).toBeNull();
});

it('ne nomme aucune matière', () => {
  const src = readFileSync(new URL('./kiln.ts', import.meta.url), 'utf8');
  for (const id of Object.keys(BASES)) expect(src).not.toMatch(new RegExp(`['"\`]${id}['"\`]|BASES\\.${id}`));
});
