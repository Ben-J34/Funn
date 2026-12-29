import { usesOf } from './assemble';
import type { Matter } from './matter';

/**
 * Ce qui va sur l'eau. Un radeau se construit : des flotteurs, puis des liens pour les tenir entre eux.
 * Une coque prend un jour sa place : la pirogue, qui ne tient debout qu'avec un flotteur au bout d'un bras, puis le voilier, bordé et cloué.
 */
/** Puis deux qui voient plus grand : deux pirogues sous un même plancher, et la goélette à deux mâts. */
export type Hull = 'pirogue' | 'double' | 'voilier' | 'goelette';
export type Craft = 'radeau' | Hull;
interface Trim {
  /** Comment on en parle. */
  the: string;
  a: string;
  /** Allure sans vent, et ce qu'ajoute chaque voile ; combien en portent. */
  base: number;
  sail: number;
  sails: number;
  floats: number;
  /** Ce que perd la voile vent debout. */
  close: number;
  load: number;
  /** Jours de mer d'une île à l'autre, et portions qu'il faut pour les passer. */
  days: number;
  rations: number;
}
export const CRAFTS: Record<Craft, Trim> = {
  radeau: { the: 'le radeau', a: 'au radeau', base: 1.7, sail: 1.3, sails: 2, floats: 5, close: 0.4, load: 0, days: 3, rations: 5 },
  pirogue: { the: 'la pirogue', a: 'à la pirogue', base: 2.7, sail: 2.6, sails: 1, floats: 1, close: 0.3, load: 75, days: 2, rations: 3 },
  double: { the: 'la pirogue double', a: 'à la pirogue double', base: 2.8, sail: 3.4, sails: 1, floats: 0, close: 0.26, load: 140, days: 2, rations: 3 },
  voilier: { the: 'le voilier', a: 'au voilier', base: 2.5, sail: 2.3, sails: 2, floats: 0, close: 0.16, load: 190, days: 1, rations: 2 },
  goelette: { the: 'la goélette', a: 'à la goélette', base: 2.6, sail: 1.9, sails: 3, floats: 0, close: 0.12, load: 340, days: 1, rations: 1 },
};
const HULLS: readonly string[] = ['pirogue', 'double', 'voilier', 'goelette'] satisfies Hull[];
export const isHull = (m: Matter): boolean => !!m.plan && HULLS.includes(m.plan);
/** Ce qu'un bateau porte pour être beau, ou pour être vu : une parure à la proue, une lampe au mât. Une de chaque. */
export const isTrim = (m: Matter): boolean => m.plan === 'parure' || m.plan === 'fanal';
export const craftOf = (parts: readonly Matter[]): Craft => (parts.find(isHull)?.plan as Craft | undefined) ?? 'radeau';
/** Une pirogue sans son flotteur roule ; un seul lien suffit à le tenir. */
const LASHED = 0.5;

export const FLOATS_NEEDED = 3;
export const HOLD_NEEDED = 1.1;
export const MAX_RAFT_PARTS = 12;

export interface RaftState {
  kind: Craft;
  floats: number;
  hold: number;
  ready: boolean;
  /** Mètres par seconde. */
  speed: number;
  /** Hauteur de vol au-dessus de l'eau : une matière instable allège le radeau. */
  hover: number;
  sails: number;
  /** Un gouvernail tient le cap. */
  helm: boolean;
  /** Kilos de bagages portés au large sans que l'eau passe par-dessus. */
  load: number;
}

/** Ce que porte un flotteur de perches pleines, et un flotteur creux. */
const SOLID = 14, HOLLOW = 24;

export const isFloat = (m: Matter): boolean => m.plan === 'flotteur' || m.plan === 'balancier';

/** Une pièce qui a sa place sur un radeau : flotteur, voile, lien, ou matière instable. */
export function fitsRaft(m: Matter): boolean {
  return isRaftPart(m) || isTrim(m) || (!m.plan || m.plan === 'corde') && (usesOf(m).lier >= 0.5 || m.props.instabilite > 0.5);
}

/** Fait pour le radeau, et pour lui seul. */
export const isRaftPart = (m: Matter): boolean => isFloat(m) || isHull(m) || m.plan === 'voile' || m.plan === 'gouvernail';

/** Où irait une pièce : rang de celle qu'elle remplace, -1 si la place est libre, null si elle n'apporterait rien. */
export function raftSpot(parts: readonly Matter[], m: Matter): number | null {
  const full = parts.length >= MAX_RAFT_PARTS, kind = craftOf(parts), trim = CRAFTS[kind];
  // Une coque se met à la place du reste : c'est `refloat()` qui dit ce qu'elle garde.
  if (isHull(m)) return kind === m.plan ? null : -1;
  if (isTrim(m)) return full || parts.some((p) => p.plan === m.plan) ? null : -1;
  if (!isRaftPart(m)) return full ? null : -1;
  const room = isFloat(m) ? trim.floats : m.plan === 'voile' ? trim.sails : 1;
  if (parts.filter((p) => (isFloat(m) ? isFloat(p) : p.plan === m.plan)).length < room) {
    if (!full) return -1;
    // Plus de place : un lien de trop cède la sienne.
    const spare = parts.findIndex((p, i) => !isRaftPart(p) && raftState(parts.filter((_, k) => k !== i)).ready);
    if (spare >= 0) return spare;
  }
  // Un flotteur creux vaut mieux qu'un plein.
  const heavy = m.plan === 'balancier' ? parts.findIndex((p) => p.plan === 'flotteur') : -1;
  return heavy < 0 ? null : heavy;
}

/** Une coque neuve à la place de l'ancienne : ce qu'elle reprend, coque en tête, et ce qui est rendu. Rien ne se perd. */
export function refloat(parts: readonly Matter[], hull: Matter): { parts: Matter[]; back: Matter[] } {
  const { floats, sails } = CRAFTS[hull.plan as Craft], left = { float: floats, sail: sails }, kept = [hull], back: Matter[] = [];
  for (const p of [...parts].sort((a, b) => Number(b.plan === 'balancier') - Number(a.plan === 'balancier'))) {
    const keep = isHull(p) ? false : isFloat(p) ? left.float-- > 0 : p.plan === 'voile' ? left.sail-- > 0 : true;
    (keep ? kept : back).push(p);
  }
  return { parts: kept, back };
}

/**
 * Mètres par seconde sous ce vent-là : les voiles poussent plus au vent arrière qu'au vent debout, sans jamais arrêter le radeau.
 * `along` : 1 quand on va avec le vent, -1 contre lui.
 */
export function paceUnder({ speed, sails, kind = 'radeau' }: Pick<RaftState, 'speed' | 'sails'> & { kind?: Craft }, along: number, force: number): number {
  const { sail, sails: most, close } = CRAFTS[kind], drive = Math.min(most, sails) * sail;
  return speed - drive + drive * (0.95 + (along < 0 ? close : 0.4) * along - 0.1 * along * along) * Math.min(1.35, 0.7 + 0.3 * force);
}

export function raftState(parts: readonly Matter[]): RaftState {
  const kind = craftOf(parts), trim = CRAFTS[kind];
  let floats = 0, sails = 0, hold = 0, strange = 0, load = trim.load, light = 0, helm = false;
  for (const p of parts) {
    if (isFloat(p)) {
      floats++;
      load += p.plan === 'balancier' ? HOLLOW : SOLID;
      if (p.plan === 'balancier') light++;
    }
    else if (p.plan === 'voile') sails++;
    else if (p.plan === 'gouvernail') helm = true;
    else if (!isHull(p) && !isTrim(p)) hold += usesOf(p).lier;
    strange += p.props.instabilite;
  }
  strange /= parts.length || 1;
  return {
    kind, floats, hold, sails, helm, load,
    ready: kind === 'radeau' ? floats >= FLOATS_NEEDED && hold >= HOLD_NEEDED : kind !== 'pirogue' || (floats > 0 && hold >= LASHED),
    speed: trim.base + Math.min(trim.sails, sails) * trim.sail + Math.min(4, light) * 0.15 + strange * 3,
    hover: Math.max(0, strange - 0.2) * 1.2,
  };
}
