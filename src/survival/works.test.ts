import { expect, it } from 'vitest';
import { Bag } from '../craft/bag';
import { assemble } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { bring, coursesOf, fitYard, gathered, heave, kindAt, lowering, mastRank, missing, moved, PORT, readWorks, readYard, tally, together, untouched, type Yard } from './works';

const open = (seed: number, n: number): Yard => ({ n, x: 1, z: 2, yaw: 0, stage: 0, got: coursesOf(seed, n)[0].needs.map(() => 0), toil: 0 });
const plain = Object.values(BASES);

it('commence par trois ouvrages, dans un ordre à chaque partie, puis dresse des mâts sans fin', () => {
  const orders = new Set<string>();
  for (let seed = 1; seed < 60; seed++) {
    const first = [0, 1, 2].map((n) => kindAt(seed, n));
    expect([...first].sort()).toEqual(['halle', 'moulin', 'vigie']);
    orders.add(first.join());
    for (const n of [3, 10, 500]) expect(kindAt(seed, n)).toBe('mat');
  }
  expect(orders.size).toBe(6);
  // Le port a son rang à lui : aucun mât d'une partie en cours ne change de place.
  expect([kindAt(9, PORT), mastRank(PORT), readWorks([{ n: PORT, x: 1, z: 2, yaw: 0 }]).length]).toEqual(['port', 0, 1]);
  expect([mastRank(3), mastRank(4)]).toEqual([0, 1]);
  const load = (n: number) => coursesOf(1, n).flatMap((c) => c.needs).reduce((s, [, k]) => s + k, 0);
  expect(load(20)).toBeGreaterThan(load(3));
  expect(load(500)).toBeLessThan(20);
});

it('se bâtit avec des rôles : toute matière qui convient fait l’affaire', () => {
  for (const n of [0, 1, 2, 3, PORT]) {
    const y = open(5, n);
    let laps = 0;
    for (; laps < 400; laps++) {
      if (gathered(5, y)) {
        if (heave(5, y, 1) === 'fini') break;
        continue;
      }
      const before = missing(5, y).reduce((s, [, k]) => s + k, 0), m = plain.find((b) => bring(5, y, b))!;
      expect(m, tally(5, y)).toBeDefined();
      expect(missing(5, y).reduce((s, [, k]) => s + k, 0)).toBe(before - 1);
    }
    expect(laps).toBeLessThan(400);
  }
  // Plusieurs matières pour un même rôle.
  const all = [0, 1, 2].flatMap((n) => coursesOf(5, n).flatMap((c) => c.needs.map(([r]) => r)));
  expect(new Set(all).size).toBeGreaterThan(4);
  const y = open(5, 3);
  expect([bring(5, y, BASES.bois), bring(5, y, BASES.bambou), bring(5, y, BASES.pierre), bring(5, y, BASES.liane)]).toEqual([true, true, true, false]);
  expect(untouched(y)).toBe(false);
  const wild: Matter = { ...BASES.bois, props: { ...BASES.bois.props, instabilite: 0.9 } };
  expect(bring(5, y, wild)).toBe(false);
});

it('avance avec le nombre, plus vite encore si l’on s’y met', () => {
  const days = (hands: number, helped = 0) => {
    const y = open(5, 0), part = { left: 0 };
    for (let d = 0; d < 80; d += 0.125) {
      for (let k = 0; k < helped; k++) plain.some((b) => bring(5, y, b));
      if (together(5, y, hands, 0.125, part, null) === 'fini') return d;
    }
    return 99;
  };
  expect(days(2)).toBeLessThan(16);
  expect(days(4)).toBeLessThan(days(2));
  expect(days(2, 2)).toBeLessThan(days(2) / 2);
});

it('prend ce qui attend sur l’établi, sans jamais le vider ni toucher à une pièce façonnée', () => {
  const claie = assemble([BASES.bois, BASES.bois, BASES.liane]).item, bench = Bag.of([{ matter: BASES.bois, count: 9 }, { matter: claie, count: 9 }]), y = open(5, 3), part = { left: 0 };
  while (!gathered(5, y)) together(5, y, 2, 0.125, part, bench);
  expect(bench.count(BASES.bois.key)).toBeLessThan(9);
  expect(bench.count(BASES.bois.key)).toBeGreaterThanOrEqual(4);
  expect(bench.count(claie.key)).toBe(9);
});

it('se relit, et remet à sa mesure un chantier abîmé', () => {
  const y = { ...open(5, 0), stage: 1, got: [3, 1], toil: 0.2 };
  expect(fitYard(5, readYard(JSON.parse(JSON.stringify(y)))!)).toEqual(y);
  expect(readYard({ ...y, got: 'x' })).toBeUndefined();
  expect(readYard({ ...y, x: NaN })).toBeUndefined();
  const odd = fitYard(5, readYard({ ...y, stage: 9, got: [99, 99, 99] })!);
  expect(odd.stage).toBe(coursesOf(5, 0).length - 1);
  expect(gathered(5, odd)).toBe(true);
  expect(readWorks([{ n: 0, x: 1, z: 1, yaw: 0 }, { n: 0, x: 2, z: 2, yaw: 0 }, { n: 1.5, x: 1, z: 1, yaw: 0 }, null, 'x'])).toEqual([{ n: 0, x: 1, z: 1, yaw: 0 }]);
  expect(readWorks('x')).toEqual([]);
});

it('se démonte sans rien perdre, puis se rebâtit ailleurs avec les mêmes pièces', () => {
  for (const n of [0, 1, 2, 7]) {
    const down = lowering(5, { n, x: 3, z: 4, yaw: 1 }), steps = coursesOf(5, n).length;
    expect([gathered(5, down), untouched(down), bring(5, down, BASES.bois), tally(5, down)]).toEqual([true, false, false, '']);
    const said: string[] = [], again = () => fitYard(5, readYard(JSON.parse(JSON.stringify(down)))!);
    expect(again()).toEqual(down);
    let down_ = 0;
    for (; down_ < 90 && said.at(-1) !== 'defait'; down_++) {
      const t = heave(5, down, 0.1);
      if (t) said.push(t);
      if (t === 'descend') expect(again()).toEqual(down);
    }
    expect(said).toEqual([...Array(steps - 1).fill('descend'), 'defait']);
    const up = moved(5, { n, x: 30, z: 4, yaw: 1 });
    expect([gathered(5, up), untouched(up), bring(5, up, BASES.bois)]).toEqual([true, true, false]);
    expect(fitYard(5, readYard(JSON.parse(JSON.stringify(up)))!)).toEqual(up);
    let up_ = 0, end = null;
    for (; up_ < 200 && end !== 'fini'; up_++) end = heave(5, up, 0.1);
    expect(end).toBe('fini');
    expect(down_).toBeLessThan(up_);
  }
});
