import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { BASES } from './matter';
import { raftState } from './raft';

it('va plus vite et plus haut avec de l’instable', () => {
  const { bois, liane, algue } = BASES;
  const f = assemble([bois, bois, bois, liane]).item;
  const plain = raftState([f, f, f, liane, liane]);
  const odd = raftState([f, f, f, liane, liane, algue, algue, algue, algue]);
  expect(odd.speed).toBeGreaterThan(plain.speed);
  expect(odd.hover).toBeGreaterThan(plain.hover);
});
