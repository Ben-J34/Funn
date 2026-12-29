import { describe, expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { bake } from '../craft/kiln';
import { BASES as B } from '../craft/matter';
import { haggle, price, stall } from './barter';
import { eventAt, type Happening } from './events';
import { worth } from './meeting';

const visits: Happening[] = [];
for (let d = 0; d < 60; d += 0.05) {
  const h = eventAt('natte', d);
  if (h && h.n !== visits.at(-1)?.n) visits.push(h);
}

describe('troc de passage', () => {
  it('apporte trois choses différentes, les mêmes tant que la pirogue est là', () => {
    expect(visits.length).toBeGreaterThan(8);
    for (const h of visits) for (let era = 0; era < 9; era++) {
      const goods = stall(h, 77, era);
      expect(goods.length).toBe(3);
      expect(new Set(goods.map((g) => g.matter.key)).size).toBe(3);
      expect(stall(h, 77, era).map((g) => g.matter.key)).toEqual(goods.map((g) => g.matter.key));
      for (const g of goods) expect(price(g)).toBeGreaterThan(0);
    }
  });
  it('avance avec l’époque, sans la devancer de loin', () => {
    const seen = (era: number) => new Set(visits.flatMap((h) => Array.from({ length: 6 }, (_, s) => stall(h, s * 313, era)).flat()).map((g) => g.matter.key));
    expect(seen(0).has('ferbrut')).toBe(false);
    expect(seen(0).has('etain')).toBe(false);
    expect(seen(1).has('etain')).toBe(true);
    expect(seen(3).has('ferbrut')).toBe(true);
  });
  it('refuse sans rien prendre, et accepte ce qui vaut assez', () => {
    const g = { matter: B.sel, rare: 1.3 };
    // Rien de brut n'achète un métal.
    for (const m of Object.values(B)) expect(haggle(m, { matter: B.etain, rare: 2 }).done, m.name).toBe(false);
    expect(haggle(B.sel, g).done).toBe(false);
    const axe = assemble([assemble([B.silex, B.pierre]).item, B.bois, B.liane]).item;
    expect(haggle(axe, g).done).toBe(true);
    // Un geste juste fait passer une offre un peu courte.
    const near = { matter: B.sel, rare: (worth(axe) / Math.max(1, worth(B.sel))) * 1.1 };
    expect(haggle(axe, near).done).toBe(false);
    expect(haggle(axe, near, 1.25).done).toBe(true);
  });
  it('se paie avec ce que l’on sait faire à cette époque', () => {
    const cord = assemble([B.liane, B.liane]).item, axe = assemble([assemble([B.silex, B.pierre]).item, B.bois, cord]).item, jewel = assemble([B.nacre, B.nacre, cord]).item, pot = bake(assemble([B.argile, B.argile]).item)!;
    const best = [cord, axe, jewel, pot];
    for (const era of [0, 1, 2]) for (const h of visits) {
      const open = stall(h, 9, era).filter((g) => best.some((m) => haggle(m, g).done));
      expect(open.length, `époque ${era}, jour ${h.n}`).toBeGreaterThanOrEqual(2);
    }
  });
});
