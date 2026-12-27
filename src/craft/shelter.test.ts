import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { BASES, type Matter } from './matter';
import { SIDES, advice, kindOf, placeFor, shelterState } from './shelter';

const { bois, liane, fougere, argile, resine, toile } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const claie = make(bois, bois, liane), mur = make(claie, make(argile, fougere)), litiere = make(fougere, fougere);
const toit = make(fougere, bois, liane), epais = make(toit, fougere), etanche = make(epais, resine);
const tente = make(toile, bois, bois, liane), ossature = make(claie, claie, liane);

it('donne trois abris selon l’appui', () => {
  expect([toit, epais, tente, ossature, claie, bois].map(kindOf)).toEqual(['roche', 'roche', 'tente', 'cabane', null, null]);
});

it('protège un peu mieux à chaque pièce', () => {
  for (const base of [toit, tente, ossature]) {
    const steps: Matter[][] = [[toit], [epais], [etanche]];
    for (let n = 1; n <= SIDES[kindOf(base)!]; n++) steps.push([etanche, ...Array(n).fill(claie)]);
    steps.push([etanche, ...Array(SIDES[kindOf(base)!]).fill(mur)]);
    const cold = steps.map((parts) => shelterState(base, parts).exposure);
    for (let i = 1; i < cold.length; i++) expect(cold[i]).toBeLessThan(cold[i - 1]);
    expect(cold.at(-1)).toBeLessThan(0.16);
  }
  const best = (b: Matter) => shelterState(b, [etanche, mur, mur, mur].slice(0, 1 + SIDES[kindOf(b)!])).exposure;
  expect(best(ossature)).toBeLessThan(best(tente));
  expect(best(tente)).toBeLessThan(best(toit));
});

it('ne compte pas une carcasse pour un abri', () => {
  expect(shelterState(ossature, [mur, mur, mur])).toMatchObject({ roof: 0, exposure: 1, whole: false });
  expect(shelterState(ossature, [mur, claie, mur, toit]).whole).toBe(true);
});

it('remplace le moins bon, refuse l’inutile', () => {
  expect(placeFor(ossature, [], toit)).toBe(-1);
  expect(placeFor(ossature, [toit], toit)).toBeNull();
  expect(placeFor(ossature, [toit], epais)).toBe(0);
  expect(placeFor(tente, [], toit)).toBeNull();
  expect(placeFor(tente, [], epais)).toBe(-1);
  expect(placeFor(tente, [mur, claie], mur)).toBe(1);
  expect(placeFor(tente, [mur, claie], claie)).toBeNull();
  expect(placeFor(tente, [litiere], litiere)).toBeNull();
  expect(placeFor(tente, [], bois)).toBeNull();
});

it('dit ce qui manque', () => {
  expect(advice(ossature, [])).toContain('toit');
  expect(advice(ossature, [toit, claie])).toContain('2 côtés');
  expect(advice(ossature, [etanche, mur, mur, mur, litiere])).toContain('bien');
});
