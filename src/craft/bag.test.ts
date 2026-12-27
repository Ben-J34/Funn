import { expect, it } from 'vitest';
import { Bag } from './bag';
import { BASES } from './matter';

it('prend tout ou rien', () => {
  const bag = new Bag();
  bag.add(BASES.pierre);
  bag.add(BASES.liane, 2);
  expect(bag.take([BASES.pierre, BASES.pierre])).toBe(false);
  expect(bag.count('pierre')).toBe(1);
  expect(bag.take([BASES.pierre, BASES.liane])).toBe(true);
  expect(bag.count('pierre')).toBe(0);
  expect(bag.count('liane')).toBe(1);
});

it('se sauvegarde et survit à une sauvegarde abîmée', () => {
  const bag = new Bag();
  bag.add(BASES.algue, 3);
  expect(Bag.restore(bag.serialize()).count('algue')).toBe(3);
  expect(Bag.restore('{pas du json').list()).toEqual([]);
  expect(Bag.restore('[{"count":2}]').list()).toEqual([]);
});
