import { expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { Frame, begin } from '../craft/frame';
import { BASES } from '../craft/matter';
import { DAWN } from './climate';
import { crossTo, pack, parse, unpack } from './save';

const { bois, liane, toile } = BASES;
const float = assemble([bois, bois, bois, liane]).item;
const old = JSON.stringify({
  warmth: 0.8, food: 0.4, belt: [null], held: 'bois', days: 4.3, looted: ['coffre'], raft: { x: 5, z: 60, parts: [float] }, known: ['feu', 'large'],
  camp: [{ matter: toile, x: 3, z: 30, yaw: 1 }], wake: [3, 30], left: [[bois, 1, 2]],
});

it('relit une partie d’avant la seconde île sans rien perdre', () => {
  const s = parse(old)!;
  expect(s.isle).toBe('epave');
  expect(s.lands.epave).toEqual({ camp: [{ matter: toile, x: 3, z: 30, yaw: 1 }], left: [[bois, 1, 2]], wake: [3, 30] });
  expect([s.warmth, s.food, s.days, s.known, s.looted, s.raft.parts.length]).toEqual([0.8, 0.4, 4.3, ['feu', 'large'], ['coffre'], 1]);
  expect(parse(JSON.stringify(s))).toEqual(s);
});

it('traverse avec le radeau, et laisse l’île quittée comme elle était', () => {
  const s = parse(old)!, there = crossTo(s, 'grande');
  expect([there.isle, there.from, there.raft.x, there.raft.parts.length]).toEqual(['grande', 'epave', undefined, 1]);
  expect(there.days).toBeCloseTo(7 + DAWN);
  expect(there.lands.epave).toEqual(s.lands.epave);
  expect(there.lands.grande).toEqual({ camp: [], left: [] });
  const back = crossTo(parse(JSON.stringify(there))!, 'epave');
  expect(back.lands.epave!.camp).toEqual(s.lands.epave!.camp);
  expect(back.days).toBeGreaterThan(there.days);
});

it('écarte ce qui est abîmé plutôt que de tout perdre', () => {
  expect(parse('{')).toBeNull();
  expect(parse('null')).toBeNull();
  expect(parse('[]')).toBeNull();
  const s = parse(JSON.stringify({ ...JSON.parse(old), days: 'x', left: [[bois, 1, 2], [null, 1, 2], 4], raft: null }))!;
  expect([s.days, s.lands.epave!.left.length, s.raft.parts.length]).toEqual([DAWN, 1, 0]);
});

it('exporte une copie qui se relit, et refuse le reste', () => {
  const bag = JSON.stringify([{ matter: bois, count: 3 }]), copy = unpack(pack(old, bag))!;
  expect(copy.bag).toBe(bag);
  expect(parse(copy.state)).toEqual(parse(old));
  for (const bad of ['', '{}', 'null', '{"jeu":"autre"}', '{"jeu":"funn","state":null,"bag":[]}']) expect(unpack(bad)).toBeNull();
});

it('garde la confiance gagnée sur la grande île, et relit sans elle', () => {
  const s = parse(old)!, folk = { trust: 0.4, credit: { pecheur: 1.2 }, turn: { vanniere: 2 }, last: 'sel' };
  const there = parse(JSON.stringify({ ...s, isle: 'grande', lands: { ...s.lands, grande: { camp: [], left: [], folk } } }))!;
  expect(there.lands.grande!.folk).toEqual(folk);
  expect(crossTo(crossTo(there, 'epave'), 'grande').lands.grande!.folk).toEqual(folk);
  expect(parse(JSON.stringify({ ...s, lands: { grande: { folk: { trust: 'x' } } } }))!.lands.grande).toEqual({ camp: [], left: [] });
  expect(parse(JSON.stringify({ ...s, lands: { grande: { folk: { trust: 0.2, credit: { autre: 3, pecheur: -1 }, turn: null } } } }))!.lands.grande!.folk).toEqual({ trust: 0.2, credit: {}, turn: {} });
});

it('garde une fournée en cours et ce qui pousse', () => {
  const s = parse(old)!, four = { matter: { ...bois, plan: 'four' as const }, x: 1, z: 2, yaw: 0, batch: [{ matter: bois, since: 1.5 }] };
  const plot = { matter: { ...bois, plan: 'parcelle' as const }, x: 4, z: 2, yaw: 0, crop: { matter: bois, since: 1.2, water: [1.3] } };
  const back = parse(JSON.stringify({ ...s, lands: { ...s.lands, epave: { ...s.lands.epave!, camp: [four, plot] } } }))!;
  expect(back.lands.epave!.camp).toEqual([four, plot]);
});

it('garde l’éveil du cercle, et relit une partie d’avant lui', () => {
  const s = parse(old)!, waking = { age: 3, lit: [2], since: 8.5, gifts: { durete: 0, inflammabilite: 0.8, souplesse: 0, vivant: 2.44, instabilite: 1 }, seen: ['igname~abcde'] };
  const there = parse(JSON.stringify({ ...s, isle: 'grande', lands: { ...s.lands, grande: { camp: [], left: [], waking } } }))!;
  expect(there.lands.grande!.waking).toEqual(waking);
  expect(crossTo(crossTo(there, 'epave'), 'grande').lands.grande!.waking).toEqual(waking);
  expect(parse(JSON.stringify({ ...s, lands: { grande: { waking: { age: 'x' } } } }))!.lands.grande).toEqual({ camp: [], left: [] });
});

it('garde ce que les événements ont déjà donné, et la lanterne ; une partie d’avant eux se relit', () => {
  const s = parse(old)!;
  expect(s.oil).toBeUndefined();
  expect(s.lands.epave!.found).toBeUndefined();
  const back = parse(JSON.stringify({ ...s, oil: 412, lands: { epave: { ...s.lands.epave!, found: ['echouage:3:caisse', 7, null] } } }))!;
  expect(back.oil).toBe(412);
  expect(back.lands.epave!.found).toEqual(['echouage:3:caisse']);
  expect(parse(JSON.stringify({ ...s, oil: 'plein' }))!.oil).toBeUndefined();
});

it('garde l’usure en cours ; une partie d’avant elle se relit, outils neufs', () => {
  expect(parse(old)!.strain).toBeUndefined();
  const s = parse(JSON.stringify({ ...JSON.parse(old), strain: { a: 0.4, b: 'x', c: 7 } }))!;
  expect(s.strain).toEqual({ a: 0.4 });
  expect(parse(JSON.stringify(s))).toEqual(s);
});

it('garde les réflexions et le journal, et s’en passe dans une partie plus ancienne', () => {
  const old = parse(JSON.stringify({ days: 3, known: ['eclat'] }))!, now = parse(JSON.stringify({ days: 3, known: ['eclat'], thoughts: { torche: 2, faux: 'x', trop: 99 }, diary: [{ day: 2, notes: [['vu', 'Crabe']] }] }))!;
  expect([old.thoughts, old.diary]).toEqual([undefined, undefined]);
  expect(now.thoughts).toEqual({ torche: 2 });
  expect(now.diary).toHaveLength(1);
});

it('garde la graine, les tours de main et les filons ; les parties d’avant n’en ont pas', () => {
  const was = parse(old)!;
  expect([was.seed, was.knacks, was.lands.epave!.lodes]).toEqual([undefined, undefined, undefined]);
  const s = parse(JSON.stringify({ ...was, seed: 4123456789, knacks: ['mer', 'inconnu', 'mer', 3], lands: { epave: { ...was.lands.epave, lodes: [{ n: 0, taken: 2.5, x: 1, z: 2 }, 'x'] } } }))!;
  expect([s.seed, s.knacks, s.lands.epave!.lodes]).toEqual([4123456789, ['mer', 'mer'], [{ n: 0, taken: 2.5, x: 1, z: 2 }, null]]);
  // En mer, on emporte ce qu'on a appris ; les filons restent.
  const there = parse(JSON.stringify(crossTo(s, 'grande')))!;
  expect([there.seed, there.knacks, there.lands.grande!.lodes, there.lands.epave!.lodes]).toEqual([s.seed, s.knacks, undefined, s.lands.epave!.lodes]);
});

it('garde une construction libre et ce qui est posé à l’étage', () => {
  const claie = assemble([bois, bois, liane]).item, house = begin('sol', claie, 4, 30, 0.4, { ground: () => 3, taken: () => null }).frame;
  house.put({ form: 'sol', i: 0, j: 0, k: 0, d: 0 }, claie);
  house.put({ form: 'mur', i: 0, j: 0, k: 0, d: 1 }, claie);
  const s = parse(JSON.stringify({ ...JSON.parse(old), camp: [{ matter: claie, x: 4, z: 30, yaw: 0.4, frame: house }], left: [[bois, 1, 2, 5.4], [bois, 1, 2, 'x']] }))!;
  expect(s.lands.epave!.left).toEqual([[bois, 1, 2, 5.4]]);
  const read = Frame.read(4, 30, 0.4, (s.lands.epave!.camp[0] as unknown as { frame: unknown }).frame, () => 3)!;
  expect(JSON.stringify(read)).toBe(JSON.stringify(house));
});

it('garde les bêtes en chemin, et oublie celles qu’on ne sait plus lire', () => {
  const herd = { species: 'chevre', n: 2, fed: 3, since: 2, grow: 2 }, land = (drove: unknown) => parse(JSON.stringify({ lands: { grande: { camp: [], left: [], drove } } }))!.lands.grande!.drove;
  expect(land({ x: 4, z: 5, herd })).toEqual({ x: 4, z: 5, herd });
  expect(land({ x: 'a', z: 5, herd })).toBeUndefined();
  expect(land({ x: 4, z: 5, herd: { ...herd, species: 'dragon' } })).toBeUndefined();
});

it('retient où l’on a laissé le bateau et vers où il pointait ; ailleurs, il cherche sa place', () => {
  const s = parse(JSON.stringify({ ...JSON.parse(old), raft: { x: 5, z: 60, yaw: 1.2, parts: [float] } }))!;
  expect([s.raft.x, s.raft.z, s.raft.yaw]).toEqual([5, 60, 1.2]);
  expect(parse(old)!.raft.yaw).toBeUndefined();
  expect(crossTo(s, 'grande').raft).toEqual({ parts: s.raft.parts });
});
