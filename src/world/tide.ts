import { float, smoothstep, uniform, vec2 } from 'three/tsl';
import { smoothstep as step } from '../core/noise';
import { MANGROVE } from './grande';
import { isle } from './isle';
import { calm, layOf } from './terrain';
import type { N } from './tsl';

/**
 * Hauteur de la mer. Elle est nulle, sauf les jours de grande marée, où l'eau se retire. Tout ce qui touche l'eau lit
 * `seaAt()` : profondeur sous le joueur, radeau, pêche, objets qui flottent ; `ocean.ts` refait le même calcul.
 */
export const EBB = 1.2;
/** De combien la mer a baissé, en mètres. */
export const ebb: N = uniform(0);
let low = 0;

export function setEbb(share: number): void {
  ebb.value = low = EBB * share;
}

/** 1 dans le lagon, 0 dans la rivière, la mangrove et les mares, où l'eau est chargée de vase. */
export const clean = (xz: N): N => {
  const { lagoon: l } = layOf();
  return l ? smoothstep(1.5, 1.15, xz.sub(vec2(l.x, l.z)).div(vec2(l.wide, l.deep)).length()) : float(0);
};
export const cleanAt = (x: number, z: number): number => {
  const { lagoon: l } = layOf();
  return l ? step(1.5, 1.15, Math.hypot((x - l.x) / l.wide, (z - l.z) / l.deep)) : 0;
};

/** 1 au cœur de la mangrove. */
export const mangroveAt = (x: number, z: number): number => (isle.id === 'grande' ? 1 - step(MANGROVE.radius - 4, MANGROVE.radius + 4, Math.hypot(x - MANGROVE.x, z - MANGROVE.z)) : 0);

/** Part de la marée qui se fait sentir : la rivière et les mares gardent leur eau, tout le reste suit la mer. */
export function openAt(x: number, z: number): number {
  if (isle.id === 'epave') return 1;
  return 1 - calm(x, z) * (1 - cleanAt(x, z)) * (1 - mangroveAt(x, z));
}

/** Hauteur de l'eau au repos, en un point. */
export const seaAt = (x: number, z: number): number => (low ? -low * openAt(x, z) : 0);

/** La même, pour les shaders ; `shelter` : eau abritée en ce point. */
export const seaLevel = (xz: N, shelter: N): N => {
  if (!layOf().sheltered) return ebb.negate();
  const held: N = shelter.mul(clean(xz).oneMinus());
  return ebb.negate().mul(float(1).sub(isle.id === 'grande' ? held.mul(smoothstep(MANGROVE.radius - 4, MANGROVE.radius + 4, xz.sub(vec2(MANGROVE.x, MANGROVE.z)).length())) : held));
};

/** Part du va-et-vient de la mer qui arrive jusqu'ici : la moitié au bord du lagon, à peine un frisson dans la rivière et les mares. */
export const lapping = (xz: N, shelter: N): N => (layOf().sheltered ? shelter.mul(clean(xz).mul(-0.42).add(0.94)).oneMinus() : float(1));
export const lappingAt = (x: number, z: number): number => 1 - calm(x, z) * (0.94 - 0.42 * cleanAt(x, z));
