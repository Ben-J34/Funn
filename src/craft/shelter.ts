import type { Matter } from './matter';
import type { PlanId } from './plans';

/**
 * Un abri se bâtit par morceaux : un appui, un toit, des murs, une litière. Chaque pièce ajoutée
 * change ce qu'il protège ; une meilleure prend la place d'une moins bonne. Sans Three.js.
 */
export type ShelterKind = 'roche' | 'tente' | 'cabane';
export type Slot = 'toit' | 'mur' | 'litiere';

const ROOFS: Partial<Record<PlanId, number>> = { toit: 0.55, abri: 0.55, toitepais: 0.8, toitetanche: 1 };
const WALLS: Partial<Record<PlanId, number>> = { claie: 0.4, mur: 1 };
/** Côtés à fermer ; il en reste toujours un pour entrer. */
export const SIDES: Record<ShelterKind, number> = { roche: 2, tente: 2, cabane: 3 };
/** Froid qui passe avec un toit parfait, tous côtés fermés : la toile retient moins qu'une cabane. */
const LEAK: Record<ShelterKind, number> = { roche: 0.14, tente: 0.1, cabane: 0.02 };
/** La tente descend jusqu'au sol : elle coupe déjà le vent. */
const OPEN: Record<ShelterKind, number> = { roche: 0.6, tente: 0.36, cabane: 0.6 };

/** Ce que devient une création posée au sol, ou null si ce n'est pas un abri. */
export function kindOf(base: Matter): ShelterKind | null {
  if (base.plan === 'abri') return 'tente';
  if (base.plan === 'ossature') return 'cabane';
  return base.plan && ROOFS[base.plan] ? 'roche' : null;
}

export const slotOf = (m: Matter): Slot | null =>
  !m.plan || m.plan === 'abri' ? null : ROOFS[m.plan] ? 'toit' : WALLS[m.plan] ? 'mur' : m.plan === 'litiere' ? 'litiere' : null;

const roofOf = (m: Matter): number => (m.plan && ROOFS[m.plan]) || 0;
const wallOf = (m: Matter): number => (m.plan && WALLS[m.plan]) || 0;

export interface ShelterState {
  /** Pluie arrêtée, de 0 à 1. Nul : ce n'est encore qu'une carcasse. */
  roof: number;
  /** Côtés fermés, et ce qu'ils retiennent de 0 à 1. */
  walls: number;
  closed: number;
  bed: boolean;
  /** Un toit et tous ses murs. */
  whole: boolean;
  /** Part du froid extérieur qui atteint l'occupant. */
  exposure: number;
}

export function shelterState(base: Matter, parts: readonly Matter[]): ShelterState {
  const kind = kindOf(base)!;
  const roof = Math.max(roofOf(base), ...parts.map(roofOf));
  const sides = parts.filter(wallOf), closed = sides.reduce((s, m) => s + wallOf(m), 0) / SIDES[kind];
  const cover = 0.45 * roof + 0.55 * closed;
  return {
    roof, closed, walls: sides.length,
    bed: parts.some((m) => m.plan === 'litiere'),
    whole: roof > 0 && sides.length === SIDES[kind],
    exposure: roof ? OPEN[kind] + (LEAK[kind] - OPEN[kind]) * cover : 1,
  };
}

/** Rang de la pièce à remplacer : -1 s'il reste une place, null si `m` n'apporterait rien. */
export function placeFor(base: Matter, parts: readonly Matter[], m: Matter): number | null {
  const slot = slotOf(m), kind = kindOf(base);
  if (!slot || !kind) return null;
  const same = parts.map((p, i) => ({ p, i })).filter(({ p }) => slotOf(p) === slot);
  if (slot === 'litiere') return same.length ? null : -1;
  if (slot === 'toit') {
    if (roofOf(m) <= Math.max(roofOf(base), ...parts.map(roofOf))) return null;
    return same[0]?.i ?? -1;
  }
  if (same.length < SIDES[kind]) return -1;
  const weak = same.find(({ p }) => wallOf(p) < wallOf(m));
  return weak ? weak.i : null;
}

/** Ce qui manque encore, en une phrase. */
export function advice(base: Matter, parts: readonly Matter[]): string {
  const s = shelterState(base, parts), left = SIDES[kindOf(base)!] - s.walls;
  if (!s.roof) return 'Il lui faut un toit.';
  if (left > 0) return s.walls ? `Le vent passe encore par ${left > 1 ? `${left} côtés` : 'un côté'}.` : 'Les côtés restent ouverts au vent.';
  if (s.closed < 1) return 'Les claies laissent filer un peu de froid.';
  if (s.roof < 1) return 'Quelques gouttes traversent encore le toit.';
  return s.bed ? 'Ni vent, ni pluie. Tu y es bien.' : 'Ni vent, ni pluie. Il ne manque qu’une litière.';
}
