import { fbm, lerp, ridged, smoothstep } from '../core/noise';
import * as grande from './grande';
import * as large from './large';
import { isle } from './isle';

export { WORLD_SIZE } from './isle';

/**
 * Relief de l'île chargée, source unique de vérité : maillage, collisions, profondeur de l'eau
 * et placement des objets appellent tous heightAt(). Mer à y = 0, plage au sud (+z).
 * Ici, l'île à l'épave ; la grande a le sien dans `grande.ts`, les îles tirées au sort dans `large.ts`.
 */
const other = (): typeof grande | typeof large | null => (isle.far ? large : isle.id === 'grande' ? grande : null);

/** 1 en pleine plage, 0 sur les côtes rocheuses. */
export function beachMask(x: number, z: number): number {
  const there = other();
  if (there) return there.beachMask(x, z);
  const angle = Math.atan2(x, z); // 0 = sud
  return 1 - smoothstep(0.75, 1.25, Math.abs(angle + 0.08));
}

/** Distance signée au rivage, positive vers l'intérieur. */
function inland(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const nx = x / (r || 1), nz = z / (r || 1);
  const radius = 56 + 13 * fbm(nx * 1.6 + 5.2, nz * 1.6 + 1.7, 0, 3) + 5 * fbm(nx * 5, nz * 5, 9, 3);
  return radius - r;
}

/** `raw` : crêtes d'avant qu'elles soient émoussées. Seul le tirage des rochers le demande, pour qu'aucun ne change de place dans une partie commencée. */
export function heightAt(x: number, z: number, raw = false): number {
  const there = other();
  if (there) return there.heightAt(x, z);
  const d = inland(x, z);
  const beach = beachMask(x, z);

  // Fond marin : douce pente devant la plage, plus abrupt ailleurs.
  if (d < 0) {
    const slope = lerp(0.34, 0.1, beach);
    const bed = -14 * (1 - Math.exp((d * slope) / 14));
    return bed + fbm(x * 0.12, z * 0.12, 3, 3) * smoothstep(0, -12, d) * 0.7;
  }

  const sand = d * 0.075 + 0.5 * smoothstep(9, 16, d) + fbm(x * 0.09, z * 0.09, 1, 4) * 0.5 * smoothstep(3, 14, d);

  const toRock = Math.max(1 - beach, smoothstep(17, 34, d));
  if (toRock === 0) return sand;

  const rise = smoothstep(2, 46, d);
  // Crêtes émoussées, sans détail plus fin que le maillage : à un point par mètre, il en ferait des pyramides.
  const crags = raw ? ridged(x * 0.035 + 3.1, z * 0.035 + 8.4, 2, 5) : ridged(x * 0.035 + 3.1, z * 0.035 + 8.4, 2, 4, 0, 0.12);
  let rock = d * 0.12 + rise * (4 + 13 * crags * crags) + fbm(x * 0.2, z * 0.2, 7, 4) * 1.1 * smoothstep(0, 6, d);
  // Strates : la roche se casse en gradins irréguliers.
  const step = 1.7;
  const k = rock / step + fbm(x * 0.06, z * 0.06, 11, 2) * 1.2;
  rock += (Math.floor(k) + smoothstep(0.25, 0.8, k - Math.floor(k)) - k) * step * 0.55 * smoothstep(1, 8, d);

  return lerp(sand, Math.max(rock, sand * 0.6), toRock);
}

export function slopeAt(x: number, z: number, raw = false): number {
  const e = 0.6;
  return Math.hypot(heightAt(x + e, z, raw) - heightAt(x - e, z, raw), heightAt(x, z + e, raw) - heightAt(x, z - e, raw)) / (2 * e);
}

/** Densité de la jungle, de 0 à 1 : elle tient l'intérieur de l'île, percée de clairières. `h` : altitude déjà connue. */
export function jungle(x: number, z: number, h: number): number {
  const there = other();
  if (there) return there.jungle(x, z, h);
  if (h < 2.4) return 0;
  return smoothstep(-0.3, -0.08, fbm(x * 0.045, z * 0.045, 71, 3)) * smoothstep(2.4, 4, h) * smoothstep(4, 11, inland(x, z));
}

/** Densité de l'herbe en un point, de 0 à 1 : le sol se teinte là où elle pousse. L'ombre de la jungle l'étouffe. */
export function meadow(x: number, z: number, h: number): number {
  const there = other();
  if (there) return there.meadow(x, z, h);
  return smoothstep(0, 0.2, fbm(x * 0.13, z * 0.13, 40, 3)) * smoothstep(1.3, 1.9, h) * (1 - 0.85 * jungle(x, z, h));
}

/** L'île déborde partout de ce rayon : inutile de chercher la mer plus près. */
const HEART = 39;

/** Rayon de la vasque où sourd l'eau de la première île, et les places qu'elle peut prendre au pied des pentes. */
export const SPRING_R = 0.62;
const SPRINGS: [number, number][] = [[2.75, 34], [12.5, 38.5], [-15.25, 33.25], [24.5, 37]];
let spring: [number, number] | null = SPRINGS[0];
/** Pose la source à la première place que n'occupe aucun ouvrage. */
export function settleSpring(built: readonly { x: number; z: number }[]): [number, number] | null {
  return (spring = isle.id === 'grande' ? null : (isle.far ? large.plan().springs : SPRINGS).find(([x, z]) => built.every((s) => Math.hypot(s.x - x, s.z - z) > 3.4)) ?? null);
}

/** Où sourd la source de cette île, s'il y en a une. */
export const springAt = (): [number, number] | null => spring;

/** Eau douce : la source, là où il y en a une, la rivière de la grande île avant que le lagon ne la sale, les mares d'un marais. */
export function freshAt(x: number, z: number): boolean {
  if (spring && Math.hypot(x - spring[0], z - spring[1]) < SPRING_R + 0.2) return true;
  if (isle.id === 'epave' || heightAt(x, z) > -0.04) return false;
  if (isle.far) return large.fresh(x, z);
  const [away, along] = grande.river(x, z);
  return away < 6 && along < 0.9;
}

/** Avance vers le sud depuis l'intérieur jusqu'au trait de côte. */
export function shoreZ(x: number): number {
  const there = other();
  if (there) return there.shoreZ(x);
  // Hors de l'eau équivaut à être en deçà du rivage : bien moins cher que le relief complet.
  let z = Math.max(20, 20 + Math.ceil((Math.sqrt(Math.max(0, HEART * HEART - x * x)) - 20) * 4) / 4 - 0.25);
  while (z < 110 && inland(x, z) > 0) z += 0.25;
  return z;
}

/** Eau abritée, de 0 à 1 : ni rouleaux ni ressac. L'île à l'épave n'en a pas. */
export const calm = (x: number, z: number): number => other()?.calm(x, z) ?? 0;

/** Ce que les matières, la mer et la marée doivent savoir du lieu : eau claire, corail, vase, cendre. */
export function layOf(): large.Lay & { /** Il y a de l'eau abritée. */ sheltered: boolean } {
  if (isle.far) return { ...large.lay(), sheltered: ['atoll', 'croissant', 'marais'].includes(isle.far.face) };
  if (isle.id === 'epave') return { lagoon: null, coral: null, mud: null, ash: null, sheltered: false };
  const { LAGOON, MANGROVE, VOLCANO, ASH } = grande;
  return { lagoon: LAGOON, coral: LAGOON, mud: MANGROVE, ash: { x: VOLCANO.x, z: VOLCANO.z, from: ASH[0], to: ASH[1] }, sheltered: true };
}
