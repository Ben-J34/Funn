import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { makeState, might, rankOfMake, stamina } from './make';
import { BASES, type Matter } from './matter';
import { lasts } from './wear';

const { pierre, bois, liane, silex, os, bambou, obsidienne, lourde } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const eclat = make(silex, pierre), fin = make(obsidienne, obsidienne), grossier = make(pierre, pierre), corde = make(liane, liane);

it('de meilleures pièces font un meilleur outil, qui mord plus fort et tient plus longtemps', () => {
  const steps = [make(grossier, bois, liane), make(eclat, bois, liane), make(eclat, bois, corde), make(fin, bambou, corde)];
  expect(steps.map((m) => m.plan)).toEqual(['hache', 'hache', 'hache', 'hache']);
  expect(steps.map((m) => rankOfMake(m.make!))).toEqual([0, 0, 2, 3]);
  for (let i = 1; i < steps.length; i++) expect([might(steps[i]) > might(steps[i - 1]), stamina(steps[i]) > stamina(steps[i - 1])]).toEqual([true, true]);
  expect(lasts(steps[2])).toBeGreaterThan(lasts(steps[1]) * 1.2);
  // Le premier outil venu vaut à peu près ce qu'il valait : rien de plus dur pour qui débute.
  expect(might(steps[1])).toBeGreaterThan(0.93);
});

it('dit ce qui pèche, et rien d’un ouvrage ou d’un vivre', () => {
  expect(makeState(make(eclat, bois, liane).make)).toBe('Facture rustique ; point faible : lien');
  expect(makeState(make(fin, bambou, corde).make)).toBe('Facture magistrale');
  expect(make(bois, bois, liane).make).toBeUndefined();
  expect(might(bois)).toBe(1);
});

it('juge chaque outil selon ce qu’il fait : une masse gagne à être lourde, une lance à être fine', () => {
  expect(make(lourde, bois, corde).make!.score).toBeGreaterThan(make(silex, bois, corde).make!.score);
  expect(make(fin, os, os, corde).make!.score).toBeGreaterThan(make(eclat, bois, bois, corde).make!.score);
});

it('ne nomme aucune matière', () => {
  const src = readFileSync('src/craft/make.ts', 'utf8');
  for (const m of Object.values(BASES)) expect(src).not.toMatch(new RegExp(`['"\`]${m.key}['"\`]`));
});
