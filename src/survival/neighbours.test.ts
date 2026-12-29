import { expect, it } from 'vitest';
import { farOf, routes } from './isles';
import { TRUSTED, cargo, colonyOf, readTies, smoking, thank, townSeed, type Ties } from './neighbours';
import { parse } from './save';

const SEEDS = [1, 5, 42, 977, 31337];

it('peuple la première île trouvée, et environ deux autres sur trois', () => {
  let lived = 0;
  for (const seed of SEEDS) {
    expect(colonyOf(seed, 1, 10)).not.toBeNull();
    for (let n = 2; n < 42; n++) if (colonyOf(seed, n, 10)) lived++;
  }
  expect(lived / 200).toBeGreaterThan(0.55);
  expect(lived / 200).toBeLessThan(0.8);
});

it('laisse d’abord l’île au joueur, puis bâtit dans l’ordre, toujours pareil pour une même partie', () => {
  for (const seed of SEEDS) {
    const c = colonyOf(seed, 1, 10)!;
    expect(c.from).toBeGreaterThan(12);
    expect(c.from).toBeLessThan(16);
    expect(c.stages[0]).toEqual({ day: c.from, what: 'grenier' });
    expect(c.stages.every((s, i) => !i || s.day >= c.stages[i - 1].day)).toBe(true);
    expect(colonyOf(seed, 1, 10)).toEqual(c);
    // De quoi dormir avant chaque arrivée : une tente pour un, une cabane pour deux.
    let beds = 0, people = 0;
    for (const { what } of c.stages) {
      if (what === 'tente') beds += 1;
      if (what === 'cabane') beds += 2;
      if (what === 'gens') expect(++people).toBeLessThanOrEqual(beds);
    }
  }
  expect(townSeed(5, 'ile-1')).not.toBe(townSeed(5, 'ile-2'));
  expect(townSeed(5, 'grande')).toBe(5);
});

it('se voit de loin : une fumée, un cap qui en parle, un bien sur la natte', () => {
  const c = colonyOf(5, 1, 10)!, lands = { grande: {}, 'ile-1': { since: 10 } };
  expect([smoking(5, 'ile-1', 10, c.from - 0.1), smoking(5, 'ile-1', 10, c.from), smoking(5, 'ile-1', undefined, 99), smoking(5, 'grande', 10, 99)]).toEqual([false, true, false, false]);
  expect(cargo(5, lands, c.from - 0.1)).toEqual([]);
  expect(cargo(5, lands, c.from).map((m) => m.key)).toEqual([farOf(5, 1).kin[0].key]);
  const way = (smoke: boolean) => routes('grande', 1, ['epave', 'grande', 'ile-1'], 5, () => smoke).find((r) => r.to === 'ile-1')!;
  expect(way(false).sign).toBeUndefined();
  expect(way(true).sign).toContain('fumée');
});

it('rend un don sur deux, sans jamais vider ses poches le même jour', () => {
  const c = colonyOf(5, 1, 10)!, t: Ties = { warm: 0, day: 0, n: 0 };
  expect(thank(t, c, 5, 20)).toBeNull();
  expect(c.goods).toContain(thank(t, c, 5, 20));
  expect(t.warm).toBe(TRUSTED);
  let back = 1;
  for (let i = 0; i < 20; i++) if (thank(t, c, 5, 20.5)) back++;
  expect(back).toBe(3);
  thank(t, c, 5, 21);
  expect(thank(t, c, 5, 21) ?? thank(t, c, 5, 21)).not.toBeNull();
  expect(readTies(t)).toEqual(t);
  expect(readTies({ warm: 'x' })).toBeUndefined();
});

it('donne aux îles d’avant un jour de découverte, sans rien perdre', () => {
  const old = JSON.stringify({ isle: 'grande', warmth: 1, food: 1, days: 30, known: [], seed: 5, lands: { grande: { camp: [], left: [] }, 'ile-1': { met: true, camp: [], left: [] }, 'ile-2': { met: true, since: 12.5, camp: [], left: [] } } });
  const s = parse(old)!;
  expect(s.lands['ile-1']?.since).toBe(30);
  expect(s.lands['ile-2']?.since).toBe(12.5);
  expect(s.lands.grande?.since).toBeUndefined();
});
