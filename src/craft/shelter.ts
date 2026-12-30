import type { Matter } from './matter';
import type { PlanId } from './plans';

/**
 * Un abri se bâtit par morceaux : un appui, un toit, des murs, une porte, une litière. Chaque pièce ajoutée
 * change ce qu'il protège ; une meilleure prend la place d'une moins bonne. Sans Three.js.
 */
export type ShelterKind = 'roche' | 'tente' | 'cabane';
export type Slot = 'toit' | 'mur' | 'litiere' | 'porte';
/** Pièce posée ; `side` : rang du côté qu'elle ferme, pour un mur. */
export interface Part { matter: Matter; side?: number }
/** Où irait une pièce : `index` de celle qu'elle remplace, ou -1 si la place est libre. */
export interface Spot { index: number; side?: number }

const ROOFS: Partial<Record<PlanId, number>> = { toit: 0.55, abri: 0.55, toitepais: 0.8, toitetanche: 1 };
/** Froid et vent qu'arrête un panneau, de 0 à 1. */
export const WALLS: Partial<Record<PlanId, number>> = { claie: 0.4, mur: 1, bordage: 0.75, moellon: 1 };
/** Côtés à fermer ; il en reste toujours un pour entrer. */
export const SIDES: Record<ShelterKind, number> = { roche: 2, tente: 2, cabane: 3 };
/** Froid qui passe avec un toit parfait, tous côtés fermés : la toile retient moins qu'une cabane. */
const LEAK: Record<ShelterKind, number> = { roche: 0.14, tente: 0.1, cabane: 0.08 };
/** La tente descend jusqu'au sol : elle coupe déjà le vent. */
const OPEN: Record<ShelterKind, number> = { roche: 0.6, tente: 0.36, cabane: 0.6 };
/** Ce qu'une porte fermée retient encore, quand les murs suivent. */
const DOOR = 0.8;

/** Ce que devient une création posée au sol, ou null si ce n'est pas un abri. */
export function kindOf(base: Matter): ShelterKind | null {
  if (base.plan === 'abri') return 'tente';
  if (base.plan === 'ossature') return 'cabane';
  return base.plan && ROOFS[base.plan] ? 'roche' : null;
}

export function slotOf(m: Matter): Slot | null {
  if (!m.plan || m.plan === 'abri') return null;
  if (m.plan === 'litiere' || m.plan === 'porte') return m.plan;
  return ROOFS[m.plan] ? 'toit' : WALLS[m.plan] ? 'mur' : null;
}

/** Pluie qu'arrête un toit, de 0 à 1. */
export const coverOf = (m: Matter): number => roofOf(m);
const roofOf = (m: Matter): number => (m.plan && ROOFS[m.plan]) || 0;
const wallOf = (m: Matter): number => (m.plan && WALLS[m.plan]) || 0;
/** À froid égal, la pierre tient mieux que la terre : on la met à sa place. */
const sturdy = (m: Matter): number => wallOf(m) + (m.plan === 'moellon' ? 0.1 : 0);
const bestRoof = (base: Matter, parts: readonly Part[]) => Math.max(roofOf(base), ...parts.map((p) => roofOf(p.matter)));

export interface ShelterState {
  /** Pluie arrêtée, de 0 à 1. Nul : ce n'est encore qu'une carcasse. */
  roof: number;
  /** Côtés fermés, et ce qu'ils retiennent de 0 à 1. */
  walls: number;
  closed: number;
  bed: boolean;
  door: boolean;
  /** Un toit et tous ses murs. */
  whole: boolean;
  /** Part du froid extérieur qui atteint l'occupant. */
  exposure: number;
}

/** `ajar` : la porte est ouverte, et ne retient rien. */
export function shelterState(base: Matter, parts: readonly Part[], ajar = false): ShelterState {
  const kind = kindOf(base)!, roof = bestRoof(base, parts), has = (slot: Slot) => parts.some((p) => slotOf(p.matter) === slot);
  const sides = parts.filter((p) => wallOf(p.matter)), closed = sides.reduce((s, p) => s + wallOf(p.matter), 0) / SIDES[kind];
  const cover = 0.45 * roof + 0.55 * closed, door = has('porte');
  return {
    roof, closed, door, walls: sides.length, bed: has('litiere'),
    whole: roof > 0 && sides.length === SIDES[kind],
    exposure: roof ? (OPEN[kind] + (LEAK[kind] - OPEN[kind]) * cover) * (door && !ajar ? 1 - DOOR * closed : 1) : 1,
  };
}

/** Où poser `m`, de préférence du côté regardé ; null s'il n'apporterait rien. */
export function placeFor(base: Matter, parts: readonly Part[], m: Matter, faced?: number): Spot | null {
  const slot = slotOf(m), kind = kindOf(base);
  if (!slot || !kind) return null;
  if (slot === 'porte' && kind !== 'cabane') return null;
  if (slot !== 'mur') {
    const index = parts.findIndex((p) => slotOf(p.matter) === slot);
    if (slot === 'toit') return roofOf(m) > bestRoof(base, parts) ? { index } : null;
    return index < 0 ? { index } : null;
  }
  const spots = Array.from({ length: SIDES[kind] }, (_, side) => ({ side, index: parts.findIndex((p) => p.side === side && wallOf(p.matter) > 0) }));
  const gain = (s: Spot) => s.index < 0 || sturdy(parts[s.index].matter) < sturdy(m);
  return spots.find((s) => s.side === faced && gain(s)) ?? spots.find((s) => s.index < 0) ?? spots.find(gain) ?? null;
}

/** Ce qui manque encore, en une phrase. */
export function advice(base: Matter, parts: readonly Part[]): string {
  const s = shelterState(base, parts), kind = kindOf(base)!, left = SIDES[kind] - s.walls;
  if (!s.roof) return 'Il lui faut un toit.';
  if (left > 0) return s.walls ? `Le vent passe encore par ${left > 1 ? `${left} côtés` : 'un côté'}.` : 'Les côtés restent ouverts au vent.';
  if (s.closed < 1) return 'Les claies laissent filer un peu de froid.';
  if (s.roof < 1) return 'Quelques gouttes traversent encore le toit.';
  if (!s.bed) return 'Ni vent, ni pluie. Il ne manque qu’une litière.';
  return kind === 'cabane' && !s.door ? 'Le froid n’entre plus que par-devant.' : 'Ni vent, ni pluie. Tu y es bien.';
}

/** Dormeurs qu'un abri loge : un sous tout toit, deux dans une cabane close. */
export function shelterBeds(base: Matter, parts: readonly Part[]): number {
  const s = shelterState(base, parts);
  return s.roof ? (s.whole && kindOf(base) === 'cabane' ? 2 : 1) : 0;
}
