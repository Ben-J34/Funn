import type { Matter } from '../craft/matter';
import type { Who } from '../survival/meeting';
import type { Guest } from '../survival/village';
import { rootOf, type KinId } from '../survival/kin';
import type { Gesture } from './signs';
import { between, dice } from './whims';

/**
 * Ce qui pousse chacun à faire ceci plutôt que cela. Sans Three.js.
 * Cinq envies montent avec le temps ; chaque occupation en apaise certaines. On fait ce qui presse le plus, au plus près,
 * selon l'heure et le temps qu'il fait : personne ne suit de ronde, et chacun a pourtant sa journée.
 */
export type Drive = 'faim' | 'fatigue' | 'compagnie' | 'ouvrage' | 'curiosite';
export type Wants = Record<Drive, number>;
const DRIVES: Drive[] = ['faim', 'fatigue', 'compagnie', 'ouvrage', 'curiosite'];
/** Secondes pour qu'une envie passe de rien à tout. Une journée de clarté en dure près de huit cents. */
const FILL: Wants = { faim: 420, fatigue: 420, compagnie: 260, ouvrage: 110, curiosite: 280 };

/** Une étape : aller là, y faire cela un moment, en repartir les mains pleines ou vides. */
export interface Step {
  x: number; z: number; yaw: number;
  /** Gestes de la tâche, au hasard ; sans eux, on se donne une contenance. */
  acts?: Gesture[];
  /** Combien de temps, en secondes. */
  long: number;
  /** Accroupi, de 0 à 1. */
  squat?: number;
  /** Canne en main. */
  rod?: boolean;
  /** Outil dont il se sert ; il reste ensuite à sa ceinture. */
  tool?: Matter;
  /** Ce qu'il emporte en partant ; `null` : il pose ce qu'il portait. */
  take?: Matter | null;
  /** Une fois l'étape faite. */
  done?: () => void;
}
export interface Chore {
  id: string;
  /** Ce qu'elle apaise, de 0 à 1. */
  eases: Partial<Wants>;
  /** Goût du moment : 1 d'ordinaire, davantage si c'est l'heure ou le lieu. */
  pull?: number;
  steps: Step[];
}

/** Personne n'a les mêmes besoins : au-dessus de 1, l'envie monte plus vite. */
const NEEDY: Record<Who | Guest, Partial<Wants>> = {
  ancienne: { fatigue: 1.5, compagnie: 1.2, curiosite: 0.7 },
  pecheur: { ouvrage: 1.2, curiosite: 1.2, compagnie: 0.8 },
  vanniere: { ouvrage: 1.2, compagnie: 1.2 },
  passeur: { curiosite: 1.4, compagnie: 0.7 },
  semeuse: { ouvrage: 1.25, compagnie: 1.15 },
  charpentier: { ouvrage: 1.3, faim: 1.2, compagnie: 0.9 },
  potiere: { ouvrage: 1.1, fatigue: 1.2, compagnie: 1.25 },
  pisteur: { curiosite: 1.6, compagnie: 0.6 },
  tisseuse: { compagnie: 1.3, curiosite: 0.8 },
};

/** On se lève avec un peu de tout, jamais dans le même ordre. */
export const wants = (): Wants => ({ faim: between(0.1, 0.6), fatigue: between(0, 0.3), compagnie: between(0.1, 0.6), ouvrage: between(0.5, 0.9), curiosite: between(0.1, 0.6) });

export function grow(w: Wants, who: Who | Guest | KinId, dt: number): void {
  for (const d of DRIVES) w[d] = Math.min(1, w[d] + (dt / FILL[d]) * (NEEDY[rootOf(who)][d] ?? 1));
}
export function ease(w: Wants, by: Partial<Wants>, share = 1): void {
  for (const d of DRIVES) w[d] = Math.max(0, w[d] - (by[d] ?? 0) * share);
}

/** Combien une occupation tente, là, maintenant. Une envie pressante pèse bien plus que deux petites. */
export function lure(w: Wants, c: Chore, far: number): number {
  const need = DRIVES.reduce((n, d) => n + (c.eases[d] ?? 0) * (w[d] ** 2 + 2.5 * Math.max(0, w[d] - 0.7)), 0);
  return need * (c.pull ?? 1) - far * 0.006;
}
/** La plus tentante, à un peu d'humeur près ; jamais deux fois de suite la même s'il y a autre chose. */
export function choose(w: Wants, all: Chore[], at: { x: number; z: number }, last: string | null): Chore | null {
  let best: Chore | null = null, top = -Infinity;
  for (const c of all) {
    const [s] = c.steps, far = s ? Math.hypot(s.x - at.x, s.z - at.z) : 0;
    const score = lure(w, c, far) + 0.22 * dice.roll() - (c.id === last ? 0.45 : 0);
    if (score > top) [top, best] = [score, c];
  }
  return best;
}

/** Qui s'entend avec qui : on cherche d'abord ceux que l'on aime bien. */
const DEAR: [Who | Guest, Who | Guest, number][] = [
  ['pecheur', 'passeur', 1.8], ['vanniere', 'semeuse', 1.8], ['ancienne', 'charpentier', 1.5], ['ancienne', 'vanniere', 1.3], ['ancienne', 'semeuse', 1.4], ['pecheur', 'vanniere', 1.2], ['passeur', 'charpentier', 0.7], ['passeur', 'semeuse', 1.2],
  ['potiere', 'tisseuse', 1.7], ['potiere', 'ancienne', 1.5], ['pisteur', 'passeur', 1.5], ['pisteur', 'pecheur', 1.3], ['tisseuse', 'vanniere', 1.8], ['tisseuse', 'charpentier', 1.4], ['pisteur', 'potiere', 0.8],
];
export function fond(p: Who | Guest | KinId, q: Who | Guest | KinId): number {
  const a = rootOf(p), b = rootOf(q);
  // La famille d'abord.
  return a === b ? 1.6 : DEAR.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2] ?? 1;
}
