import { expect, it } from 'vitest';
import { FISH_IDS } from '../craft/fish';
import { BEASTS, Bestiary, REALMS, weight } from './bestiary';

it('chaque poisson a sa page, et chaque page dit où et quand', () => {
  for (const id of FISH_IDS) expect(BEASTS.get(id)?.use, id).toBeTruthy();
  expect(BEASTS.size).toBe(REALMS.reduce((n, r) => n + r.beasts.length, 0));
  // L'indice ne vend pas le nom.
  for (const b of BEASTS.values()) {
    expect(b.where && b.when && b.life).toBeTruthy();
    expect(b.hint.toLowerCase()).not.toContain(b.name.toLowerCase());
  }
});

it('voir ouvre la page, prendre compte et garde le plus lourd', () => {
  const b = new Bestiary();
  expect(b.see('bar')).toBe(true);
  expect(b.see('bar')).toBe(false);
  expect(b.take('bar', 1.2)).toBe(false);
  expect(b.take('bar', 0.9)).toBe(false);
  expect(b.take('bar', 2.3)).toBe(true);
  b.take('crabe');
  expect(b.pages.get('bar')).toEqual({ n: 3, kg: 2.3 });
  expect(b.pages.get('crabe')).toEqual({ n: 1 });
});

it('se relit, et laisse de côté l’illisible', () => {
  const b = new Bestiary();
  b.restore({ sar: { n: 2, kg: 0.8 }, dragon: { n: 1 }, bar: { n: -1 }, raie: null, lapin: { n: 4, kg: 'lourd' } });
  expect(b.toJSON()).toEqual({ sar: { n: 2, kg: 0.8 }, lapin: { n: 4 } });
  const c = new Bestiary();
  c.restore(undefined);
  expect(c.pages.size).toBe(0);
});

it('dit les poids simplement', () => {
  expect(weight(0.083)).toBe('80 g');
  expect(weight(0.35)).toBe('350 g');
  expect(weight(2.34)).toBe('2,3 kg');
});
