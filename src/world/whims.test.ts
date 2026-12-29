import { afterEach, expect, it } from 'vitest';
import { rng } from '../core/noise';
import { FOLK } from '../survival/meeting';
import { GUESTS } from '../survival/village';
import { SIGNS } from './signs';
import { dice, hello, pick, reply, spell, talk, temper, whim, type Whim } from './whims';

afterEach(() => void (dice.roll = Math.random));

it('ne refait pas deux fois de suite la même manie, et suit les poids', () => {
  dice.roll = rng(4);
  let last: 'a' | 'b' | 'c' | null = null;
  const count = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 900; i++) {
    const k: 'a' | 'b' | 'c' = pick<'a' | 'b' | 'c'>({ a: 6, b: 2, c: 1 }, last)!;
    expect(k).not.toBe(last);
    count[(last = k)]++;
  }
  expect(count.a).toBeGreaterThan(count.b);
  expect(count.b).toBeGreaterThan(count.c);
  expect(pick({ a: 1 }, 'a')).toBe('a');
});

it('mène chacun de plusieurs façons, mais la nuit tous restent au feu', () => {
  dice.roll = rng(9);
  for (const who of [...FOLK, ...GUESTS]) {
    const t = temper(who), day = new Set<Whim>(), night = new Set<Whim>();
    let last: Whim | null = null;
    for (let i = 0; i < 200; i++) {
      day.add((last = whim(t, { night: false, company: true, friend: true }, last)));
      night.add(whim(t, { night: true, company: true, friend: true }, null));
    }
    expect([who, day.size]).toEqual([who, 5]);
    expect([...night].sort()).toEqual(['causer', 'poste']);
    // Un inconnu ne t'emboîte pas le pas.
    for (let i = 0; i < 100; i++) expect(['suivre', 'montrer']).not.toContain(whim(t, { night: false, company: true, friend: false }, null));
    expect(t.brisk).toBeGreaterThan(0.6);
    expect(t.brisk).toBeLessThan(1.3);
  }
});

it('ne demande que des gestes qui existent', () => {
  dice.roll = rng(2);
  for (let i = 0; i < 300; i++) {
    for (const g of [hello(i % 2 > 0, i % 3 > 1), talk(null), reply()]) if (g) expect(SIGNS[g]).toBeTruthy();
    const s = spell(4, 20);
    expect(s >= 4 && s <= 20).toBe(true);
  }
});
