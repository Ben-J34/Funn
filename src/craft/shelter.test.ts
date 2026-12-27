import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { Bag } from './bag';
import { BASES, type Matter } from './matter';
import { SIDES, advice, kindOf, placeFor, shelterState, type Part } from './shelter';

const { bois, liane, fougere, argile, resine, toile } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const claie = make(bois, bois, liane), mur = make(claie, make(argile, fougere)), litiere = make(fougere, fougere);
const toit = make(fougere, bois, liane), epais = make(toit, fougere), etanche = make(epais, resine);
const tente = make(toile, bois, bois, liane), ossature = make(claie, claie, liane), porte = make(claie, toile, bois, liane);
/** Pose les pièces l'une après l'autre, comme le joueur. */
const put = (base: Matter, ...list: Matter[]): Part[] => {
  const parts: Part[] = [];
  for (const matter of list) {
    const at = placeFor(base, parts, matter)!;
    if (at.index < 0) parts.push({ matter, side: at.side });
    else parts[at.index] = { matter, side: at.side };
  }
  return parts;
};

it('donne trois abris selon l’appui', () => {
  expect([toit, epais, tente, ossature, claie, bois].map(kindOf)).toEqual(['roche', 'roche', 'tente', 'cabane', null, null]);
});

it('protège un peu mieux à chaque pièce', () => {
  const full = (base: Matter, wall: Matter) => [etanche, ...Array(SIDES[kindOf(base)!]).fill(wall)];
  for (const base of [toit, tente, ossature]) {
    const steps: Matter[][] = [base === ossature ? [toit] : [], [epais], [etanche]];
    for (let n = 1; n <= SIDES[kindOf(base)!]; n++) steps.push([etanche, ...Array(n).fill(claie)]);
    steps.push(full(base, mur));
    const cold = steps.map((list) => shelterState(base, put(base, ...list)).exposure);
    for (let i = 1; i < cold.length; i++) expect(cold[i]).toBeLessThan(cold[i - 1]);
    expect(cold.at(-1)).toBeLessThan(0.16);
  }
  const best = (b: Matter) => shelterState(b, put(b, ...full(b, mur))).exposure;
  expect(best(ossature)).toBeLessThan(best(tente));
  expect(best(tente)).toBeLessThan(best(toit));
});

it('ne garde la chaleur que porte fermée, et seulement dans une cabane', () => {
  const parts = put(ossature, etanche, mur, mur, mur, porte), bare = put(ossature, etanche, mur, mur, mur);
  expect(shelterState(ossature, parts).exposure).toBeLessThan(0.03);
  expect(shelterState(ossature, parts, true).exposure).toBe(shelterState(ossature, bare).exposure);
  expect(placeFor(tente, [], porte)).toBeNull();
  expect(placeFor(ossature, parts, porte)).toBeNull();
});

it('ne compte pas une carcasse pour un abri', () => {
  expect(shelterState(ossature, put(ossature, mur, mur, mur))).toMatchObject({ roof: 0, exposure: 1, whole: false });
  expect(shelterState(ossature, put(ossature, mur, claie, mur, toit)).whole).toBe(true);
});

it('remplace le moins bon, refuse l’inutile', () => {
  expect(placeFor(ossature, [], toit)).toEqual({ index: -1 });
  expect(placeFor(ossature, put(ossature, toit), toit)).toBeNull();
  expect(placeFor(ossature, put(ossature, toit), epais)).toEqual({ index: 0 });
  expect(placeFor(tente, [], toit)).toBeNull();
  expect(placeFor(tente, [], epais)).toEqual({ index: -1 });
  expect(placeFor(tente, put(tente, mur, claie), mur)).toEqual({ index: 1, side: 1 });
  expect(placeFor(tente, put(tente, mur, claie), claie)).toBeNull();
  expect(placeFor(tente, put(tente, litiere), litiere)).toBeNull();
  expect(placeFor(tente, [], bois)).toBeNull();
});

it('pose le mur du côté regardé, s’il y a sa place', () => {
  expect(placeFor(ossature, [], claie, 2)).toEqual({ index: -1, side: 2 });
  const parts: Part[] = [{ matter: mur, side: 2 }];
  expect(placeFor(ossature, parts, mur, 2)).toEqual({ index: -1, side: 0 });
  expect(placeFor(ossature, [{ matter: claie, side: 1 }], mur, 1)).toEqual({ index: 0, side: 1 });
});

it('dit ce qui manque', () => {
  expect(advice(ossature, [])).toContain('toit');
  expect(advice(ossature, put(ossature, toit, claie))).toContain('2 côtés');
  expect(advice(ossature, put(ossature, etanche, mur, mur, mur, litiere))).toContain('devant');
  expect(advice(ossature, put(ossature, etanche, mur, mur, mur, litiere, porte))).toContain('bien');
});

it('conserve le contenu d’un coffre dans la sauvegarde', () => {
  const chest = new Bag();
  chest.add(bois, 3);
  chest.add(toit);
  const back = Bag.of(JSON.parse(JSON.stringify({ stash: chest })).stash);
  expect(back.count(bois.key)).toBe(3);
  expect(back.list().map((s) => s.matter.name)).toEqual(['Bois', 'Toit']);
});
