import { usesOf } from './assemble';
import type { Matter } from './matter';

/** Un radeau se construit : des flotteurs fabriqués d'abord, puis des liens pour les tenir entre eux. */
export const FLOATS_NEEDED = 3;
export const HOLD_NEEDED = 1.1;
export const MAX_RAFT_PARTS = 12;

export interface RaftState {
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
  return isFloat(m) || m.plan === 'voile' || m.plan === 'gouvernail' || (!m.plan || m.plan === 'corde') && (usesOf(m).lier >= 0.5 || m.props.instabilite > 0.5);
}

export function raftState(parts: readonly Matter[]): RaftState {
  let floats = 0, sails = 0, hold = 0, strange = 0, load = 0, light = 0, helm = false;
  for (const p of parts) {
    if (isFloat(p)) {
      floats++;
      load += p.plan === 'balancier' ? HOLLOW : SOLID;
      if (p.plan === 'balancier') light++;
    }
    else if (p.plan === 'voile') sails++;
    else if (p.plan === 'gouvernail') helm = true;
    else hold += usesOf(p).lier;
    strange += p.props.instabilite;
  }
  strange /= parts.length || 1;
  return {
    floats, hold, sails, helm, load,
    ready: floats >= FLOATS_NEEDED && hold >= HOLD_NEEDED,
    speed: 1.7 + Math.min(2, sails) * 1.3 + Math.min(4, light) * 0.15 + strange * 3,
    hover: Math.max(0, strange - 0.2) * 1.2,
  };
}
