import { describe, expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { bake } from '../craft/kiln';
import { BASES as B, type Matter } from '../craft/matter';
import { LODE_NAMES, bite, oreOf, readLodes, veins, wealth } from './lodes';

const made = (...p: Matter[]) => assemble(p).item;
const mould = bake(made(B.argile, made(B.silex, B.pierre)))!, cast = (a: Matter, b: Matter) => bake(made(mould, a, b))!;
const pick = (a: Matter, b: Matter) => made(cast(a, b), cast(a, b), B.bois, made(B.liane, B.liane));

describe('filons', () => {
  it('portent chaque pierre à la fois, dans un ordre propre à la partie', () => {
    for (const isle of ['grande', 'epave'] as const) for (let s = 0; s < 30; s++) for (let lap = 0; lap < 3; lap++) {
      const now = Array.from({ length: veins(s, isle) }, (_, i) => oreOf(s, isle, lap * veins(s, isle) + i));
      for (const id of isle === 'grande' ? ['minerai', 'lourde', 'rouge'] : ['lourde', 'rouge']) expect(now).toContain(id);
      for (const id of now) expect(LODE_NAMES[id]).toBeTruthy();
    }
    expect(new Set(Array.from({ length: 30 }, (_, s) => Array.from({ length: 5 }, (_, i) => oreOf(s * 991, 'grande', i)).join())).size).toBeGreaterThan(8);
    for (let n = 0; n < 60; n++) expect(wealth(3, 'grande', n)).toBeGreaterThanOrEqual(5);
  });
  it('cèdent au pic, à peine à la masse, et la rouge demande mieux que du cuivre', () => {
    const copper = pick(B.cuivre, B.cuivre), bronze = pick(B.cuivre, B.etain), club = made(B.pierre, B.bois, B.liane);
    expect(copper.plan).toBe('pic');
    expect(club.plan).toBe('masse');
    expect(bite(copper, 'lourde')).toBeGreaterThan(bite(club, 'lourde')!);
    expect(bite(club, 'lourde')).toBeGreaterThan(0);
    expect(bite(copper, 'rouge')).toBe(0);
    expect(bite(club, 'rouge')).toBe(0);
    expect(bite(bronze, 'rouge')).toBeGreaterThan(0.5);
    expect(bite(pick(B.ferbrut, B.ferbrut), 'rouge')).toBeGreaterThan(0.5);
    expect(bite(B.bois, 'lourde')).toBeNull();
    expect(bite(null, 'lourde')).toBeNull();
  });
  it('se relisent même abîmés', () => {
    expect(readLodes(undefined, 'epave')).toEqual([null, null]);
    expect(readLodes([{ n: 2, taken: 1.5, x: 3, z: 4 }, { n: 0, taken: 0, x: 1, z: 1 }], 'epave')).toEqual([{ n: 2, taken: 1.5, x: 3, z: 4 }, null]);
  });
});
