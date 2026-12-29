import { fbm, lerp, ridged, rng, smoothstep } from '../core/noise';
import { isle, type Isle } from './isle';

/**
 * Relief des îles lointaines, en fonctions pures. Six visages (`survival/isles.ts`), chacun un calcul à part, tous bâtis de même :
 * une plage au sud où l'on accoste, un rivage tiré au sort, puis ce qui fait l'île. `plan()` dit où l'on peut aller à pied.
 */
const { hypot, atan2, abs, min, max, exp, sin, cos, PI } = Math;

interface Round { x: number; z: number; radius: number }
interface Cut {
  R: number;
  /** Décalage des bruits. */
  s: number;
  /** Cap et largeur de la plage. */
  turn: number; sector: number;
  /** Allongement, et dans quel sens. */
  long: number; along: number;
  /** Piton, caldeira ou lagon, selon le visage. */
  heart: Round;
  /** Cap de la passe ou de la rampe. */
  way: number;
}
const cuts = new WeakMap<Isle, Cut>();
function cut(): Cut {
  let c = cuts.get(isle);
  if (!c) {
    const { radius: R, shift: s, face } = isle.far!, r = rng(s), side = r() < 0.5 ? -1 : 1, back = PI + (r() - 0.5) * 1.1;
    const heart = face === 'croissant' ? { x: sin(back) * R * 0.56, z: cos(back) * R * 0.56, radius: R * 0.53 } : face === 'atoll' ? { x: 0, z: 0, radius: R * 0.56 } : { x: sin(back) * R * 0.3, z: cos(back) * R * 0.3, radius: 32 };
    cuts.set(isle, (c = { R, s, turn: (r() - 0.5) * 0.3, sector: 0.72 + r() * 0.35, long: r() * 0.13, along: r() * PI, heart, way: face === 'atoll' ? side * (1.3 + r() * 0.6) : side * (0.15 + r() * 0.5) }));
  }
  return c;
}
/** Combien le rivage s'écarte du cercle. */
const JAGS = { foret: 0.32, dent: 0.24, croissant: 0.14, table: 0.2, atoll: 0.12, marais: 0.36 };

/** Distance signée au rivage extérieur, positive vers l'intérieur. */
function outer(x: number, z: number): number {
  const { R, s, long, along } = cut(), r = hypot(x, z), nx = x / (r || 1), nz = z / (r || 1), a = atan2(x, z);
  // Ces écarts dépendent du cap : au centre, où tous les caps se rejoignent, ils feraient des plis en étoile.
  const rim = smoothstep(R * 0.1, R * 0.6, r);
  return R + rim * (R * (long * cos(2 * (a - along)) + JAGS[isle.far!.face] * fbm(nx * 1.6 + s, nz * 1.6 + 3.7, 0, 3)) + 5 * fbm(nx * 5 + s, nz * 5, 9, 3)) - r;
}
/** Distance au bord de l'eau du dedans, lagon ou caldeira : négative au-dessus d'elle, très grande s'il n'y en a pas. */
function inner(x: number, z: number): number {
  const { face } = isle.far!;
  if (face !== 'atoll' && face !== 'croissant') return 1e3;
  const { heart, s } = cut();
  return hypot(x - heart.x, z - heart.z) - heart.radius + (face === 'atoll' ? 9 : 6) * fbm(x * 0.04 + s, z * 0.04, 21, 3);
}
/** Écart, de 0 à π, entre un point et un cap donné. */
const off = (x: number, z: number, cap: number) => abs(atan2(sin(atan2(x, z) - cap), cos(atan2(x, z) - cap)));

/** 1 sur la plage, 0 sur les côtes rocheuses. */
export function beachMask(x: number, z: number): number {
  const { face } = isle.far!, { turn, sector } = cut();
  if (face === 'atoll') return 1;
  return 1 - smoothstep(sector, sector + 0.5, off(x, z, turn));
}

/** Place d'une mare du marais, de 0 à 1. */
const pool = (x: number, z: number, d: number) => smoothstep(-0.04, -0.17, fbm(x * 0.05 + cut().s, z * 0.05, 51, 3)) * smoothstep(13, 20, d);

/** La roche se casse en gradins. */
const steps = (h: number, x: number, z: number, much: number) => {
  const step = 1.7, k = h / step + fbm(x * 0.06 + cut().s, z * 0.06, 11, 2) * 1.2;
  return h + (Math.floor(k) + smoothstep(0.25, 0.8, k - Math.floor(k)) - k) * step * 0.55 * much;
};

export function heightAt(x: number, z: number): number {
  const { face } = isle.far!, { s, heart, way } = cut(), out = outer(x, z), inn = inner(x, z), beach = beachMask(x, z);
  if (out < 0) {
    const h = -14 * (1 - exp((out * lerp(0.34, 0.1, beach)) / 14)) + fbm(x * 0.12 + s, z * 0.12, 3, 3) * smoothstep(0, -12, out) * 0.7;
    return inn < 0 ? min(h, -5 * smoothstep(0, -12, inn)) : h;
  }
  if (inn < 0) return face === 'atoll'
    ? -2.3 * (1 - exp(inn * 0.13)) * (0.85 + 0.5 * fbm(x * 0.09 + s, z * 0.09, 5, 3)) - 0.02
    : -8 * (1 - exp(inn * 0.11)) - 0.02;
  const d = min(out, inn), sand = 45 * (1 - exp(-d / 45)) * 0.075 + 0.5 * smoothstep(9, 16, d) + fbm(x * 0.09 + s, z * 0.09, 1, 4) * 0.5 * smoothstep(3, 14, d);
  if (face === 'atoll') {
    // La passe : le lagon respire par là.
    const a = off(x, z, way), gap = hypot(x, z) * sin(min(a, PI / 2));
    return lerp(min(sand, -2.4), sand + 0.5 * smoothstep(5, 12, d), smoothstep(6, 13, a < PI / 2 ? gap : 1e3));
  }
  if (face === 'marais') {
    const knoll = 6.5 * smoothstep(0.12, 0.42, fbm(x * 0.022 + s, z * 0.022, 52, 2)) * smoothstep(12, 30, d);
    const h = min(sand, 1.35 + 0.25 * sand) + 0.7 * fbm(x * 0.13 + s, z * 0.13, 53, 3) * smoothstep(4, 14, d) + knoll;
    return lerp(h, -0.52 + 0.12 * fbm(x * 0.2 + s, z * 0.2, 54, 2), pool(x, z, d) * smoothstep(3, 0.8, knoll));
  }
  const toRock = max(1 - beach, smoothstep(17, 34, d));
  if (face === 'table') {
    // Le chemin de la falaise : une pente douce, d'un seul côté.
    const ramp = smoothstep(0.42, 0.16, off(x, z, way)), rough = fbm(x * 0.05 + s, z * 0.05, 55, 3), from = 14 + 7 * rough * (1 - ramp);
    const top = 11.5 * smoothstep(from, from + lerp(5, 30, ramp), d), roll = 1.6 * fbm(x * 0.035 + s, z * 0.035, 56, 3) * smoothstep(20, 36, d);
    return sand * 0.75 + steps(top, x, z, (1 - ramp) * smoothstep(0.5, 3, top) * smoothstep(11.4, 9, top)) + roll + (1 - beach) * 1.4 * smoothstep(0, 5, d);
  }
  if (toRock === 0) return sand;
  const crags = ridged(x * 0.034 + s, z * 0.034 + 8.4, 2, 4, 0, 0.14), bumps = fbm(x * 0.2 + s, z * 0.2, 7, 4) * smoothstep(0, 6, d);
  let rock: number;
  if (face === 'dent') {
    const p = hypot(x - heart.x, z - heart.z) + 5 * fbm(x * 0.07 + s, z * 0.07, 57, 3);
    const spur = 5 * smoothstep(48, 28, p), spire = (30 + 8 * ridged(x * 0.09 + s, z * 0.09, 58, 3)) * smoothstep(26, 8, p);
    rock = d * 0.1 + smoothstep(2, 30, d) * (1.5 + 4 * crags * crags) + bumps + spur;
    rock = steps(rock, x, z, smoothstep(1, 8, d) * 0.6) + spire;
  } else if (face === 'croissant') {
    // Le rebord de la caldeira : douce au-dehors, elle tombe à pic dans l'eau.
    const rim = (9 + 7 * fbm(x * 0.03 + s, z * 0.03, 59, 3)) * smoothstep(0, 5, inn) * smoothstep(42, 9, inn) * smoothstep(4, 24, out);
    rock = min(d, 26) * 0.1 + smoothstep(2, 34, out) * 3 * crags * crags + bumps + rim;
    rock = steps(rock, x, z, smoothstep(1, 8, d));
  } else {
    rock = d * 0.1 + smoothstep(2, 44, d) * (2.5 + 12 * crags * crags) + bumps * 1.1;
    rock = steps(rock, x, z, smoothstep(1, 8, d) * 0.8);
  }
  return lerp(sand, max(rock, sand * 0.6), toRock);
}

/** Eau abritée, de 0 à 1 : le lagon, la caldeira, les mares. */
export function calm(x: number, z: number): number {
  const { face } = isle.far!;
  if (face === 'atoll' || face === 'croissant') return smoothstep(2, -5, inner(x, z)) * smoothstep(face === 'atoll' ? -6 : 0, 8, outer(x, z));
  return face === 'marais' ? smoothstep(8, 14, outer(x, z)) : 0;
}
/** Les mares du marais sont douces. */
export const fresh = (x: number, z: number): boolean => isle.far!.face === 'marais' && outer(x, z) > 13;

/** Part de l'île que tient la jungle, et ce qui l'y arrête. */
const WOODS = { foret: 0.62, dent: 0.42, croissant: 0.2, table: 0.1, atoll: 0, marais: 0.4 };
export function jungle(x: number, z: number, h: number): number {
  const { face } = isle.far!, much = WOODS[face];
  if (!much || h < 1.5) return 0;
  const wet = face === 'marais', { s } = cut(), edge = 0.2 - much * 0.72, high = face === 'dent' ? smoothstep(19, 12, h) : 1;
  return smoothstep(edge, edge + 0.22, fbm(x * 0.042 + s, z * 0.042, 71, 3)) * smoothstep(wet ? 1.5 : 2.3, wet ? 2.4 : 3.9, h) * high * smoothstep(4, 11, min(outer(x, z), inner(x, z)));
}

export function meadow(x: number, z: number, h: number): number {
  const { face } = isle.far!, { s } = cut(), patch = smoothstep(0, 0.2, fbm(x * 0.13 + s, z * 0.13, 40, 3));
  const field = face === 'table' ? 0.85 * smoothstep(6, 9.5, h) : face === 'marais' ? 0.7 : face === 'dent' ? 0.25 : 0;
  const low = face === 'marais' ? 0.35 : 1.3;
  return max(patch, field) * smoothstep(low, low + 0.6, h) * smoothstep(30, 20, h) * (1 - 0.85 * jungle(x, z, h)) * (face === 'croissant' ? 0.6 : 1);
}

/** Le trait de côte de la plage, en venant du large. */
export function shoreZ(x: number): number {
  let z = 126;
  while (z > 6 && outer(x, z) <= 0) z -= 2;
  while (outer(x, z) > 0) z += 0.25;
  return z;
}

/** Ce que les matières et la marée doivent savoir du lieu. */
export interface Lay {
  /** Eau claire abritée. */
  lagoon: { x: number; z: number; wide: number; deep: number } | null;
  /** Sable de corail. */
  coral: { x: number; z: number; wide: number; deep: number } | null;
  /** Vase. */
  mud: Round | null;
  /** Cendre : pleine en deçà de `to`, nulle au-delà de `from`. */
  ash: { x: number; z: number; from: number; to: number } | null;
}
export function lay(): Lay {
  const { face } = isle.far!, { R, heart } = cut(), whole = { x: 0, z: 0, wide: R, deep: R };
  if (face === 'atoll') return { lagoon: whole, coral: whole, mud: null, ash: null };
  if (face === 'croissant') return { lagoon: { x: heart.x, z: heart.z, wide: heart.radius, deep: heart.radius }, coral: null, mud: null, ash: { x: heart.x, z: heart.z, from: heart.radius + 40, to: heart.radius + 6 } };
  return { lagoon: null, coral: null, mud: face === 'marais' ? { x: 0, z: 0, radius: R } : null, ash: null };
}
/** Le piton ou la caldeira. */
export const heart = (): Round => cut().heart;

/** Côté d'une case du relevé à pied, en mètres. */
const PACE = 3;
export interface Plan {
  /** Où quelqu'un s'est installé, avant toi. */
  relic: { x: number; z: number; /** Vers la plage d'arrivée. */ yaw: number };
  /** Places possibles pour la source, de la plus proche de la plage à la plus lointaine. */
  springs: [number, number][];
  /** Tout ce que l'on atteint à pied depuis la plage, case par case. */
  walk: [number, number, number][];
}
const plans = new WeakMap<Isle, Plan>();
/** Parcourt l'île depuis la plage : ni eau trop profonde, ni pente trop raide. Le vestige et la source sont toujours sur ce chemin. */
export function plan(): Plan {
  const old = plans.get(isle);
  if (old) return old;
  const half = Math.ceil(isle.reach / PACE) + 6, side = half * 2 + 1, high = new Float32Array(side * side).fill(NaN), seen = new Uint8Array(side * side);
  const h = (i: number, j: number) => { const k = j * side + i; return Number.isNaN(high[k]) ? (high[k] = heightAt((i - half) * PACE, (j - half) * PACE)) : high[k]; };
  const start = Math.round((shoreZ(0) - 9) / PACE) + half, queue = [start * side + half], walk: Plan['walk'] = [];
  seen[queue[0]] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q] % side, j = Math.floor(queue[q] / side), at = h(i, j);
    walk.push([(i - half) * PACE, (j - half) * PACE, at]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, k = b * side + a;
      if (a < 1 || b < 1 || a >= side - 1 || b >= side - 1 || seen[k] || h(a, b) < -0.6 || abs(h(a, b) - at) > PACE * 0.72) continue;
      seen[k] = 1;
      queue.push(k);
    }
  }
  const tilt = (x: number, z: number, r: number) => { let low = 1e9, top = -1e9; for (let k = 0; k < 8; k++) { const y = heightAt(x + sin(k * 0.785) * r, z + cos(k * 0.785) * r); low = min(low, y); top = max(top, y); } return top - low; };
  const land = shoreZ(0) - 9, dry = walk.filter(([, , y]) => y > 1.35), lots = dry.filter(([x, z]) => hypot(x, z - land) > 34 && min(outer(x, z), inner(x, z)) > 9);
  // Le plus plat d'abord, le plus loin ensuite : on ne tombe pas dessus en débarquant.
  let best = lots[0] ?? dry[0] ?? [0, land, 0], top = -1e9;
  const roll = rng(isle.far!.shift + 5);
  for (const c of lots) {
    const score = roll() * 0.5 + min(1, hypot(c[0], c[1] - land) / 110) - tilt(c[0], c[1], 4.5) * 1.3;
    if (score > top) [best, top] = [c, score];
  }
  // Une coque n'a pas quitté la plage où la mer l'a posée.
  const at = best[0] < 0 ? -31 : 31, relic = isle.far!.relic === 'coque' ? { x: at, z: shoreZ(at) - 5.5, yaw: at < 0 ? 1.1 : -1.1 } : { x: best[0], z: best[1], yaw: atan2(-best[0], land - best[1]) };
  const springs = dry.filter(([x, z, y]) => y > 1.5 && y < 9 && hypot(x, z - land) > 11 && hypot(x - relic.x, z - relic.z) > 12).sort((a, b) => hypot(a[0], a[1] - land) - hypot(b[0], b[1] - land))
    .filter(([x, z]) => { const t = tilt(x, z, 1.4); return t > (isle.far!.face === 'atoll' ? 0.12 : 0.35) && t < 1.5; }).slice(0, 12).map(([x, z]): [number, number] => [x, z]);
  const made: Plan = { relic, springs, walk };
  plans.set(isle, made);
  return made;
}

/** Où ne rien poser : le vestige, et chaque place où la source peut sourdre. */
export const reserved = (): Round[] => {
  const { relic, springs } = plan();
  return [{ x: relic.x, z: relic.z, radius: 6.5 }, ...springs.map(([x, z]) => ({ x, z, radius: 1.8 }))];
};
