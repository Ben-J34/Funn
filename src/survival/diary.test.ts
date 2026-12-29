import { expect, it } from 'vitest';
import { Diary, LEAVES, wakes } from './diary';

it('réunit la journée en quelques phrases, sans se répéter', () => {
  const d = new Diary();
  d.note(3.2, 'trouve', 'Couteau');
  d.note(3.3, 'trouve', 'Torche');
  d.note(3.3, 'trouve', 'Torche');
  d.note(3.4, 'prise', 'un bar de 2,3 kg');
  d.note(5.1, 'signe', 'La mer s’est retirée.');
  expect(d.pages()).toEqual([
    { title: 'Jour 6, saison rousse', lines: ['La mer s’est retirée.'] },
    { title: 'Jour 4, saison claire', lines: ['Nouveau au carnet : Couteau et Torche.', 'Au bout de la ligne : un bar de 2,3 kg.'] },
  ]);
  expect(d.recap(6.3, ['Au four, une fournée est faite.'])).toBe('Jour 7, saison rousse. Hier, la mer s’est retirée. Au four, une fournée est faite.');
  expect(new Diary().recap(0.2, [])).toBe('Jour 1, saison claire.');
});

it('se relit, borne sa taille et ignore ce qui est abîmé', () => {
  const d = new Diary(), again = new Diary();
  for (let i = 0; i < LEAVES + 20; i++) d.note(i, 'vu', 'Crabe');
  expect(d.leaves.length).toBe(LEAVES);
  again.restore(JSON.parse(JSON.stringify(d)));
  expect(again.pages()).toEqual(d.pages());
  again.restore([null, { day: 'x', notes: [] }, { day: 2, notes: [['vu', 3], ['faux', 'a'], ['vu', 'Bar']] }]);
  expect(again.leaves).toEqual([{ day: 2, notes: [['vu', 'Bar']] }]);
  again.restore('rien');
  expect(again.leaves.length).toBe(1);
});

it('ne pense à voix haute qu’une fois par matin', () => {
  expect(wakes(0.2, -1)).toBe(false);
  expect(wakes(1.03, 0)).toBe(false);
  expect(wakes(1.1, 0)).toBe(true);
  expect(wakes(1.2, 1)).toBe(false);
  expect(wakes(2.7, 1)).toBe(false);
});
