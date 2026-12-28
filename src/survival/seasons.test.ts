import { expect, it } from 'vitest';
import { BASES } from '../craft/matter';
import { Climate, stormAt, sunAt } from './climate';
import { growth, reap } from './garden';
import { ASTIR, SEASONS, SEASON_DAYS, TURNS, almanac, frostAt, gloom, seasonOf, vigour, yearAt } from './seasons';

it('commence claire, puis tourne sans fin ni saut', () => {
  expect(yearAt(0)).toEqual({ claire: 1, rousse: 0, brumes: 0, pluies: 0 });
  expect([1, 6, 11, 16, 21, 86].map(seasonOf)).toEqual(['claire', 'rousse', 'brumes', 'pluies', 'claire', 'rousse']);
  for (let d = 0; d < 60; d += 0.01) {
    const a = yearAt(d), b = yearAt(d + 0.01);
    expect(SEASONS.reduce((n, s) => n + a[s], 0)).toBeCloseTo(1, 6);
    for (const s of SEASONS) expect(Math.abs(a[s] - b[s])).toBeLessThan(0.02);
    expect(a[seasonOf(d)]).toBeGreaterThanOrEqual(0.499);
  }
});

it('garde aux brumes un soleil bas et du froid, aux pluies leur averse', () => {
  const noon = (d: number) => sunAt(d + 0.32)[1];
  expect(noon(12)).toBeLessThan(noon(2) * 0.75);
  // Toujours un vrai matin : sinon, dormir n'en finirait pas.
  expect(new Climate().sun[1]).toBeCloseTo(0.2, 2);
  for (let day = 0; day < 40; day++) { const c = new Climate(); c.days = day + 0.9; c.rest(); expect(c.sun[1]).toBeGreaterThan(0.12); }
  const wet = (from: number) => { let n = 0; for (let y = 0; y < 12; y++) for (let k = 0; k < 400; k++) if (stormAt(from + y * 20 + k / 100) > 0.6) n++; return n; };
  expect(wet(15.5)).toBeGreaterThan(wet(0.5) * 1.3);
  const chill = (d: number) => { const c = new Climate(); let sum = 0; for (let k = 0; k < 100; k++) { c.days = d + k / 100; if (!c.clouds) sum += c.chill; else sum += 1; } return sum; };
  expect(chill(12)).toBeGreaterThan(chill(2));
});

it('hâte ou retient ce qui pousse, sans jamais l’arrêter', () => {
  const at = (since: number, after: number) => growth({ matter: BASES.igname, since, water: [] }, since + after);
  expect(at(12, 0.5)).toBeLessThan(at(16, 0.5));
  expect(at(10.5, 4)).toBe(1);
  expect(vigour(12)).toBeGreaterThan(0.4);
  const crop = { matter: BASES.igname, since: 5, water: [] }, count = (d?: number) => reap(crop, d).reduce((n, [, k]) => n + k, 0);
  expect(count(7)).toBe(count(12) + 1);
  expect(count()).toBe(count(12));
});

it('laisse toujours du gibier, et fait monter ce qui luit dans la brume', () => {
  for (let d = 0; d < 20; d += 0.5) expect(ASTIR.crabe(d) + ASTIR.lapin(d)).toBeGreaterThan(0.8);
  expect([gloom(2), gloom(12)]).toEqual([0, 0.5]);
  expect([frostAt(2.1), frostAt(12.1), frostAt(12.4)]).toEqual([0, 1, 0]);
});

it('se dit en une ligne', () => {
  expect(almanac(0.1)).toBe('Saison claire, premier jour.');
  expect(almanac(9.9)).toBe('Saison rousse, dernier jour.');
  expect(almanac(32)).toBe('Saison des brumes, troisième jour. Deuxième année.');
  expect(almanac(SEASON_DAYS * 8)).toContain('3e année');
  for (const s of SEASONS) expect(TURNS[s].length).toBeLessThan(80);
});
