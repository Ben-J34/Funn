import * as THREE from 'three/webgpu';
import { attribute, mix, mx_worley_noise_float, smoothstep, uv, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from '../core/noise';
import { FISH_IDS, type FishId } from '../craft/fish';
import type { N } from './tsl';

/**
 * Les poissons, calculés : un profil, une robe peinte point par point, des nageoires. Une seule matière pour tous.
 * Couchés sur le flanc, tête vers +x ; `UPRIGHT` les remet d'aplomb dans l'eau.
 */
export const UPRIGHT = -1.35;

type RGB = [number, number, number];
interface Look {
  /** Demi-longueur, demi-hauteur, demi-épaisseur, en mètres. */
  long: number; tall: number; thick: number;
  /** Où le corps est le plus haut, de -1 (queue) à 1 (tête), et finesse vers la queue. */
  hump: number; taper: number;
  /** Queue : ouverture, et creux de la fourche. */
  tail: [number, number];
  /** Nageoires du dos et du ventre : début, fin, hauteur. */
  back: [number, number, number][];
  under: [number, number, number][];
  /** Dos, flanc, ventre, nageoires. */
  tone: [RGB, RGB, RGB, RGB];
  /** Teinte ajoutée au point (x, y), de -1 à 1 : bandes, taches, lignes. */
  mark?(x: number, y: number, c: THREE.Color): void;
}

const dye = (c: THREE.Color, [r, g, b]: RGB, k: number) => c.lerp(PAINT.setRGB(r, g, b), Math.min(1, Math.max(0, k)));
const PAINT = new THREE.Color(), bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));

const LOOKS: Record<Exclude<FishId, 'lanterne' | 'raie'>, Look> = {
  sardine: {
    long: 0.085, tall: 0.017, thick: 0.011, hump: 0.15, taper: 0.8, tail: [1.15, 0.75], back: [[0.05, -0.2, 0.5]], under: [[-0.4, -0.7, 0.25]],
    tone: [[0.03, 0.09, 0.13], [0.5, 0.56, 0.58], [0.72, 0.74, 0.72], [0.35, 0.38, 0.36]],
    mark: (x, y, c) => dye(c, [0.02, 0.04, 0.06], 0.8 * bump(y, 0.28, 0.12) * Math.max(0, Math.cos(x * 24)) ** 4 * (x < 0.5 ? 1 : 0)),
  },
  sar: {
    long: 0.145, tall: 0.062, thick: 0.024, hump: 0.25, taper: 0.86, tail: [0.85, 0.5], back: [[0.45, -0.72, 0.3]], under: [[-0.2, -0.7, 0.24]],
    tone: [[0.24, 0.25, 0.23], [0.52, 0.52, 0.47], [0.68, 0.67, 0.62], [0.16, 0.15, 0.13]],
    mark: (x, _, c) => { for (const at of [0.42, 0.16, -0.1, -0.36]) dye(c, [0.09, 0.085, 0.08], 0.55 * bump(x, at, 0.055)); dye(c, [0.02, 0.02, 0.02], bump(x, -0.8, 0.06)); },
  },
  mulet: {
    long: 0.22, tall: 0.044, thick: 0.034, hump: 0.2, taper: 0.7, tail: [1.2, 0.5], back: [[0.22, 0.02, 0.75], [-0.3, -0.52, 0.6]], under: [[-0.32, -0.6, 0.5]],
    tone: [[0.11, 0.13, 0.13], [0.42, 0.45, 0.44], [0.68, 0.68, 0.63], [0.27, 0.28, 0.25]],
    mark: (_, y, c) => dye(c, [0.13, 0.14, 0.14], 0.5 * Math.max(0, Math.cos(y * 26)) ** 2 * (y > -0.35 ? 1 : 0)),
  },
  bar: {
    long: 0.29, tall: 0.062, thick: 0.038, hump: 0.18, taper: 0.76, tail: [1.05, 0.42], back: [[0.32, -0.12, 0.62], [-0.2, -0.58, 0.45]], under: [[-0.34, -0.6, 0.42]],
    tone: [[0.09, 0.12, 0.12], [0.5, 0.54, 0.53], [0.74, 0.74, 0.7], [0.24, 0.26, 0.23]],
    mark: (x, y, c) => { dye(c, [0.15, 0.17, 0.17], 0.6 * bump(y, 0.12, 0.05)); dye(c, [0.04, 0.05, 0.05], 0.7 * bump(x, 0.56, 0.035) * bump(y, 0.15, 0.3)); },
  },
  dorade: {
    long: 0.2, tall: 0.082, thick: 0.032, hump: 0.34, taper: 0.86, tail: [0.95, 0.62], back: [[0.5, -0.72, 0.26]], under: [[-0.18, -0.66, 0.2]],
    tone: [[0.12, 0.16, 0.18], [0.54, 0.56, 0.52], [0.76, 0.75, 0.7], [0.3, 0.27, 0.22]],
    mark: (x, y, c) => { dye(c, [0.86, 0.55, 0.1], 0.95 * bump(x, 0.8, 0.06) * bump(y, 0.62, 0.3)); dye(c, [0.05, 0.05, 0.06], 0.85 * bump(x, 0.5, 0.07) * bump(y, 0.3, 0.22)); dye(c, [0.62, 0.45, 0.16], 0.3 * bump(y, 0, 0.16)); },
  },
  maquereau: {
    long: 0.17, tall: 0.034, thick: 0.026, hump: 0.12, taper: 0.9, tail: [1.5, 0.85], back: [[0.3, 0.06, 0.6], [-0.24, -0.42, 0.45], [-0.56, -0.6, 0.25], [-0.68, -0.72, 0.22]], under: [[-0.26, -0.44, 0.45], [-0.6, -0.64, 0.24]],
    tone: [[0.02, 0.2, 0.22], [0.55, 0.6, 0.58], [0.78, 0.78, 0.74], [0.18, 0.22, 0.22]],
    mark: (x, y, c) => dye(c, [0.01, 0.025, 0.05], 0.95 * Math.max(0, Math.sin(x * 34 + Math.sin(y * 9) * 1.3)) ** 1.5 * (y > 0.08 ? 1 : 0)),
  },
  congre: {
    long: 0.62, tall: 0.052, thick: 0.045, hump: 0.45, taper: 0.62, tail: [0.35, 0], back: [[0.42, -0.97, 0.55]], under: [[0.02, -0.97, 0.4]],
    tone: [[0.05, 0.055, 0.062], [0.13, 0.135, 0.14], [0.46, 0.44, 0.4], [0.05, 0.055, 0.06]],
    mark: (_, y, c) => dye(c, [0.3, 0.3, 0.28], 0.35 * bump(y, 0.05, 0.05)),
  },
  perche: {
    long: 0.15, tall: 0.05, thick: 0.025, hump: 0.3, taper: 0.8, tail: [0.95, 0.4], back: [[0.42, -0.06, 0.6], [-0.14, -0.55, 0.42]], under: [[-0.26, -0.55, 0.42]],
    tone: [[0.09, 0.12, 0.035], [0.38, 0.38, 0.14], [0.68, 0.64, 0.5], [0.62, 0.13, 0.03]],
    mark: (x, y, c) => { for (const at of [0.48, 0.26, 0.04, -0.18, -0.4, -0.62]) dye(c, [0.035, 0.05, 0.02], 0.85 * bump(x, at, 0.05) * (y > -0.5 ? 1 : 0.2)); },
  },
  anguille: {
    long: 0.38, tall: 0.026, thick: 0.023, hump: 0.5, taper: 0.55, tail: [0.3, 0], back: [[0.2, -0.97, 0.5]], under: [[0, -0.97, 0.45]],
    tone: [[0.05, 0.05, 0.025], [0.2, 0.18, 0.08], [0.58, 0.5, 0.26], [0.08, 0.075, 0.04]],
  },
  perroquet: {
    long: 0.19, tall: 0.07, thick: 0.034, hump: 0.2, taper: 0.7, tail: [0.95, 0.15], back: [[0.48, -0.7, 0.26]], under: [[-0.05, -0.66, 0.24]],
    tone: [[0.01, 0.24, 0.3], [0.03, 0.42, 0.42], [0.08, 0.46, 0.34], [0.05, 0.22, 0.5]],
    mark: (x, y, c) => { dye(c, [0.7, 0.2, 0.26], 0.55 * Math.max(0, Math.cos(x * 40) * Math.cos(y * 14)) ** 2); dye(c, [0.85, 0.42, 0.12], 0.7 * bump(x, 0.72, 0.05)); dye(c, [0.8, 0.7, 0.6], bump(x, 1, 0.05)); },
  },
};

function paint(g: THREE.BufferGeometry, tone: (x: number, y: number, z: number, c: THREE.Color) => void, scaly: number): THREE.BufferGeometry {
  const p = g.attributes.position, out = new Float32Array(p.count * 4), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    tone(p.getX(i), p.getY(i), p.getZ(i), c);
    out.set([c.r, c.g, c.b, scaly], i * 4);
  }
  g.setAttribute('robe', new THREE.BufferAttribute(out, 4));
  return g;
}

/** Nageoire : une bande rayonnée, posée dans le plan du poisson. */
function fin(rim: [number, number][], foot: [number, number][], tone: RGB, z = 0): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], n = rim.length - 1;
  for (let i = 0; i < n; i++) for (const [row, k] of [[foot, 0], [foot, 1], [rim, 1], [foot, 0], [rim, 1], [rim, 0]] as const) {
    const [x, y] = row[i + k];
    pos.push(x, y, z);
    uvs.push((i + k) / n, row === rim ? 1 : 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return paint(g, (x, y, _, c) => c.setRGB(...tone).multiplyScalar(0.75 + 0.5 * fbm(x * 90, y * 20, 1, 2)), 0);
}

const eyes = (x: number, y: number, z: number, r: number): THREE.BufferGeometry[] => [-1, 1].flatMap((side) => [
  paint(new THREE.SphereGeometry(r, 12, 8).scale(1, 1, 0.5).translate(x, y, z * side).toNonIndexed(), (_x, _y, _z, c) => c.setRGB(0.5, 0.46, 0.32), 0),
  paint(new THREE.SphereGeometry(r * 0.6, 10, 8).scale(1, 1, 0.5).translate(x, y, (z + r * 0.32) * side).toNonIndexed(), (_x, _y, _z, c) => c.setRGB(0.006, 0.006, 0.008), 0),
]);

function build(l: Look): THREE.BufferGeometry {
  const { long, tall, thick, hump } = l;
  // Hauteur du corps le long de l'échine.
  const high = (x: number) => {
    const k = x > hump ? (x - hump) / (1 - hump) : (hump - x) / (1 + hump);
    return x > hump ? Math.sqrt(Math.max(0, 1 - k ** 2.3)) : 1 - l.taper * k ** 1.7;
  };
  const body = new THREE.CylinderGeometry(1, 1, 2, 28, 44, false).rotateZ(-Math.PI / 2).toNonIndexed(), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), h = high(x), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * long, y * tall * h * (y > 0 ? 1 : 0.92), z * thick * h ** 0.8 * (1 - 0.35 * Math.abs(y)));
  }
  body.computeVertexNormals();
  paint(body, (x, y, _, c) => {
    const u = x / long, v = y / (tall * Math.max(0.12, high(u)));
    c.setRGB(...l.tone[1]);
    dye(c, l.tone[0], (v - 0.1) / 0.55);
    dye(c, l.tone[2], (-v - 0.12) / 0.5);
    l.mark?.(u, v, c);
    // Bouche et ouïe.
    dye(c, [0.05, 0.04, 0.04], 0.7 * bump(u, 0.52, 0.014) * (Math.abs(v) < 0.7 ? 1 : 0) + 0.9 * bump(v, -0.12 - (1 - u) * 1.4, 0.07) * (u > 0.9 ? 1 : 0));
    c.multiplyScalar(0.86 + 0.32 * fbm(x * 70, y * 70, 3, 3));
  }, 1);
  const at = (x: number, side: number): [number, number] => [x * long, side * tall * high(x) * (side > 0 ? 0.94 : 0.86)];
  const strip = ([a, b, h]: [number, number, number], side: number) => {
    const n = 14, foot: [number, number][] = [], rim: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, [x, y] = at(a + (b - a) * k, side);
      foot.push([x, y]);
      rim.push([x - long * 0.05, y + side * tall * h * Math.min(1, k * 5 + 0.25) * (1 - 0.75 * k ** 1.5) * (0.9 + 0.1 * Math.cos(i * Math.PI))]);
    }
    return fin(rim, foot, l.tone[3]);
  };
  const [open, fork] = l.tail, w = tall * open, end = -long * 0.97, stem = tall * high(-1) * 0.9;
  const rim = Array.from({ length: 13 }, (_, i): [number, number] => { const k = i / 6 - 1; return [end - long * 0.3 * (1 - fork * (1 - Math.abs(k) ** 1.3)), w * k]; });
  const parts = [
    body, ...l.back.map((b) => strip(b, 1)), ...l.under.map((b) => strip(b, -1)),
    fin(rim, rim.map((_, i) => [end + long * 0.03, stem * (i / 6 - 1)]), l.tone[3]),
    ...eyes(long * 0.78, tall * 0.22 * high(0.78), thick * high(0.78) ** 0.8 * 0.82, Math.min(0.011, tall * 0.13) * (long > 0.3 ? 1.4 : 1)),
  ];
  // Pectorales, un peu écartées du corps.
  for (const side of [-1, 1]) {
    const g = fin([[0.2, -0.05], [0.12, 0.0], [0.13, -0.3], [0.24, -0.42]].map(([x, y]) => [x * long, y * tall * 1.2]), [[0.44, -0.12], [0.44, -0.16], [0.44, -0.22], [0.44, -0.28]].map(([x, y]) => [x * long, y * tall]), l.tone[3]);
    parts.push(g.translate(-0.44 * long, 0, 0).rotateY(side * 0.35).translate(0.44 * long, 0, side * thick * 0.96));
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('normal'); g.computeVertexNormals(); return g; }));
}

/** La raie : une aile en losange, bombée au milieu, et sa queue. Elle repose à plat. */
function ray(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 2, 40, 40).toNonIndexed(), both: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const w = g.clone(), p = w.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), r = Math.max(Math.abs(a), Math.abs(b)), t = Math.atan2(b, a), rim = ((Math.abs(Math.cos(t)) / 0.23) ** 1.25 + (Math.abs(Math.sin(t)) / 0.33) ** 1.25) ** -0.8;
      const x = Math.cos(t) * r * rim, z = Math.sin(t) * r * rim, dome = Math.max(0, 1 - (x / 0.2) ** 2 - (z / 0.12) ** 2);
      p.setXYZ(i, x, side * (0.052 * dome ** 0.8 * (side > 0 ? 1 : 0.35) + 0.008 * (1 - r ** 4)) + 0.02 - 0.05 * Math.max(0, r - 0.6) * Math.abs(Math.sin(t)), z);
    }
    if (side < 0) for (let i = 0; i < p.count; i += 3) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, y, z); }
    // Le plan regardait vers +z : on le retourne pour que le dos soit au-dessus.
    for (let i = 0; i < p.count; i += 3) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, y, z); }
    w.computeVertexNormals();
    both.push(paint(w, (x, _, z, c) => {
      if (side < 0) return void c.setRGB(0.68, 0.64, 0.58);
      const n = fbm(x * 26, z * 26, 5, 3), spot = fbm(x * 55 + 9, z * 55, 2, 2);
      c.setRGB(0.23, 0.17, 0.1).multiplyScalar(0.6 + 0.9 * n);
      dye(c, [0.5, 0.42, 0.28], spot > 0.6 ? 0.55 : 0);
      dye(c, [0.4, 0.33, 0.24], (Math.hypot(x, z) - 0.2) * 5);
    }, 0.35));
  }
  const tail = new THREE.CylinderGeometry(0.004, 0.017, 0.36, 8, 6).rotateZ(Math.PI / 2).translate(-0.35, 0.018, 0).toNonIndexed();
  both.push(paint(tail, (_x, _y, _z, c) => c.setRGB(0.17, 0.13, 0.08), 0));
  for (const s of [-1, 1]) both.push(paint(new THREE.SphereGeometry(0.013, 10, 8).translate(0.12, 0.062, s * 0.034).toNonIndexed(), (_x, y, _z, c) => c.setRGB(0.02, 0.018, 0.015).multiplyScalar(y > 0 ? 1 : 2), 0));
  return mergeGeometries(both.map((q) => { q.deleteAttribute('normal'); q.computeVertexNormals(); return q; }));
}

/** Écailles nacrées sur le corps, membrane rayée sur les nageoires. */
export function fishMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0.28 });
  const robe: N = attribute('robe', 'vec4'), at: N = uv(), scale: N = mx_worley_noise_float(at.mul(vec2(46, 70)) as N) as N;
  const rays: N = at.x.mul(90).sin().mul(0.16).add(0.9);
  const lace: N = smoothstep(0.75, 0.25, scale).mul(0.34).add(0.78);
  m.colorNode = robe.rgb.mul(mix(rays, lace, robe.a));
  m.roughnessNode = robe.a.mul(-0.2).add(0.5).add(scale.mul(0.12).mul(robe.a));
  return m;
}

/** Une forme par espèce ; le poisson-lanterne garde la sienne. */
export function fishShapes(): Record<Exclude<FishId, 'lanterne'>, THREE.BufferGeometry> {
  return Object.fromEntries(FISH_IDS.filter((id) => id !== 'lanterne').map((id) => {
    if (id === 'raie') return [id, ray()];
    const l = LOOKS[id as 'sar'];
    return [id, build(l).rotateX(-UPRIGHT).translate(0, l.thick * 0.9, 0)];
  })) as Record<Exclude<FishId, 'lanterne'>, THREE.BufferGeometry>;
}
