import { expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { Bag } from '../craft/bag';
import { BASES } from '../craft/matter';
import { HELPS, boatOf, colonyOf } from './neighbours';
import { callOf, colourOf, envoy, faceOf, isCaller, lackOf, thanks, trade, weighed, SAIL, VISITED, type Call, type Town } from './callers';
import { isShe, readVillage } from './village';
import { parse } from './save';
import { rankOf } from './kin';

const towns: Town[] = [{ n: 1, since: 10, help: 0 }], year = Array.from({ length: 80 }, (_, i) => 10 + i);
const calls = (seed: number, all: readonly Town[] = towns, beacon = false) => year.flatMap((d) => callOf(seed, d, all, beacon) ?? []);
const { poisson, bois, liane, pierre, fougere, igname } = BASES;

it('n’envoie personne tant qu’aucune île n’est habitée', () => {
  expect(calls(5, [])).toEqual([]);
  const from = colonyOf(5, 1, 10)!.from;
  expect(calls(5).every((c) => c.day > from)).toBe(true);
});

it('envoie une première voile peu après, puis d’autres, de jour et par mer calme', () => {
  let landed = 0, passed = 0;
  for (let seed = 1; seed < 30; seed++) {
    const all = calls(seed);
    expect(all).toEqual(calls(seed));
    expect(all.length).toBeGreaterThan(12);
    expect(all.length).toBeLessThan(60);
    for (const c of all) {
      expect(c.omen).toBeGreaterThan(c.day);
      expect(c.from - c.omen).toBeCloseTo(SAIL);
      expect(c.until - c.day).toBeLessThan(0.64);
      expect(colonyOf(seed, 1, 10)!.goods.map((g) => g.key)).toContain(c.gift.key);
      if (c.lands) landed++; else passed++;
    }
    expect(all.map((c) => c.first && c.lands)).toEqual(all.map((_, i) => !i));
    expect(calls(seed, towns, true).length).toBeGreaterThanOrEqual(all.length);
  }
  expect(landed).toBeGreaterThan(passed);
  expect(passed).toBeGreaterThan(20);
});

it('donne à chaque île sa couleur, et les mêmes visages ici que là-bas', () => {
  expect(new Set([1, 2, 3, 4, 5, 6].map((n) => colourOf(9, n).name)).size).toBe(6);
  const r = envoy(9, 3, 4);
  expect(isCaller(rankOf(r.id))).toBe(true);
  expect(faceOf(9, rankOf(r.id))).toEqual(r);
  expect(r.cloth).toEqual(colourOf(9, 3).rgb);
  expect(typeof isShe(r.id)).toBe('boolean');
});

it('demande de quoi faire ce que leur île attend, et y répondre avance l’ouvrage', () => {
  for (let seed = 1; seed < 12; seed++) for (const c of calls(seed).slice(0, 8)) {
    const lack = lackOf(seed, c, towns), next = colonyOf(seed, 1, 10)!.stages.filter((s) => s.day > c.day);
    expect(next.some((s) => s.what === lack.what)).toBe(true);
    expect(lack.text).toMatch(/, puis /);
  }
  const plain = colonyOf(5, 1, 10)!, eased = colonyOf(5, 1, 10, 3)!;
  expect(eased.stages.map((s) => s.what)).toEqual(plain.stages.map((s) => s.what));
  expect(eased.stages.at(-1)!.day).toBeCloseTo(plain.stages.at(-1)!.day - 2.7);
  for (const c of [eased, colonyOf(5, 1, 10, 1e4)!]) c.stages.forEach((s, i, all) => expect(s.day).toBeGreaterThanOrEqual(i ? all[i - 1].day : c.from));
  expect(colonyOf(5, 1, 10, HELPS)).toEqual(colonyOf(5, 1, 10, HELPS + 5));
});

it('prend ce qui répond au manque, une parure toujours, le reste jamais', () => {
  const lack = { role: 'dur', what: 'puits', sign: 'tranche', text: '' } as const;
  expect(weighed(pierre, lack)).toBe('manque');
  expect(weighed(fougere, lack)).toBe('non');
  expect(weighed(assemble([BASES.nacre, BASES.nacre, liane]).item, lack)).toBe('parure');
  expect(weighed(BASES.algue, lack)).toBe('crainte');
  const c = calls(5)[0], back = thanks(c, 5, towns);
  expect(back.key).not.toBe(c.gift.key);
  expect(colonyOf(5, 1, 10)!.goods.map((g) => g.key)).toContain(back.key);
});

it('laisse une chose, et n’emporte à manger que s’il y en a de trop', () => {
  const c: Call = { ...calls(5)[0], gift: bois }, bag = (n: number) => {
    const b = new Bag();
    if (n) b.add(poisson, n);
    return b;
  };
  const poor = bag(4), rich = bag(20), bench = bag(0);
  expect(trade(c, poor, bench, 3)).toEqual({ left: bois, many: 1, took: null });
  expect(poor.count(poisson.key)).toBe(4);
  const d = trade(c, rich, bench, 3);
  expect([d.took?.key, rich.count(poisson.key), bench.count(bois.key)]).toEqual([poisson.key, 18, 2]);
  expect(VISITED(5, c, d)).toMatch(/pirogue/);
  const meal = trade({ ...c, gift: igname }, rich, bench, 3);
  expect(meal.left).toBe(igname);
  expect(rich.count(igname.key)).toBe(1);
});

it('se souvient de l’aide donnée, et relit les parties d’avant', () => {
  const v = { folk: [], seen: 3, done: {}, owed: 0, turn: 0 };
  expect(readVillage({ ...v, aided: 12 })?.aided).toBe(12);
  expect(readVillage(v)?.aided).toBeUndefined();
  const s = parse(JSON.stringify({ isle: 'grande', warmth: 1, food: 1, days: 30, known: [], seed: 5, lands: { grande: { camp: [], left: [] }, 'ile-1': { met: true, since: 9, help: 2, camp: [], left: [] }, 'ile-2': { met: true, since: 9, help: -4, camp: [], left: [] } } }))!;
  expect([s.lands['ile-1']?.help, s.lands['ile-2']?.help]).toEqual([2, undefined]);
});

it('change de coque quand leur village grandit, plus tôt si tu les aides', () => {
  const rank = { pirogue: 0, double: 1, voilier: 2 };
  for (const seed of [5, 77, 4242]) {
    const c = colonyOf(seed, 1, 10)!, all = Array.from({ length: 60 }, (_, d) => rank[boatOf(c, 10 + d)]);
    expect(all[0]).toBe(0);
    expect(all.at(-1)).toBe(2);
    expect(all).toContain(1);
    // Jamais en arrière.
    all.forEach((r, i) => i && expect(r).toBeGreaterThanOrEqual(all[i - 1]));
    const helped = colonyOf(seed, 1, 10, 4)!, first = (k: typeof c) => k.stages[18].day;
    expect(first(helped)).toBeLessThan(first(c));
  }
  const c = calls(5)[0], bag = new Bag();
  const deal = trade({ ...c, boat: 'voilier' }, bag, null, 0);
  expect([deal.many, bag.count(c.gift.key)]).toEqual([3, 3]);
  expect(VISITED(5, { ...c, boat: 'voilier' }, deal)).toContain('3 × ');
});
