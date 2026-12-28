import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { BASES } from './matter';
import { MAX_RAFT_PARTS, paceUnder, raftSpot, raftState } from './raft';

it('va plus vite et plus haut avec de l’instable', () => {
  const { bois, liane, algue } = BASES;
  const f = assemble([bois, bois, bois, liane]).item;
  const plain = raftState([f, f, f, liane, liane]);
  const odd = raftState([f, f, f, liane, liane, algue, algue, algue, algue]);
  expect(odd.speed).toBeGreaterThan(plain.speed);
  expect(odd.hover).toBeGreaterThan(plain.hover);
});

it('avance mieux avec le vent, et avance toujours', () => {
  const sailed = { speed: 4.3, sails: 2 }, bare = { speed: 1.7, sails: 0 };
  expect(paceUnder(sailed, 1, 1)).toBeGreaterThan(paceUnder(sailed, 0, 1));
  expect(paceUnder(sailed, 0, 1)).toBeGreaterThan(paceUnder(sailed, -1, 1));
  expect(paceUnder(sailed, -1, 0.7)).toBeGreaterThan(bare.speed);
  // Sans voile, le vent ne change rien.
  expect(paceUnder(bare, 1, 1.9)).toBe(bare.speed);
});

it('trouve toujours une place à une meilleure pièce', () => {
  const { bois, liane, bambou, toile } = BASES;
  const solid = assemble([bois, bois, bois, liane]).item, hollow = assemble([bambou, bambou, bambou, liane]).item, sail = assemble([toile, toile, bois, liane]).item;
  const base = [solid, solid, solid, liane, liane];
  expect(raftSpot(base, hollow)).toBe(-1);
  // Cinq flotteurs de front : le creux prend la place d'un plein, jamais l'inverse.
  const wide = [solid, solid, hollow, solid, solid, liane, liane];
  expect(raftSpot(wide, hollow)).toBe(0);
  expect(raftSpot(wide, solid)).toBeNull();
  expect(raftSpot(Array(5).fill(hollow), hollow)).toBeNull();
  // Un pont encombré de liens fait encore place à une voile, sans se défaire.
  const crowded = [solid, solid, solid, ...Array(MAX_RAFT_PARTS - 3).fill(liane)], at = raftSpot(crowded, sail)!;
  expect(crowded[at]).toBe(liane);
  expect(raftState(crowded.map((p, i) => (i === at ? sail : p))).ready).toBe(true);
  expect(raftSpot(crowded, liane)).toBeNull();
  expect(raftSpot([...base, sail, sail], sail)).toBeNull();
});
