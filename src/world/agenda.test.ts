import { afterEach, expect, it } from 'vitest';
import { rng } from '../core/noise';
import { FOLK } from '../survival/meeting';
import { GUESTS } from '../survival/village';
import { choose, ease, fond, grow, lure, wants, type Chore } from './agenda';
import { dice } from './whims';

afterEach(() => void (dice.roll = Math.random));
const at = (x: number) => [{ x, z: 0, yaw: 0, long: 20 }];
const life: Chore[] = [
  { id: 'metier', eases: { ouvrage: 0.8 }, steps: at(5) }, { id: 'autre', eases: { ouvrage: 0.8 }, steps: at(6) }, { id: 'repas', eases: { faim: 1 }, steps: at(2) },
  { id: 'repos', eases: { fatigue: 0.9 }, steps: at(1) }, { id: 'causer', eases: { compagnie: 0.9 }, steps: at(3) }, { id: 'tour', eases: { curiosite: 0.9 }, steps: at(12) },
];

it('fait de tout dans une journée, son métier d’abord, et ne laisse rien le tenailler', () => {
  for (const who of [...FOLK, ...GUESTS]) {
    dice.roll = rng(who.length * 7);
    const w = wants(), count: Record<string, number> = {};
    let last: string | null = null, long = 0;
    for (let t = 0; t < 780 * 3; t += 32) {
      const c: Chore = choose(w, life, { x: 0, z: 0 }, last)!;
      count[c.id] = (count[c.id] ?? 0) + 1;
      last = c.id;
      ease(w, c.eases);
      grow(w, who, 32);
      if (Math.max(w.faim, w.fatigue, w.compagnie) > 0.98) long += 32;
    }
    expect(Object.keys(count).sort(), who).toEqual(['autre', 'causer', 'metier', 'repas', 'repos', 'tour']);
    expect(count.metier + count.autre, who).toBeGreaterThan(count.repas * 1.5);
    // Une envie peut attendre un peu ; jamais une journée.
    expect(long, who).toBeLessThan(120);
  }
});

it('cède à ce qui presse, et ne traverse pas l’île pour si peu', () => {
  const w = { faim: 0.95, fatigue: 0.1, compagnie: 0.3, ouvrage: 0.5, curiosite: 0.2 };
  expect(lure(w, life[2], 5)).toBeGreaterThan(lure(w, life[0], 5));
  expect(lure(w, life[0], 5)).toBeGreaterThan(lure(w, life[0], 40));
  expect(lure(w, { ...life[0], pull: 2 }, 5)).toBeGreaterThan(lure(w, life[0], 5));
});

it('a ses préférences, et elles sont partagées', () => {
  for (const a of [...FOLK, ...GUESTS]) for (const b of [...FOLK, ...GUESTS]) expect(fond(a, b)).toBe(fond(b, a));
  expect(fond('pecheur', 'passeur')).toBeGreaterThan(fond('passeur', 'charpentier'));
});
