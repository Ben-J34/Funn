import { expect, it } from 'vitest';
import type { Species } from './hunt';
import { SPELL, Wild, readToll, spellOf } from './wild';

const here: Partial<Record<Species, number>> = { lapin: 9, crabe: 12, rale: 6, cerf: 4, tortue: 3 };
const land = (toll = {}, seed = 5) => Object.assign(new Wild(toll, seed), { here });

it('raréfie ce que l’on chasse trop, sans jamais le faire disparaître, puis le laisse revenir', () => {
  const w = land();
  expect(w.share('lapin', 2)).toBe(1);
  w.took('lapin', 2);
  expect(w.share('lapin', 2)).toBeCloseTo(0.9);
  for (let i = 0; i < 30; i++) w.took('lapin', 2);
  expect(w.share('lapin', 2)).toBeCloseTo(0.2);
  expect(w.share('crabe', 2)).toBe(1);
  expect(w.share('lapin', 5.5)).toBeGreaterThan(0.4);
  expect(w.save(60)).toBeUndefined();
});

it('se remarque une fois quand elles manquent, une fois quand elles reviennent', () => {
  const w = land();
  for (let i = 0; i < 8; i++) w.took('lapin', 2);
  expect(w.news(2)).toContain('lapins se font rares');
  expect(w.news(2.1)).toBeNull();
  const back = Array.from({ length: 30 }, (_, i) => w.news(3 + i)).filter((t) => t?.includes('traces fraîches'));
  expect(back).toHaveLength(1);
});

it('a ses bons et ses mauvais jours, les mêmes pour une même partie', () => {
  const all = Object.keys(here) as Species[], seen = new Set<string>();
  expect(spellOf(5, 0, 1, all)).toEqual({ good: null, lean: null });
  for (let n = 1; n < 60; n++) {
    const a = spellOf(5, 0, n * SPELL, all);
    expect(spellOf(5, 0, n * SPELL + 0.5, all)).toEqual(a);
    if (a.good) expect(a.good).not.toBe(a.lean);
    expect(a.good).not.toBe('tortue');
    if (a.good) seen.add(a.good);
  }
  expect(seen.size).toBe(4);
});

it('ne touche jamais à celles que l’on ne chasse pas', () => {
  const w = land();
  for (let d = 0; d < 100; d++) expect(w.share('tortue', d)).toBe(1);
});

it('relit ce qui est sauvé, et écarte l’illisible', () => {
  const w = land();
  w.took('cerf', 3);
  expect(readToll(JSON.parse(JSON.stringify(w.save(3))))).toEqual(w.toll);
  expect(readToll({ dragon: { lost: 1, day: 1 }, lapin: { lost: 'x' }, cerf: null })).toBeUndefined();
});
