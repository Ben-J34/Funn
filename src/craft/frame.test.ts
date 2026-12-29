import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { BENCH, CELL, Frame, HIGH, TABLE, aim, begin, formsOf, heart, type Form, type Place, type Site } from './frame';
import { BASES, type Matter } from './matter';

const { bois, liane, fougere, argile, resine, toile, pierre } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const claie = make(bois, bois, liane), torchis = make(argile, fougere), mur = make(claie, torchis), roche = make(pierre, pierre, torchis), litiere = make(fougere, fougere);
const toit = make(fougere, bois, liane), etanche = make(make(toit, fougere), resine), porte = make(claie, toile, bois, liane);
const flat: Site = { ground: () => 3, taken: () => null };
const at = (form: Form, i = 0, j = 0, k = 0, d = 0): Place => ({ form, i, j, k, d });
const start = (site = flat) => {
  const { frame, place, why } = begin('sol', claie, 10, 5, 0.6, site);
  expect(why).toBeNull();
  frame.put(place, claie);
  return frame;
};
/** Une pièce close : `n` cases de large, à partir du niveau `k`. */
const room = (f: Frame, k = 0, n = 1, wall = mur, roof: Matter | null = etanche) => {
  for (let i = 0; i < n; i++) {
    f.put(at('sol', i, 0, k), claie);
    f.put(at(i ? 'mur' : 'porte', i, 0, k, 0), i ? wall : porte);
    f.put(at('mur', i, -1, k, 0), wall);
    if (roof) f.put(at('pan', i, 0, k + 1, 0), roof);
  }
  f.put(at('mur', -1, 0, k, 1), wall);
  f.put(at('mur', n - 1, 0, k, 1), wall);
  return f;
};
const mid = (f: Frame, i: number, j: number, k: number): [number, number, number] => [...f.out(i * CELL, j * CELL), f.level(k)];

it('ne nomme aucune matière', () => {
  const text = readFileSync(new URL('./frame.ts', import.meta.url), 'utf8');
  for (const id of Object.keys(BASES)) expect(text, id).not.toMatch(new RegExp(`['"]${id}['"]`));
});

it('laisse chaque pièce d’ouvrage prendre plusieurs formes', () => {
  expect(formsOf(claie)).toContain('escalier');
  expect(formsOf(roche)).toEqual(['mur', 'fenetre', 'barriere', 'sol']);
  expect(formsOf(toit)).toEqual(['pan', 'faite']);
  expect(formsOf(bois)).toEqual([]);
});

it('commence par un plancher, un mur ou une clôture, jamais par un toit ni sur une pente', () => {
  for (const form of ['sol', 'mur', 'barriere'] as const) expect(begin(form, claie, 0, 0, 0, flat).why).toBeNull();
  for (const [form, m] of [['pan', toit], ['escalier', claie], ['couche', litiere]] as const) expect(begin(form, m, 0, 0, 0, flat).why).toMatch(/\S/);
  expect(begin('sol', claie, 0, 0, 0, { ...flat, ground: (x) => x }).why).toMatch(/pentu/);
  expect(begin('sol', claie, 0, 0, 0, { ...flat, taken: () => 'Un arbre gêne.' }).why).toBe('Un arbre gêne.');
});

it('fait tenir chaque pièce à une autre, et dit pourquoi quand rien ne la tient', () => {
  const f = start();
  expect(f.refuse(at('sol', 1), claie, flat)).toBeNull();
  expect(f.refuse(at('sol'), claie, flat)).toMatch(/déjà/);
  expect(f.refuse(at('mur', 0, 0, 0, 0), mur, flat)).toBeNull();
  expect(f.refuse(at('mur', 0, 0, 1, 0), mur, flat)).toMatch(/tiendrait/);
  // Un étage se passe de murs : ses poteaux descendent jusqu'au plancher. Le suivant aussi, pas celui d'après.
  expect(f.refuse(at('sol', 0, 0, 1), claie, flat)).toBeNull();
  expect(f.refuse(at('sol', 0, 0, 2), claie, flat)).toMatch(/tiendrait/);
  f.put(at('sol', 0, 0, 1), claie);
  expect(f.refuse(at('sol', 0, 0, 2), claie, flat)).toBeNull();
});

it('jette un pont au-dessus du vide, pas plus de deux cases sans appui', () => {
  const gorge: Site = { ...flat, ground: (x) => (x > 1.5 && x < 12.5 ? -9 : 3) }, { frame: f, place } = begin('sol', claie, 0, 0, 0, gorge);
  f.put(place, claie);
  for (const i of [1, 2]) {
    expect(f.refuse(at('sol', i), claie, gorge)).toBeNull();
    f.put(at('sol', i), claie);
  }
  expect(f.refuse(at('sol', 3), claie, gorge)).toMatch(/loin/);
  // De l'autre rive, on vient à sa rencontre.
  f.put(at('sol', 7), claie);
  for (const i of [6, 5]) f.put(at('sol', i), claie);
  expect(f.refuse(at('sol', 4), claie, gorge)).toMatch(/loin/);
});

it('ne laisse retirer que ce qui ne porte rien', () => {
  const f = room(start());
  f.put(at('mur', 0, 0, 1, 0), mur);
  const below = f.at('bord', 0, 0, 0, 0)!, above = f.at('bord', 0, 0, 1, 0)!;
  expect(f.take(below)).toBe(false);
  expect(f.refuse(at('barriere', 0, 0, 0, 0), claie, flat)).toMatch(/porte/);
  expect(f.refuse(at('fenetre', 0, 0, 0, 0), claie, flat)).toBeNull();
  expect(f.take(above)).toBe(true);
  expect(f.take(below)).toBe(true);
  // On peut tout reprendre, dans le bon ordre.
  for (let n = 0; f.size && n < 50; n++) for (const p of [...f.all].sort((a, b) => b.k - a.k)) f.take(p);
  expect(f.size).toBe(0);
});

it('garde l’escalier libre, et le raccroche à l’étage', () => {
  const f = start();
  f.put(at('sol', 0, 1), claie);
  f.put(at('sol', 0, 1, 1), claie);
  expect(f.lean('escalier', 0, 0, 0, 2)).toBe(0);
  expect(f.refuse(at('escalier', 0, 1, 0, 2), claie, flat)).toMatch(/dessus/);
  f.put(at('escalier', 0, 0, 0, 0), claie);
  expect(f.refuse(at('sol', 0, 0, 1), claie, flat)).toMatch(/escalier/);
  // On monte sans marche plus haute que le pied, puis on tient à l'étage.
  let feet = f.y;
  for (let b = -0.9; b < 2; b += 0.1) {
    const [x, z] = f.out(0, b), y = f.floorAt(x, z, feet)!;
    expect(y - feet).toBeLessThan(0.16);
    feet = y;
  }
  expect(feet).toBeCloseTo(f.level(1));
});

it('rattrape une pente par un escalier du dehors', () => {
  const f = begin('sol', claie, 0, 0, 0, { ...flat, ground: () => 3 }).frame;
  f.y = 4.5;
  f.put(at('sol'), claie);
  expect(f.lean('escalier', 0, -1, -1, 1)).toBe(0);
  expect(f.refuse(at('escalier', 0, -1, -1, 0), claie, flat)).toBeNull();
  expect(f.refuse(at('escalier', 0, -1, -1, 2), claie, flat)).toMatch(/tiendrait/);
});

it('distingue les étages sous les pieds, et le dessus d’une table', () => {
  const f = room(room(start(), 0, 1, mur, null), 1), [x, z] = mid(f, 0, 0, 0);
  expect(f.floorAt(x, z, f.y)).toBeCloseTo(f.y);
  expect(f.floorAt(x, z, f.y + HIGH)).toBeCloseTo(f.y + HIGH);
  expect(f.floorAt(...f.out(40, 0), f.y)).toBeNull();
  f.put(at('table'), claie);
  expect(f.floorAt(x, z, f.y + 1)).toBeCloseTo(f.y);
  expect(f.floorAt(x, z, f.y + 1, 0, true)).toBeCloseTo(f.y + TABLE);
  f.put(at('banc'), claie);
  expect(f.floorAt(x, z, f.y + 1, 0, true)).toBeCloseTo(f.y + BENCH);
});

it('abrite d’autant mieux que c’est clos, porte fermée', () => {
  const f = room(start(), 0, 2), [x, z, y] = mid(f, 0, 0, 0), state = () => f.room(x, z, y)!;
  expect(state()).toMatchObject({ roof: 1, whole: true, door: true, bed: false, cells: 2 });
  expect(state().exposure).toBeLessThan(0.06);
  const shut = state().exposure;
  f.swing(f.at('bord', 0, 0, 0, 0)!);
  expect(state().exposure).toBeGreaterThan(shut + 0.03);
  f.put(at('barriere', 1, 0, 0, 0), claie);
  expect(state()).toMatchObject({ whole: false });
  expect(state().exposure).toBeGreaterThan(shut + 0.08);
  expect(f.room(...f.out(20, 0), y)).toBeNull();
  // Sans murs, un toit ne vaut pas mieux qu'un toit.
  const bare = start();
  bare.put(at('pan', 0, 0, 1, 0), etanche);
  const [a, b, c] = mid(bare, 0, 0, 0);
  expect(bare.room(a, b, c)!.exposure).toBeGreaterThan(0.3);
});

it('compte les deux étages d’une même maison, par l’escalier', () => {
  const f = room(start(), 0, 2, mur, null);
  f.put(at('escalier', 0, 0, 0, 1), claie);
  room(f, 1, 2);
  f.take(f.at('bas', 0, 0, 1)!);
  f.put(at('couche', 1, 0, 1), litiere);
  const r = f.room(...mid(f, 1, 0, 0))!;
  expect(r).toMatchObject({ cells: 4, whole: true, beds: 1 });
  expect(f.beds()).toBe(2);
});

it('vise ce que l’on regarde : devant, plus haut, ou à côté', () => {
  const f = start(), [x, z, y] = mid(f, 0, 0, 0), eye: [number, number, number] = [x, y + 1.6, z];
  const look = (di: number, dj: number, up: number): [number, number, number] => {
    const [a, b] = f.out(di, dj), v = [a - f.x, up, b - f.z], l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  expect(aim(f, 'sol', claie, eye, look(1, 0, -0.8), y, 0, flat)).toMatchObject({ place: { i: 1, j: 0, k: 0 }, why: null });
  expect(aim(f, 'sol', claie, eye, look(0.2, 0, 1), y, 0, flat)).toMatchObject({ place: { i: 0, j: 0, k: 1 }, why: null });
  expect(aim(f, 'mur', mur, eye, look(0, -1, -0.3), y, 0, flat)).toMatchObject({ place: { i: 0, j: -1, d: 0 }, why: null });
  expect(aim(f, 'mur', mur, eye, look(-1, 0, -0.3), y, 0, flat)).toMatchObject({ place: { i: -1, j: 0, d: 1 }, why: null });
  // Tourner la pièce la fait tourner d'un quart à chaque fois.
  const turned = [0, 1, 2, 3].map((t) => aim(f, 'table', claie, eye, look(0, 0.3, -1), y, t, flat)!.place.d);
  expect(new Set(turned).size).toBe(4);
  expect(aim(f, 'sol', claie, [x + 60, y, z], look(1, 0, 0), y, 0, flat)).toBeNull();
  const [hx, , hz] = heart(f, at('mur', 0, 0, 0, 0));
  expect(f.into(hx, hz)[1]).toBeCloseTo(1);
});

it('aligne les pans d’un même toit et ferme l’autre versant', () => {
  const f = start();
  for (const [i, j] of [[1, 0], [0, 1], [1, 1]]) f.put(at('sol', i, j), claie);
  for (const i of [0, 1]) for (const j of [0, 1]) f.put(at('mur', i, j ? 1 : -1, 0, 0), mur);
  // Le mur du dehors porte le bas du pan.
  expect(f.lean('pan', 0, 0, 1, 1)).toBe(0);
  f.put(at('pan', 0, 0, 1, 0), toit);
  expect(f.lean('pan', 1, 0, 1, 1)).toBe(0);
  expect(f.lean('pan', 0, 1, 1, 1)).toBe(2);
});

it('se relit telle quelle, et ignore ce qui est illisible', () => {
  const f = room(start(), 0, 3);
  f.swing(f.at('bord', 0, 0, 0, 0)!);
  const raw = JSON.parse(JSON.stringify(f)), again = Frame.read(f.x, f.z, f.yaw, raw, flat.ground)!;
  expect(raw.m).toHaveLength(4);
  expect(again.size).toBe(f.size);
  expect(JSON.parse(JSON.stringify(again))).toEqual(raw);
  raw.p.push(['tour', 0, 0, 0, 0, 0], ['sol', 99, 0, 0, 0, 0], ['sol', 1, 1, 0, 0, 42], ['pan', 1, 1, 1, 0, 0], 'x', null);
  expect(Frame.read(f.x, f.z, f.yaw, raw, flat.ground)!.size).toBe(f.size);
  for (const bad of [null, {}, { y: 1 }, { y: 1, m: [], p: [] }]) expect(Frame.read(0, 0, 0, bad, flat.ground)).toBeNull();
});
