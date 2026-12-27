import { expect, it } from 'vitest';
import { assemble, cook } from '../craft/assemble';
import { BASES } from '../craft/matter';
import { discovery } from '../craft/plans';
import { fitsRaft, raftState } from '../craft/raft';
import { WEST, sunAt } from './climate';
import { RATIONS, eatenOnTheWay, epilogue, obstacle, rations, weigh } from './voyage';

const { bois, liane, toile, chair, algue, lanterne, pierre, sel, baies, igname } = BASES;
const make = (...p: Parameters<typeof assemble>[0][number][]) => assemble(p).item;
const float = make(bois, bois, bois, liane), claie = make(bois, bois, liane), sail = make(toile, toile, bois, liane), helm = make(claie, bois, bois, liane);
const base = [float, float, float, liane, liane], full = raftState([...base, sail, helm]);
const out = { x: WEST[0] * 170, z: WEST[1] * 170, way: 1 as const, food: RATIONS, weight: 20, clouds: 0 };

it('ne laisse partir qu’un radeau prêt, au bon endroit, au bon moment', () => {
  expect(obstacle({ ...out, raft: raftState([...base, sail]) })).toBe('cap');
  expect(obstacle({ ...out, raft: raftState([...base, helm]) })).toBe('elan');
  expect(obstacle({ ...out, raft: full, x: 0, z: 170 })).toBe('courant');
  expect(obstacle({ ...out, raft: full, way: -1 })).toBe('courant');
  expect(obstacle({ ...out, raft: full, x: -out.x, z: -out.z, way: -1 })).toBeNull();
  expect(obstacle({ ...out, raft: full, weight: weigh([{ matter: pierre, count: 60 }]) })).toBe('charge');
  expect(obstacle({ ...out, raft: full, food: 1 })).toBe('vivres');
  expect(obstacle({ ...out, raft: full, clouds: 1 })).toBe('temps');
  expect(obstacle({ ...out, raft: full })).toBeNull();
});

it('compte les vivres, pas ce qui remue encore ni ce qui noue', () => {
  const stack = (matter: typeof chair, count: number) => [{ matter, count }];
  expect(rations(stack(cook(chair)!, 5))).toBeGreaterThanOrEqual(RATIONS);
  for (const m of [liane, algue, lanterne, bois]) expect(rations(stack(m, 20))).toBe(0);
});

it('dit vrai sur le cap : le passage est du côté du couchant', () => {
  const dusk = sunAt(0.6399), l = Math.hypot(dusk[0], dusk[2]);
  expect((dusk[0] * WEST[0] + dusk[2] * WEST[1]) / l).toBeGreaterThan(0.98);
  expect(discovery('cap').note).toContain('couchant');
});

it('raconte le départ d’après la partie', () => {
  const t = { days: 4.2, night: false, raft: full, pages: 3, cabin: true, found: 30, total: 45 };
  expect(epilogue(t).lines[0]).toContain('5e jour');
  const odd = raftState([...base, sail, helm, algue, algue, algue, algue, algue]);
  expect(odd.hover).toBeGreaterThan(0);
  expect(epilogue({ ...t, raft: odd }).lines).not.toEqual(epilogue(t).lines);
  expect(fitsRaft(helm)).toBe(true);
});

it('mange en route juste ce qu’il faut, les salaisons d’abord', () => {
  const salted = make(igname, igname, sel), bag = [{ matter: baies, count: 9 }, { matter: salted, count: 1 }, { matter: bois, count: 4 }];
  const eaten = eatenOnTheWay(bag);
  expect(eaten[0]).toBe(salted);
  expect(eaten).not.toContain(bois);
  const left = bag.map((s) => ({ ...s, count: s.count - eaten.filter((m) => m === s.matter).length }));
  expect(rations(bag) - rations(left)).toBeGreaterThanOrEqual(RATIONS);
  expect(rations(bag) - rations(left)).toBeLessThan(RATIONS + 1);
});
