import { expect, it } from 'vitest';
import { Bag } from '../craft/bag';
import { BASES } from '../craft/matter';
import { sunAt } from './climate';
import { FOLK } from './meeting';
import { settleVisit, told, visitAt, visitOf } from './ties';
import { GUESTS, HAMLET } from './village';

const all = GUESTS.slice(0, HAMLET).map((who) => ({ who, since: 0.5 })), days = Array.from({ length: 80 }, (_, i) => i + 1);

it('mène les uns chez les autres, de jour, sans horaire', () => {
  const visits = days.flatMap((d) => visitOf(d, all) ?? []);
  expect(visits.length).toBeGreaterThan(30);
  expect(visits.length).toBeLessThan(65);
  expect(new Set(visits.map((v) => v.who)).size).toBe(6);
  for (const v of visits) {
    expect((FOLK as string[]).includes(v.who)).toBe(v.to === 'village');
    // On part et l'on revient de jour.
    expect(sunAt(v.from)[1]).toBeGreaterThan(0);
    expect(sunAt(v.until)[1]).toBeGreaterThan(0);
    expect(visitAt(v.from + 0.01, all)).toEqual(v);
    expect(visitAt(v.until + 0.01, all)).toBeNull();
  }
  expect(new Set(visits.map((v) => (v.from - v.day).toFixed(1))).size).toBeGreaterThan(2);
});

it('ne part de chez personne, et ne mène personne dans un village vide', () => {
  for (const d of days) {
    expect(visitOf(d, [])).toBeNull();
    const v = visitOf(d, [{ who: 'charpentier', since: 20 }]);
    if (v && d <= 20) throw new Error('trop tôt');
    if (v?.to === 'foyer') expect(v.who).toBe('charpentier');
  }
});

it('laisse une chose, n’emporte que le superflu', () => {
  for (const d of days) {
    const v = visitOf(d, all);
    if (!v) continue;
    const poor = new Bag(), rich = new Bag(), bench = new Bag();
    poor.add(BASES.poisson, 5);
    rich.add(BASES.poisson, 18);
    expect(settleVisit(v, poor, bench, 3).took).toBeNull();
    expect(poor.count(BASES.poisson.key)).toBeGreaterThanOrEqual(5);
    const t = settleVisit(v, rich, bench, 3);
    expect([t.took?.key, rich.count(BASES.poisson.key) >= 17]).toEqual([BASES.poisson.key, true]);
    expect(t.left).not.toBeNull();
    expect(told(t)).toContain(t.left!.name.toLowerCase());
  }
});
