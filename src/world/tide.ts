import { float, smoothstep, uniform, vec2 } from 'three/tsl';
import { smoothstep as step } from '../core/noise';
import { LAGOON, MANGROVE } from './grande';
import { isle } from './isle';
import { calm } from './terrain';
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

/** 1 dans le lagon, 0 dans la rivière et la mangrove, où l'eau est chargée de vase. */
export const clean = (xz: N): N => smoothstep(1.5, 1.15, xz.sub(vec2(LAGOON.x, LAGOON.z)).div(vec2(LAGOON.wide, LAGOON.deep)).length());
export const cleanAt = (x: number, z: number) => step(1.5, 1.15, Math.hypot((x - LAGOON.x) / LAGOON.wide, (z - LAGOON.z) / LAGOON.deep));

/** 1 au cœur de la mangrove. */
export const mangroveAt = (x: number, z: number): number => (isle.id === 'grande' ? 1 - step(MANGROVE.radius - 4, MANGROVE.radius + 4, Math.hypot(x - MANGROVE.x, z - MANGROVE.z)) : 0);

/** Part de la marée qui se fait sentir : la rivière garde son eau, tout le reste suit la mer. */
export function openAt(x: number, z: number): number {
  if (isle.id !== 'grande') return 1;
  return 1 - calm(x, z) * (1 - cleanAt(x, z)) * (1 - mangroveAt(x, z));
}

/** Hauteur de l'eau au repos, en un point. */
export const seaAt = (x: number, z: number): number => (low ? -low * openAt(x, z) : 0);

/** La même, pour les shaders ; `shelter` : eau abritée en ce point. */
export const seaLevel = (xz: N, shelter: N): N => (isle.id === 'grande'
  ? ebb.negate().mul(float(1).sub(shelter.mul(clean(xz).oneMinus()).mul(smoothstep(MANGROVE.radius - 4, MANGROVE.radius + 4, xz.sub(vec2(MANGROVE.x, MANGROVE.z)).length()))))
  : ebb.negate());
