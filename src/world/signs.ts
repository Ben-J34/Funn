import type { Sign } from '../survival/meeting';

/**
 * Les gestes des habitants, en angles d'os. Décrits pour le bras droit ; le gauche s'en déduit en miroir.
 * Bras : [lever (négatif), tourner vers l'intérieur, écarter (négatif)] ; coude : plier (négatif) ; poignet : [plier, tourner la paume, pencher].
 */
/** Ce que l'on fait sans rien vouloir dire, ou en causant. */
export type Idle = 'etire' | 'visiere' | 'tete' | 'hanches' | 'bras' | 'essuie' | 'chauffe';
export type Gesture = Sign | Idle | 'bavarde' | 'designe' | 'rire' | 'cogne' | 'beche' | 'guette';
export interface Arm { up: [number, number, number]; bend: number; wrist: [number, number, number] }
interface Pose {
  seconds: number;
  right: Arm;
  /** Sans lui, le bras gauche reste à ce qu'il porte. */
  left?: Arm;
  /** Ce qui bouge dans le geste ; `t` en secondes. */
  play?: (t: number, right: Arm, left: Arm) => void;
  /** Tête : hocher, secouer, incliner. */
  nod?: (t: number) => number;
  shake?: (t: number) => number;
  /** Doigts : tendus à 1, à demi repliés au repos à 0, refermés en dessous. */
  open?: number;
  /** Buste penché, genoux pliés. */
  bow?: number;
  crouch?: number;
  /** Se fait l'outil en main. */
  tool?: true;
}

const { sin, abs, max } = Math;
const arm = (up: Arm['up'], bend: number, wrist: Arm['wrist'] = [0, 0, 0]): Arm => ({ up, bend, wrist });
/** Un coup : de 0, posé, à 1, levé ; il monte en une seconde et tombe en un cinquième. */
const swing = (t: number): number => {
  const c = (t % 1.3) / 1.3;
  return c < 0.78 ? 0.5 - 0.5 * Math.cos((c / 0.78) * Math.PI) : Math.max(0, 1 - ((c - 0.78) / 0.14) ** 2);
};
/** Les deux mains devant soi, à hauteur de taille. */
const front = (turn = 0, high = 0): Arm => arm([-0.42 - high, 0.35, -0.12], -1.35, [0, turn, 0]);
/** Le bras qui tient ce qu'on propose. */
export const HOLDING = arm([-0.18, 0.15, -0.1], -1.2, [0, 1.2, 0]);

export const SIGNS: Record<Gesture, Pose> = {
  salut: { seconds: 2.4, open: 1, right: arm([-0.75, 0, -0.3], -1.85, [0, -1.4, 0]), nod: (t) => max(0, sin((t - 1) * 3)) * 0.14 },
  oui: { seconds: 1.4, right: arm([0, 0, 0], -0.1), nod: (t) => abs(sin(t * 4.5)) * 0.2 },
  non: { seconds: 1.8, open: 1, right: arm([-0.5, 0, -0.1], -1.5, [-0.7, -1.2, 0]), play: (t, r) => (r.up[1] += sin(t * 6) * 0.12), shake: (t) => sin(t * 5.5) * 0.22 },
  coeur: { seconds: 3, open: 0.8, right: arm([-0.32, 0.85, -0.12], -1.85, [0, 0.2, 0]), nod: (t) => max(0, sin(t * 1.1)) * 0.24, bow: 0.06 },
  encore: { seconds: 2.4, open: 0.4, right: arm([-0.6, 0, -0.05], -1.05, [0, 1.5, 0]), play: (t, r) => (r.bend += sin(t * 5) * 0.07) },
  recul: { seconds: 2, open: 1, right: arm([-0.95, 0, -0.12], -1.25, [-0.5, -1.3, 0]), left: arm([-0.95, 0, -0.12], -1.25, [-0.5, -1.3, 0]), shake: (t) => sin(t * 6) * 0.12, bow: -0.1 },
  tendre: { seconds: 2, open: 0.6, right: arm([-0.75, 0.1, 0], -0.6, [0, 1.4, 0]), nod: (t) => max(0, sin(t * 3)) * 0.12, bow: 0.08 },
  ramasser: { seconds: 1.8, right: arm([-1.0, 0.15, 0], -0.25), bow: 0.72, crouch: 0.3 },
  noue: {
    seconds: 3.4, right: front(), left: front(),
    // Les mains se croisent, puis tirent d'un coup de chaque côté.
    play: (t, r, l) => {
      const c = t % 1.7, round = c < 1.1 ? 1 : 0, pull = c > 1.1 ? sin((c - 1.1) * 5.2) : 0;
      r.up[1] += round * (0.18 + sin(c * 9) * 0.12) - pull * 0.45;
      l.up[1] += round * (0.18 - sin(c * 9) * 0.12) - pull * 0.45;
      r.bend += sin(c * 9) * 0.12 * round;
      l.bend -= sin(c * 9) * 0.12 * round;
    },
  },
  tranche: { seconds: 2.8, tool: true, right: front(0, 0.12), left: front(1.4), play: (t, r) => (r.bend -= max(0, sin(t * 4.4)) * 0.5 - 0.12), nod: (t) => max(0, -sin(t * 4.4)) * 0.06 },
  souffle: { seconds: 3, right: arm([-0.75, 0.75, -0.25], -2.0), play: (t, r) => (t > 1.9 && (r.up = [-1.3, -0.1, -0.05], r.bend = -0.15)), nod: (t) => (t < 1.9 ? 0.08 : 0) },
  etend: { seconds: 3.2, right: front(-0.4), left: front(-0.4), play: (t, r, l) => ((r.up[1] = l.up[1] = 0.1 - sin(t * 2.4) * 0.42), (r.wrist[0] = l.wrist[0] = -0.2)), nod: () => 0.16 },
  petrit: { seconds: 3.2, right: front(), left: front(), play: (t, r, l) => ((r.bend += sin(t * 6) * 0.2), (l.bend -= sin(t * 6) * 0.2), (r.wrist[0] = 0.5 + sin(t * 6) * 0.3), (l.wrist[0] = 0.5 - sin(t * 6) * 0.3)), nod: () => 0.18 },
  pince: { seconds: 3, right: arm([-0.5, 0.75, -0.2], -1.95), play: (t, r) => (r.bend = t < 1.2 ? -1.35 : -1.95), nod: (t) => (t < 1.2 ? 0.16 : -0.04) },
  mange: { seconds: 2.8, right: arm([-0.75, 0.62, -0.2], -2.15), play: (t, r) => (r.bend += (1 - abs(sin(t * 2.4))) * 0.5) },
  dresse: { seconds: 3, right: arm([-1.0, 0.1, 0], -1.0), left: arm([-0.55, 0.1, 0], -1.0), play: (t, r) => (r.up[0] = -0.75 - max(0, sin(t * 1.15)) * 1.1), nod: (t) => -max(0, sin(t * 1.15)) * 0.22 },
  // L'outil monte lentement, et retombe d'un coup.
  // La hampe plantée devant soi, l'autre main au-dessus des yeux.
  guette: { seconds: 5, tool: true, right: arm([-0.55, 0.05, -0.18], -1.1), left: arm([-1.45, 0.75, -0.5], -2.05, [0, 0.9, 0]), shake: (t) => sin(t * 0.8) * 0.35, bow: 0.05 },
  cogne: { seconds: 3.6, tool: true, right: arm([-0.9, 0.12, -0.12], -1.2), left: arm([-0.55, 0.45, -0.05], -1.15), play: (t, r) => ((r.up[0] = -0.55 - swing(t) * 1.25), (r.bend = -0.75 - swing(t) * 0.9)), nod: (t) => 0.12 - swing(t) * 0.12, bow: 0.12 },
  beche: { seconds: 4, tool: true, right: arm([-0.9, 0.2, -0.05], -0.9), left: arm([-0.75, 0.5, 0], -0.75), play: (t, r, l) => ((r.up[0] = -0.5 - swing(t) * 1.1), (r.bend = -0.45 - swing(t) * 0.8), (l.up[0] = -0.45 - swing(t) * 0.9), (l.bend = -0.6 - swing(t) * 0.7)), nod: () => 0.2, bow: 0.42, crouch: 0.12 },
  etire: { seconds: 3.2, open: 0.9, right: arm([-2.75, 0.1, -0.12], -0.5), left: arm([-2.75, 0.1, -0.12], -0.5), play: (t, r, l) => (r.bend = l.bend = -0.9 + sin(t) * 0.6), nod: () => -0.22, bow: -0.14 },
  visiere: { seconds: 4.2, open: 0.8, right: arm([-1.45, 0.75, -0.5], -2.05, [0, 0.9, 0]), shake: (t) => sin(t * 0.9) * 0.3, bow: 0.04 },
  tete: { seconds: 2.6, right: arm([-1.75, 0.35, -0.5], -2.2), play: (t, r) => (r.bend += sin(t * 9) * 0.09), nod: () => 0.14, shake: () => 0.1 },
  hanches: { seconds: 6, right: arm([0.72, 0.22, -0.8], -1.42), left: arm([0.72, 0.22, -0.8], -1.42), bow: -0.05 },
  bras: { seconds: 8, right: arm([-0.42, 0.95, -0.12], -1.62), left: arm([-0.34, 0.95, -0.12], -1.5) },
  essuie: { seconds: 2.4, right: arm([-1.35, 0.6, -0.45], -2.15, [0, 0.4, 0]), play: (t, r) => (r.up[1] = 0.9 - sin(t * 1.3) * 0.7), nod: () => 0.1 },
  chauffe: { seconds: 5, open: 0.9, right: arm([-0.62, 0.12, -0.02], -0.85, [-0.5, -1.2, 0]), left: arm([-0.62, 0.12, -0.02], -0.85, [-0.5, -1.2, 0]), play: (t, r, l) => ((r.up[1] += sin(t * 3) * 0.06), (l.up[1] += sin(t * 3) * 0.06)), nod: () => 0.12, bow: 0.1 },
  bavarde: { seconds: 2.8, open: 0.7, right: arm([-0.42, 0.1, -0.16], -1.4, [0, 1.1, 0]), play: (t, r) => ((r.bend += sin(t * 4.3) * 0.18), (r.up[1] += sin(t * 2.7) * 0.16)), nod: (t) => sin(t * 3.1) * 0.05 },
  designe: { seconds: 2.6, open: 0.5, right: arm([-1.32, 0, -0.08], -0.12), nod: (t) => max(0, sin(t * 3)) * 0.08 },
  rire: { seconds: 2.2, right: arm([-0.35, 0.8, -0.12], -1.55), nod: (t) => -0.1 + abs(sin(t * 7)) * 0.08, bow: 0.08 },
  colle: { seconds: 2.8, right: arm([-0.6, 0.3, -0.12], -1.75, [0, 0.4, 0]), play: (t, r) => (r.wrist[1] += sin(t * 5) * 0.4), nod: () => 0.1 },
};

/** Pose des bras à l'instant `t` ; le bras gauche garde `carry` si le geste ne le demande pas. */
export function armsAt(sign: Gesture, t: number, carry: Arm): { right: number[]; left: number[] } {
  const p = SIGNS[sign], copy = (a: Arm): Arm => ({ up: [...a.up], bend: a.bend, wrist: [...a.wrist] }), r = copy(p.right), l = copy(p.left ?? carry);
  p.play?.(t, r, l);
  const flat = (a: Arm, k: 1 | -1) => [a.up[0], a.up[1] * k, a.up[2] * k, a.bend, a.wrist[0], -a.wrist[1] * k, a.wrist[2] * k];
  return { right: flat(r, 1), left: flat(l, -1) };
}
