import { expect, it } from 'vitest';
import { isVariety } from '../craft/breed';
import { RAW } from './isles.fixture';
import { FACES, OMENS, RELICS, SHORES, farId, farNumber, farOf, hoardOf, isPlace, routes } from './isles';
import { crossTo, parse } from './save';
import { landfall, obstacle, passage, sideOf } from './voyage';
import { WEST } from './climate';

const SEEDS = [0, 5, 77, 123456, 4e9];

it('tire des îles stables, et montre les six visages et les cinq vestiges avant de se répéter', () => {
  for (const s of SEEDS) {
    const all = Array.from({ length: 12 }, (_, i) => farOf(s, i + 1));
    expect(all[0].face).toBe('foret');
    for (const part of [all.slice(0, 6), all.slice(6)]) expect(new Set(part.map((f) => f.face)).size).toBe(FACES.length);
    expect(new Set(all.slice(0, 5).map((f) => f.relic)).size).toBe(RELICS.length);
    expect(new Set(all.map((f) => f.name)).size).toBe(12);
  }
  expect(new Set(SEEDS.map((s) => [2, 3, 4, 5, 6].map((n) => farOf(s, n).face).join())).size).toBeGreaterThan(2);
});

it('donne à chacune deux matières qui n’existent que là', () => {
  for (const s of SEEDS) for (let n = 1; n <= 18; n++) {
    const { kin } = farOf(s, n);
    expect(kin).toHaveLength(2);
    for (const m of kin) {
      expect(isVariety(m)).toBe(true);
      for (const v of Object.values(m.props)) expect(v >= 0 && v <= 1).toBe(true);
    }
    expect(hoardOf(s, n).length).toBeGreaterThanOrEqual(3);
    for (const { count } of hoardOf(s, n)) expect(count).toBeGreaterThan(0);
  }
});

it('ouvre toujours deux caps inconnus au couchant, et ramène par le levant', () => {
  expect(routes('epave', 1, ['epave'], 5).map((r) => r.to)).toEqual(['grande']);
  expect(routes('grande', -1, ['epave', 'grande'], 5).map((r) => r.to)).toEqual(['epave']);
  expect(routes('grande', 1, ['epave', 'grande'], 5).map((r) => r.to)).toEqual(['ile-1', 'ile-2']);
  const on = routes('ile-2', 1, ['epave', 'grande', 'ile-2', 'ile-4'], 5);
  expect(on.map((r) => r.to)).toEqual(['ile-1', 'ile-3', 'ile-4']);
  // On suit un signe, jamais un nom ; celle qu'on connaît, elle, se nomme.
  for (const r of on) expect(!!r.sign).toBe(r.to !== 'ile-4');
  expect(on[2].toward).toContain(farOf(5, 4).name.replace(/^le /, 'au ').replace(/^l[ae’] ?/, ''));
  expect(routes('ile-2', -1, ['ile-2'], 5).map((r) => r.to)).toEqual(['grande']);
  for (const f of FACES) for (const text of [OMENS[f].sign, OMENS[f].toward, SHORES[f]]) expect(text.length).toBeGreaterThan(8);
});

it('laisse sortir des deux côtés, et pas entre les deux', () => {
  const at = (k: number, x = WEST[0] * 190 * k, z = WEST[1] * 190 * k) => obstacle({ ...RAW.crossing, x, z, way: 0 });
  expect([at(1), at(-1)]).toEqual([null, null]);
  expect(at(1, WEST[1] * 190, -WEST[0] * 190)).toBe('courant');
  expect([sideOf(WEST[0], WEST[1]), sideOf(-WEST[0], -WEST[1])]).toEqual([1, -1]);
});

it('raconte chaque traversée, et chaque arrivée', () => {
  for (const [from, to] of [['grande', 'ile-3'], ['ile-3', 'grande'], ['epave', 'grande'], ['grande', 'epave']] as const) for (const fresh of [true, false]) {
    expect(passage(from, to, false, 2, 5, fresh)).toHaveLength(2);
    expect(landfall(to, 5, fresh).text.length).toBeGreaterThan(20);
  }
  expect(passage('grande', 'ile-3', false, 2, 5, true).join()).not.toContain(farOf(5, 3).name);
});

it('sauvegarde chaque île à part, et ignore ce qui n’en est pas une', () => {
  expect(['ile-1', 'ile-37', 'grande', 'ile-0', 'ile-', 'ile-1x', 'iles', 4].map(isPlace)).toEqual([true, true, true, false, false, false, false, false]);
  expect([farNumber('ile-12'), farNumber('epave'), farId(3)]).toEqual([12, null, 'ile-3']);
  const s = parse(JSON.stringify({ ...RAW.save, isle: 'grande', seed: 5 }))!, there = parse(JSON.stringify(crossTo(s, 'ile-2', 1)))!;
  expect([there.isle, there.from]).toEqual(['ile-2', 'grande']);
  // On y arrive sans y avoir jamais été : le vestige reste à poser.
  expect(there.lands['ile-2']!.met).toBeUndefined();
  const back = parse(JSON.stringify({ ...there, lands: { ...there.lands, 'ile-2': { ...there.lands['ile-2'], met: true, camp: [{ x: 3, z: 4, matter: RAW.wood }] }, autre: { camp: [] } } }))!;
  expect(back.lands['ile-2']!.met).toBe(true);
  expect(back.lands['ile-2']!.camp).toHaveLength(1);
  expect(Object.keys(back.lands).sort()).toEqual(['grande', 'ile-2']);
  expect(parse(JSON.stringify({ ...RAW.save, isle: 'ailleurs' }))!.isle).toBe('epave');
});
