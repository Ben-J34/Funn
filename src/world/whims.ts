import type { Who } from '../survival/meeting';
import type { Guest } from '../survival/village';
import { rootOf, type KinId } from '../survival/kin';
import type { Gesture, Idle } from './signs';

/**
 * L'imprévu chez les gens : chacun a son allure et ses manies, et l'on ne sait jamais ce qu'il fera ensuite.
 * Seules les humeurs se tirent au sort. Ce qui compte (confiance, manques, travail) reste réglé dans `survival/`.
 */
export const dice = { roll: Math.random };
export const between = (a: number, b: number): number => a + (b - a) * dice.roll();

/** Tire selon des poids, en évitant de refaire deux fois de suite la même chose. */
export function pick<T extends string>(weights: Partial<Record<T, number>>, last: T | null = null): T | null {
  const all = (Object.entries(weights) as [T, number][]).filter(([k, w]) => w > 0 && k !== last), sum = all.reduce((n, [, w]) => n + w, 0);
  let r = dice.roll() * sum;
  for (const [k, w] of all) if ((r -= w) <= 0) return k;
  return all.at(-1)?.[0] ?? (last !== null && weights[last] ? last : null);
}

/** Tempérament : pas plus ou moins vif, envie de marcher, de causer, de remuer, et ses manies. */
export interface Temper { brisk: number; roam: number; chat: number; fidget: number; habits: Partial<Record<Idle, number>> }
const NATURE: Record<Who | Guest, Temper> = {
  ancienne: { brisk: 0.76, roam: 0.35, chat: 1.2, fidget: 0.7, habits: { dos: 4, jointes: 3, visiere: 2, menton: 1 } },
  pecheur: { brisk: 1, roam: 1, chat: 0.7, fidget: 1, habits: { visiere: 4, hanches: 2, etire: 2, tete: 1, bras: 1.5 } },
  vanniere: { brisk: 1.05, roam: 0.7, chat: 1.3, fidget: 1.2, habits: { etire: 2, hanches: 3, visiere: 1, essuie: 2, menton: 1.5 } },
  passeur: { brisk: 0.95, roam: 1.1, chat: 0.6, fidget: 0.8, habits: { visiere: 4, bras: 3, etire: 1, dos: 1.5 } },
  semeuse: { brisk: 1.1, roam: 0.8, chat: 1.2, fidget: 1.2, habits: { essuie: 4, etire: 2, hanches: 2, jointes: 1 } },
  charpentier: { brisk: 0.92, roam: 0.6, chat: 0.9, fidget: 1, habits: { bras: 3, hanches: 3, essuie: 2, tete: 2, menton: 2 } },
  potiere: { brisk: 0.88, roam: 0.6, chat: 1.3, fidget: 1, habits: { essuie: 5, hanches: 3, etire: 1, jointes: 2 } },
  pisteur: { brisk: 1.12, roam: 1.4, chat: 0.5, fidget: 0.6, habits: { visiere: 5, bras: 1, menton: 2, tete: 1 } },
  tisseuse: { brisk: 1, roam: 0.7, chat: 1.35, fidget: 1.1, habits: { etire: 3, jointes: 3, bras: 1.5, menton: 1.5 } },
};
/** Le même, un peu autre à chaque visite : personne n'est toujours du même pied. */
export function temper(who: Who | Guest | KinId): Temper {
  const n = NATURE[rootOf(who)], some = () => between(0.7, 1.35);
  return { brisk: n.brisk * between(0.9, 1.1), roam: n.roam * some(), chat: n.chat * some(), fidget: n.fidget * some(), habits: n.habits };
}

/** Une durée qui n'est jamais la même : souvent courte, parfois longue. */
export const spell = (low: number, high: number): number => low + (high - low) * dice.roll() ** 1.8;

/** Comment il répond à qui s'approche. Courir sur quelqu'un le surprend. */
export function hello(friend: boolean, running: boolean): Gesture {
  if (running && dice.roll() < 0.4) return 'recul';
  return pick<Gesture>(friend ? { salut: 6, coeur: 2, oui: 1.5, rire: 1 } : { salut: 5, oui: 2.5, visiere: 1 })!;
}

/** Une réplique et ce qu'elle provoque, quand deux personnes causent. */
export const talk = (last: Gesture | null): Gesture => pick<Gesture>({ bavarde: 4, raconte: 3, designe: 1.5, grand: 1, compte: 0.8, hausse: 1.2, non: 0.8, oui: 0.8, rire: 1.2 }, last)!;
export function reply(): Gesture | null {
  const r = pick<Gesture | 'rien'>({ oui: 4, rire: 2, hausse: 1.2, non: 0.7, menton: 0.7, rien: 3 });
  return r === 'rien' ? null : r;
}
/** Ce qu'il fait en t'écoutant : presque rien, mais jamais figé. */
export const heed = (): Gesture => pick<Gesture>({ oui: 4, hausse: 1, hanches: 1.5, menton: 1 })!;
