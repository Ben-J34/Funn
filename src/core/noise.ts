/** Bruit déterministe côté CPU : la même île pour tout le monde, à chaque partie. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Bruit de valeur 3D dans [-1, 1]. `period` > 0 le rend raccordable en x et y. */
export function noise(x: number, y: number, z = 0, period = 0): number {
  // Appelé des millions de fois au démarrage : ni fonction locale, ni allocation.
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
  if (period) {
    x0 = mod(x0, period);
    x1 = mod(x1, period);
    y0 = mod(y0, period);
    y1 = mod(y1, period);
  }
  const p0 = plane(x0, x1, y0, y1, iz, fx, fy);
  return (fz === 0 ? p0 : p0 + (plane(x0, x1, y0, y1, iz + 1, fx, fy) - p0) * fz) * 2 - 1;
}

function plane(x0: number, x1: number, y0: number, y1: number, k: number, fx: number, fy: number): number {
  const a = hash(x0, y0, k), b = hash(x1, y0, k), c = hash(x0, y1, k), d = hash(x1, y1, k);
  return a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy;
}

export function fbm(x: number, y: number, z = 0, octaves = 5, period = 0): number {
  let sum = 0, amp = 0.5, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * f, y * f, z * f + i * 17.3, period * f);
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

/** Crêtes vives, pour la roche. Dans [0, 1]. `blunt` émousse leur fil : à 0, chaque croisement de crêtes fait une pointe. */
export function ridged(x: number, y: number, z = 0, octaves = 5, period = 0, blunt = 0): number {
  let sum = 0, amp = 0.5, f = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    const a = noise(x * f, y * f, z * f + i * 31.7, period * f), n = 1 - (blunt ? Math.sqrt(a * a + blunt * blunt) : Math.abs(a));
    sum += amp * n * n;
    total += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / total;
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
