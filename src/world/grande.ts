import { fbm, lerp, ridged, smoothstep } from '../core/noise';

/**
 * Relief de la grande île, en fonctions pures. Quatre milieux : le lagon et sa mangrove au sud, la rivière
 * et la plaine à l'est, le volcan éteint au nord-ouest, les pierres dressées sur le cap du nord-est.
 */
export const VOLCANO = { x: -42, z: -46, radius: 72, rim: 14, floor: 17 };
export const LAGOON = { x: 0, z: 92, wide: 52, deep: 28 };
export const MANGROVE = { x: -60, z: 70, radius: 34 };
export const PLAIN = { x: 60, z: 6, radius: 54 };
export const RUINS = { x: 64, z: -66, radius: 13 };

/** Le foyer de ceux qui vivent ici, au bord de la plaine. */
export const HEARTH = { x: 58, z: 20 };
/** Ce qui mérite d'être noté au carnet quand on s'en approche. */
export const SIGHTS = [
  { id: 'braises', ...HEARTH, radius: 7 },
  { id: 'cratere', x: VOLCANO.x, z: VOLCANO.z, radius: VOLCANO.rim },
  { id: 'pierres', x: RUINS.x, z: RUINS.z, radius: RUINS.radius },
] as const;

/** Lit de la rivière, de la source à l'embouchure. */
const COURSE: [number, number][] = [[3, -5], [11, 3], [15, 12], [16, 21], [22, 27], [31, 29], [40, 33], [45, 41], [45, 50], [40, 58], [34, 65], [30, 73], [26, 82]];

const { hypot, atan2, abs, min, max, exp } = Math;

/** Distance au lit de la rivière, et avancée le long de son cours (0 à la source, 1 à la mer). */
export function river(x: number, z: number): [away: number, along: number] {
  let best = 1e9, along = 0;
  for (let i = 0; i < COURSE.length - 1; i++) {
    const [ax, az] = COURSE[i], [bx, bz] = COURSE[i + 1], ex = bx - ax, ez = bz - az;
    const t = min(1, max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))), d = hypot(ax + ex * t - x, az + ez * t - z);
    if (d < best) [best, along] = [d, (i + t) / (COURSE.length - 1)];
  }
  return [best, along];
}

/** Distance signée au rivage extérieur, positive vers l'intérieur. */
export function inland(x: number, z: number): number {
  const r = hypot(x, z), nx = x / (r || 1), nz = z / (r || 1);
  return 116 + 24 * fbm(nx * 1.7 + 9.3, nz * 1.7 + 4.1, 0, 3) + 7 * fbm(nx * 6, nz * 6, 9, 3) - r;
}

/** Place dans le lagon : 0 au centre, 1 sur sa rive. */
const pool = (x: number, z: number) => hypot((x - LAGOON.x) / LAGOON.wide, (z - LAGOON.z) / LAGOON.deep) + 0.34 * fbm(x * 0.032, z * 0.032, 31, 3);

const near = (p: { x: number; z: number }, x: number, z: number) => hypot(p.x - x, p.z - z);

/** 1 sur le sable du lagon et de la côte sud, 0 sur les côtes rocheuses. */
export function beachMask(x: number, z: number): number {
  const sector = 1 - smoothstep(0.62, 1.05, abs(atan2(x, z)));
  return max(sector * smoothstep(30, 14, inland(x, z)), 1 - smoothstep(1.3, 1.9, pool(x, z)));
}

/** 1 au cœur de la plaine, 0 ailleurs. */
const plain = (x: number, z: number) => smoothstep(PLAIN.radius, PLAIN.radius * 0.6, near(PLAIN, x, z) + 14 * fbm(x * 0.03, z * 0.03, 52, 3));

/** Cendre et lave noire, de 0 à 1. Le shader du sol refait le même calcul. */
export const ASH = [64, 36] as const;

/** Cône du volcan au-dessus du terrain. Il s'ouvre vers le sud-est : une ancienne coulée mène au cratère. */
function cone(x: number, z: number): number {
  const dx = x - VOLCANO.x, dz = z - VOLCANO.z, r = hypot(dx, dz);
  if (r >= VOLCANO.radius) return 0;
  const a = atan2(dx, dz), breach = smoothstep(0.75, 0.15, abs(a - 0.8));
  const flank = (at: number) => 56 * (1 - at / VOLCANO.radius) ** 1.4;
  const crest = flank(VOLCANO.rim) + 2.5 * fbm(Math.sin(a) * 1.8, Math.cos(a) * 1.8, 61, 3);
  if (r < VOLCANO.rim) return lerp(VOLCANO.floor, lerp(crest, VOLCANO.floor + 0.6, breach), smoothstep(5, VOLCANO.rim, r));
  // Ravines qui descendent du sommet.
  const gully = (ridged(Math.sin(a) * 3.4, Math.cos(a) * 3.4 + r * 0.02, 62, 3) - 0.5) * 3.4 * smoothstep(VOLCANO.radius, 40, r) * smoothstep(VOLCANO.rim, 26, r);
  const lava = (VOLCANO.floor + 0.6) * (1 - (r - VOLCANO.rim) / (VOLCANO.radius - VOLCANO.rim)) ** 1.1;
  return lerp(min(flank(r), crest) + gully, lava, breach);
}

export function heightAt(x: number, z: number): number {
  const d = inland(x, z), q = pool(x, z);
  let h: number;
  if (d < 0) {
    const south = 1 - smoothstep(0.6, 1.1, abs(atan2(x, z)));
    h = -15 * (1 - exp((d * lerp(0.32, 0.11, south)) / 15)) + fbm(x * 0.12, z * 0.12, 3, 3) * smoothstep(0, -12, d) * 0.7;
  } else {
    const flat = plain(x, z), beach = beachMask(x, z), high = near(VOLCANO, x, z), low = 4.4 * (1 - exp(-d * 0.026)) + 0.5 * smoothstep(6, 14, d);
    const roll = fbm(x * 0.05, z * 0.05, 1, 4) * 1.5 * smoothstep(3, 16, d);
    // Collines de jungle : absentes de la plaine et des plages, effacées sous le volcan.
    const wild = (1 - flat) * (1 - beach) * (0.3 + 0.7 * smoothstep(44, 72, high));
    const crags = ridged(x * 0.027 + 7.7, z * 0.027 + 2.9, 2, 5);
    let hill = smoothstep(2, 40, d) * (1.5 + 13 * crags * crags) + fbm(x * 0.2, z * 0.2, 7, 4) * smoothstep(0, 6, d) + (1 - beach) * (1 - flat) * 2.2 * smoothstep(0, 5, d);
    const step = 1.7, k = hill / step + fbm(x * 0.06, z * 0.06, 11, 2) * 1.2;
    hill += (Math.floor(k) + smoothstep(0.25, 0.8, k - Math.floor(k)) - k) * step * 0.5 * smoothstep(1, 8, d);
    h = low + roll + hill * wild;
    // Le cap des pierres dressées, aplani de main d'homme.
    h = lerp(h, 9.5, smoothstep(RUINS.radius + 9, RUINS.radius, near(RUINS, x, z)) * smoothstep(0, 6, d));
    h += cone(x, z) * smoothstep(0, 7, d);
  }

  // Mangrove : des vasières que la mer couvre et découvre.
  const mud = smoothstep(MANGROVE.radius, MANGROVE.radius * 0.6, near(MANGROVE, x, z) + 9 * fbm(x * 0.05, z * 0.05, 41, 2));
  if (mud) h = lerp(h, 0.02 + 0.95 * fbm(x * 0.11, z * 0.11, 42, 3), mud);

  // Lagon : une cuvette claire, sa plage au nord, un cordon de sable au sud que perce une passe.
  if (q < 2) {
    const sea = z - LAGOON.z, bed = -1.7 * (1 - min(1, max(0, q)) ** 2.2) - 0.25;
    if (q < 1) h = lerp(bed, min(h, 0.4), smoothstep(0.86, 1, q));
    // Jamais plus bas que le bord de la cuvette : une rainure courrait le long de l'eau, et la mer y sourdrait au milieu du sable.
    else if (sea < 0 || h > 0) h = min(h, max(0.4 + 0.3 * (q - 1), lerp(0, max(h, 0), smoothstep(1, 1.95, q)) + 0.25 * smoothstep(1, 1.1, q)));
    const pass = smoothstep(11, 6, abs(x - LAGOON.x - 6 + 5 * fbm(z * 0.05, 3, 34, 2))) * smoothstep(8, 16, sea);
    const bar = smoothstep(6, 16, sea) * smoothstep(0.86, 1.02, q) * smoothstep(1.55, 1.18, q);
    h = max(h, lerp(-3, 0.75 + 1.1 * fbm(x * 0.07, z * 0.07, 33, 3), bar));
    h = lerp(h, min(h, -2.3), pass * smoothstep(0.7, 0.9, q));
  }

  const [away, along] = river(x, z), half = lerp(1.5, 4.6, along);
  if (away < half + 13) {
    // Un gué en amont ; plus bas, il faut un radeau.
    const deep = -lerp(0.42, 1.55, smoothstep(0.42, 0.8, along)) * (1 - 0.35 * (away / half) ** 2);
    h = away < half ? min(h, deep) : min(h, lerp(deep * 0.65, max(h, 0.3), smoothstep(half, half + lerp(13, 10, along), away)));
  }
  return h;
}

/** Eau abritée, de 0 à 1 : ni rouleaux ni ressac dans le lagon, la rivière et la mangrove. */
export function calm(x: number, z: number): number {
  const [away] = river(x, z);
  return max(smoothstep(1.12, 0.95, pool(x, z)), smoothstep(9, 5, away), smoothstep(MANGROVE.radius + 4, MANGROVE.radius - 4, near(MANGROVE, x, z)));
}

export function jungle(x: number, z: number, h: number): number {
  if (h < 2.1) return 0;
  const [away] = river(x, z), stones = smoothstep(RUINS.radius, RUINS.radius + 7, near(RUINS, x, z));
  // Une galerie d'arbres suit la rivière jusque dans la plaine.
  const open = max(1 - plain(x, z), smoothstep(12, 7, away) * 0.5);
  return smoothstep(-0.28, -0.06, fbm(x * 0.04, z * 0.04, 71, 3)) * smoothstep(2.1, 3.6, h) * smoothstep(23, 15, h) * smoothstep(4, 11, inland(x, z)) * open * stones * (1 - 0.9 * beachMask(x, z));
}

export function meadow(x: number, z: number, h: number): number {
  const patch = smoothstep(0, 0.2, fbm(x * 0.13, z * 0.13, 40, 3)), field = 0.72 * plain(x, z) + 0.28;
  return max(patch, smoothstep(0.3, 0.8, field) * (0.7 + 0.3 * patch)) * smoothstep(1.2, 1.9, h) * smoothstep(27, 18, h) * (1 - 0.85 * jungle(x, z, h));
}

/** Avance vers le sud depuis l'intérieur jusqu'à la rive du lagon. */
export function shoreZ(x: number): number {
  let z = 44;
  while (z < 118 && heightAt(x, z) > 0) z += 0.25;
  return z;
}
