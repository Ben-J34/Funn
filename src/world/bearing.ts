import { rootOf, type KinId } from '../survival/kin';
import type { Who } from '../survival/meeting';
import type { Guest } from '../survival/village';

/**
 * L'attitude de chacun, sans Three.js : comment il se tient, comment il marche. On doit le reconnaître de loin, à sa seule allure.
 */
export interface Bearing {
  /** Dos voûté (positif) ou cambré ; menton baissé ou levé, en radians. */
  stoop: number; chin: number;
  /** Bras : ampleur du balancement, écart au corps, coudes pliés. */
  swing: number; wide: number; elbow: number;
  /** Hanches et épaules qui tournent en marchant ; écart des pieds, pointes vers le dehors, longueur du pas, rebond. */
  sway: number; roll: number; stance: number; toes: number; step: number; bob: number;
  /** Déhanchement à l'arrêt, et secondes avant de changer de jambe. */
  slouch: number; rest: number;
  /** Vitesse et ampleur de ses gestes. */
  tempo: number; big: number;
}
const PLAIN: Bearing = { stoop: 0, chin: 0, swing: 1, wide: 0.05, elbow: 0.12, sway: 1, roll: 1, stance: 1, toes: 0.12, step: 1, bob: 1, slouch: 1, rest: 9, tempo: 1, big: 1 };
export const MANNER: Record<Who | Guest, Partial<Bearing>> = {
  // Sec et droit, le pas souple de qui marche sur le sable.
  pecheur: { swing: 1.1, slouch: 1.15, step: 1.04, rest: 11 },
  // Droite, les hanches qui tournent, un port de tête haut.
  vanniere: { stoop: -0.03, chin: -0.05, sway: 1.55, roll: 0.8, stance: 0.8, swing: 0.85, slouch: 1.3, toes: 0.08, tempo: 0.95 },
  // Voûtée, à petits pas prudents, le cou tendu pour voir.
  ancienne: { stoop: 0.2, chin: -0.14, swing: 0.4, elbow: 0.42, sway: 0.7, stance: 1.12, step: 0.78, bob: 0.7, slouch: 0.45, rest: 14, tempo: 0.82, big: 0.9 },
  // Il chaloupe : la terre ne bouge pas assez pour lui.
  passeur: { swing: 1.15, wide: 0.1, roll: 1.9, stance: 1.3, toes: 0.24, slouch: 1.05, rest: 8, big: 1.08 },
  semeuse: { stoop: 0.03, sway: 1.3, swing: 1, stance: 0.88, bob: 1.35, slouch: 1.1, rest: 6, tempo: 1.1 },
  // Lourd, large, les bras écartés du corps.
  charpentier: { stoop: 0.07, chin: 0.02, swing: 0.75, wide: 0.17, elbow: 0.26, roll: 1.5, stance: 1.32, toes: 0.26, step: 0.95, slouch: 0.7, rest: 12, tempo: 0.92, big: 1.05 },
  potiere: { sway: 1.25, swing: 0.9, stance: 0.95, slouch: 1.25, rest: 10, tempo: 0.95 },
  // Bas, long, penché en avant : il suit déjà quelque chose.
  pisteur: { stoop: 0.1, chin: -0.08, swing: 0.7, elbow: 0.34, sway: 0.8, roll: 0.5, stance: 0.85, toes: 0.02, step: 1.14, bob: 0.55, slouch: 0.8, rest: 5, tempo: 1.14 },
  tisseuse: { stoop: -0.02, chin: 0.03, sway: 1.45, swing: 0.8, stance: 0.8, bob: 1.1, slouch: 1.35, rest: 7, tempo: 1.05 },
};
/** Un proche tient de sa famille, à sa façon. */
export function bearingOf(who: Who | Guest | KinId, seed: number): Bearing {
  const b = { ...PLAIN, ...MANNER[rootOf(who)] };
  if (who === rootOf(who)) return b;
  const some = (n: number) => { const v = Math.sin(seed * 127.1 + n * 311.7) * 43758.5; return v - Math.floor(v) - 0.5; };
  return { ...b, stoop: b.stoop + some(1) * 0.08, chin: b.chin + some(2) * 0.08, swing: b.swing * (1 + some(3) * 0.5), wide: b.wide + some(4) * 0.06, sway: b.sway * (1 + some(5) * 0.5), roll: b.roll * (1 + some(6) * 0.6), stance: b.stance * (1 + some(7) * 0.2), step: b.step * (1 + some(8) * 0.12), bob: b.bob * (1 + some(9) * 0.4), slouch: b.slouch * (1 + some(10) * 0.4), rest: b.rest * (1 + some(11) * 0.6), tempo: b.tempo * (1 + some(12) * 0.16) };
}

/** Une valeur qui a du poids : elle part doucement, arrive doucement, et ne dépasse pas. */
export class Weight {
  speed = 0;
  constructor(public now = 0) {}
  /** `rate` : plus il est grand, plus on y va vite. */
  to(goal: number, rate: number, dt: number): number {
    const x = this.now - goal, k = Math.exp(-rate * dt), v = (this.speed + rate * x) * dt;
    this.now = goal + (x + v) * k;
    this.speed = (this.speed - rate * v) * k;
    return this.now;
  }
}
