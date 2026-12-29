import { BASES, type Matter } from '../craft/matter';
import { draw } from './eras';
import { farNumber, farOf } from './isles';

/**
 * Le monde continue sans toi : une île lointaine que l'on a trouvée peut se peupler. Quelqu'un y tire sa coque, allume un feu, ouvre la terre ;
 * d'autres suivent. Sans Three.js : tout se déduit de la graine et du jour où l'on y a posé le pied. On le découvre en revenant.
 */
export type Step = 'grenier' | 'feu' | 'tente' | 'gens' | 'champ' | 'puits' | 'cabane' | 'atelier' | 'enclos' | 'lampe' | 'four' | 'fumoir';
/** Une chose de plus, et le jour où elle est faite. */
export interface Stage { day: number; what: Step }
export interface Colony {
  /** Jour où une fumée s'élève pour la première fois. */
  from: number;
  stages: readonly Stage[];
  /** Ce que l'on y a, et nulle part ailleurs : c'est ce qu'ils rendent quand on leur donne. */
  goods: readonly Matter[];
}

/** Toujours dans cet ordre : de quoi garder, de quoi se chauffer, de quoi dormir ; la terre ensuite. */
const FIRST: [number, Step][] = [[0, 'grenier'], [0, 'feu'], [0, 'tente'], [0, 'gens'], [0.9, 'champ'], [1.8, 'puits'], [2.6, 'cabane'], [3.2, 'gens'], [4.2, 'champ'], [5, 'gens'], [5.8, 'atelier'], [7, 'cabane']];
/** La suite dépend de qui l'on est. */
const THEN: Step[] = ['enclos', 'lampe', 'four', 'fumoir', 'champ'];
const PACE = 1.3;
/** Puis d'autres encore, de moins en moins vite ; au-delà, le village grandit selon ses propres moyens. */
const MORE: Step[] = ['cabane', 'gens', 'gens', 'champ'];
const ROUNDS = 4;

/** Graine de ce village-là : ni les visages ni les ouvrages de chez toi. */
export const townSeed = (seed: number, id: string): number => {
  const n = farNumber(id);
  return n ? (seed + n * 7919) >>> 0 : seed;
};

/** Ce qu'un coup de main avance leurs ouvrages, en jours ; et combien de fois cela compte. */
const LEAP = 0.9;
export const HELPS = 40;
/** Qui s'installe sur l'île de rang `n`, découverte le jour `since` ; null si elle reste seule. `help` : les fois où tu leur as donné ce qui manquait. */
export function colonyOf(seed: number, n: number, since: number, help = 0): Colony | null {
  const roll = (k: number) => draw(seed, 5200 + n, k);
  // La première que l'on trouve finit toujours par attirer quelqu'un ; ensuite, deux sur trois.
  if (n > 1 && roll(0) > 0.67) return null;
  const from = since + 2.6 + 2.6 * roll(1), stages = FIRST.map(([d, what]): Stage => ({ day: from + d * (0.85 + 0.3 * roll(2)), what })), left = [...THEN];
  for (let k = 0; left.length; k++) stages.push({ day: stages.at(-1)!.day + PACE * (0.8 + 0.5 * roll(20 + k)), what: left.splice(Math.floor(roll(10 + k) * left.length), 1)[0] });
  for (let k = 0; k < ROUNDS; k++) for (const [i, what] of MORE.entries()) stages.push({ day: stages.at(-1)!.day + (1 + 0.45 * k) * (0.7 + 0.6 * roll(40 + k * 4 + i)), what });
  const { kin, ores } = farOf(seed, n);
  for (const s of help ? stages : []) s.day = Math.max(from, s.day - LEAP * Math.min(HELPS, help));
  return { from, stages, goods: [...kin, ...[...new Set(ores)].map((id) => BASES[id])] };
}

/** Ce qui les porte : une pirogue d'abord ; deux coques quand on a un établi ; un voilier quand le village a pris ses aises. */
export type Boat = 'pirogue' | 'double' | 'voilier';
const AFLOAT = 19;
export function boatOf(c: Colony, days: number): Boat {
  const done = c.stages.filter((s) => s.day <= days);
  return done.length >= AFLOAT ? 'voilier' : done.some((s) => s.what === 'atelier') ? 'double' : 'pirogue';
}

/** Y a-t-il une fumée, là-bas ? */
export const smoking = (seed: number, id: string, since: number | undefined, days: number): boolean => {
  const n = farNumber(id), c = n && since !== undefined ? colonyOf(seed, n, since) : null;
  return !!c && days >= c.from;
};

/** Ce qu'une pirogue peut rapporter des îles où quelqu'un vit : une chose propre à chacune. */
export const cargo = (seed: number, lands: Partial<Record<string, { since?: number }>>, days: number): Matter[] =>
  Object.entries(lands).sort(([a], [b]) => farNumber(a)! - farNumber(b)!).flatMap(([id, g]) => (smoking(seed, id, g?.since, days) ? farOf(seed, farNumber(id)!).kin.slice(0, 1) : []));

/** Dons reçus avant que l'on se connaisse, et combien l'on rend par jour, au plus. */
export const TRUSTED = 2;
const A_DAY = 3;
export interface Ties { warm: number; day: number; n: number }
/** On leur a donné quelque chose. Une fois sur deux, on ne repart pas les mains vides. */
export function thank(t: Ties, c: Colony, seed: number, days: number): Matter | null {
  const today = Math.floor(days);
  if (t.day !== today) Object.assign(t, { day: today, n: 0 });
  if (++t.warm % 2 || t.n >= A_DAY || !c.goods.length) return null;
  t.n++;
  return c.goods[Math.floor(draw(seed, 5400, t.warm) * c.goods.length)];
}
export function readTies(v: unknown): Ties | undefined {
  const o = v as Partial<Ties> | undefined, ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  return o && ok(o.warm) && ok(o.day) && ok(o.n) ? { warm: o.warm, day: o.day, n: o.n } : undefined;
}

export const SMOKE = (name: string): string => `Une fumée, très loin, du côté de ${name}. Il n’y en avait pas avant.`.replace('de le ', 'du ');
export const LANDED = 'Une voile étroite a touché terre pendant que tu regardais ailleurs. Quelqu’un décharge, sans se presser.';
