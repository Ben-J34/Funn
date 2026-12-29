import { expect, it } from 'vitest';
import { BASES } from '../craft/matter';
import { STOCK, TROUGH, breedOn, feed, founded, given, hungry, readHerd, room, take, tempts } from './herd';

it('n’accepte que des plantes', () => {
  const { baies, liane, fougere, epis, igname, chair, poisson, algue, pierre, bois, peau } = BASES;
  expect([baies, liane, fougere, epis, igname].map(tempts)).toEqual([true, true, true, true, true]);
  expect([chair, poisson, algue, pierre, bois, peau].some(tempts)).toBe(false);
});

it('donne quand l’auge est pleine, attend quand elle est vide', () => {
  const h = founded('rale', 10);
  expect([hungry(h, 10), given(h, 11)]).toEqual([true, 0]);
  while (feed(h, 10));
  expect(h.fed).toBeGreaterThan(10 + TROUGH - 1);
  expect(given(h, 11.2)).toBe(2);
  take(h, 1, 11.2);
  expect(given(h, 11.2)).toBe(1);
  // Une longue absence : pas plus de deux par tête, et rien de perdu ensuite.
  expect(given(h, 40)).toBe(2);
  take(h, 2, 40);
  expect(given(h, 40)).toBe(0);
  feed(h, 40);
  expect(hungry(h, 40.1)).toBe(false);
  expect(given(h, 40.3)).toBe(0);
  expect(given(h, 40.6)).toBe(1);
});

it('se multiplie à deux, jusqu’à ce que l’enclos soit plein', () => {
  const h = founded('lapin', 5);
  const live = (from: number, to: number) => { let n = 0; for (let d = from; d <= to; d += 0.25) { while (feed(h, d)); n += breedOn(h, d); } return n; };
  expect(live(5, 12)).toBe(0);
  h.n = 2;
  h.grow = 12;
  expect(live(12, 14)).toBe(1);
  live(14, 40);
  expect(h.n).toBe(STOCK.lapin.most);
  expect([room(h, 'lapin'), room(undefined, 'rale'), room(founded('rale', 1), 'chevre')]).toEqual([false, true, false]);
  // Le ventre vide, rien ne naît, et personne ne disparaît.
  const thin = { ...founded('chevre', 1), n: 2 };
  expect([breedOn(thin, 60), thin.n]).toEqual([0, 2]);
});

it('relit un troupeau, ou l’oublie s’il est illisible', () => {
  const h = founded('chevre', 3);
  expect(readHerd(JSON.parse(JSON.stringify(h)))).toEqual(h);
  for (const bad of [undefined, null, {}, { ...h, species: 'loup' }, { ...h, n: 0 }, { ...h, fed: 'x' }]) expect(readHerd(bad)).toBeUndefined();
  expect(readHerd({ ...h, n: 99 })!.n).toBe(STOCK.chevre.most);
});
