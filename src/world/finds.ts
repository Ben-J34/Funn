import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { float, mix, normalView, positionGeometry, sin, smoothstep, texture, time, uniform, vec3 } from 'three/tsl';
import { rng } from '../core/noise';
import { drape, gain } from './materials';
import { rockGeometry } from './rocks';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Formes et matières de ce que l'île amène certains jours, et de ce qu'on en fait. */

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const line = (points: THREE.Vector3[], r: number, steps = 24, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), steps, r, 5, closed);
const ring = (r: number, thick: number, x: number, squash = 1) => new THREE.TorusGeometry(r, thick, 5, 26).scale(1, squash, 1).rotateY(Math.PI / 2).translate(x, 0, 0);

/** Une valve de palourde, bombée et striée. */
function valve(size: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(size, 26, 9, 0, Math.PI * 2, 0, 1.45), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / size;
    p.setXYZ(i, x * 1.22, p.getY(i) * 0.5 + size * 0.018 * Math.sin(d * 34), z * (1 - 0.2 * (x / size) ** 2) * 0.96 + size * 0.1);
  }
  g.computeVertexNormals();
  return g;
}
export const CLAMS = mergeGeometries([[0, 0, 0.062, 0.3], [0.1, 0.03, 0.052, 2.1], [-0.05, 0.09, 0.056, 4.2]].flatMap(([x, z, size, turn]) =>
  [valve(size), valve(size).rotateX(Math.PI)].map((g) => g.rotateZ(0.12).rotateY(turn).translate(x, size * 0.46, z))));

/** Verre bombé des deux côtés, serti d'un mince cerclage. */
const bead = (r: number) => new THREE.SphereGeometry(r, 26, 14).scale(1, 0.2, 1);
export const LENS = mergeGeometries([bead(0.066).toNonIndexed(), new THREE.TorusGeometry(0.066, 0.006, 6, 34).rotateX(Math.PI / 2).toNonIndexed()]).translate(0, 0.02, 0);

/** Pierre tombée : fondue en surface, creusée par l'air. */
export const STAR = (() => {
  const g = rockGeometry(77, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const pit = Math.max(0, Math.sin(x * 6.1 + z * 2.3) * Math.sin(y * 5.7 - x * 2.9) * Math.sin(z * 6.4 + y * 1.8)) * 0.2;
    p.setXYZ(i, x * (1 - pit), y * (1 - pit), z * (1 - pit));
  }
  g.computeVertexNormals();
  return g.scale(0.13, 0.105, 0.115).translate(0, 0.075, 0);
})();

const TALLOW = mergeGeometries([[0, 0.035, 0, 0.075], [0.07, 0.025, 0.03, 0.05], [-0.05, 0.028, -0.045, 0.052]].map(([x, y, z, r]) => new THREE.SphereGeometry(r, 16, 10).scale(1, 0.6, 0.85).translate(x, y, z)));
/** Corne couchée, qui se courbe et s'effile. */
const HORN = (() => {
  const path = new THREE.CatmullRomCurve3([v(-0.13, 0.03, -0.02), v(-0.05, 0.032, 0.045), v(0.05, 0.03, 0.05), v(0.14, 0.018, -0.01)]), g = new THREE.TubeGeometry(path, 40, 0.03, 10, false), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 11) / 40, c = path.getPoint(t), k = (1 - t ** 1.4) * (1 + 0.07 * Math.sin(t * 90)) + 0.03;
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
  }
  g.computeVertexNormals();
  return g;
})();
/** Une poignée d'épis, les têtes du même côté. */
const EARS = mergeGeometries(Array.from({ length: 11 }, (_, i) => {
  const a = i * 2.4, r = 0.012 * Math.sqrt(i), tip = v(0.1 + 0.05 * Math.sin(i * 3.7), 0.03 + Math.cos(a) * r * 3, Math.sin(a) * r * 4.4), foot = v(-0.2, 0.022 + Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6), dir = tip.clone().sub(foot).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), dir);
  const grains = Array.from({ length: 9 }, (_, k) => new THREE.SphereGeometry(0.0085, 6, 4).scale(1.75, 0.8, 0.8).rotateZ(0.5 * (k % 2 ? 1 : -1)).translate(k * 0.0085, (k % 2 ? 1 : -1) * 0.006, 0.005 * Math.sin(k * 2.1)).applyQuaternion(turn).translate(tip.x, tip.y, tip.z));
  return mergeGeometries([line([foot, foot.clone().lerp(tip, 0.55).add(v(0, 0.006, 0)), tip], 0.0028, 6), ...grains]);
}));
/** Un œuf, le gros bout en arrière. */
const EGG = (() => {
  const g = new THREE.SphereGeometry(0.036, 20, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1.32, k = 1 - x * 3.2;
    p.setXYZ(i, x, p.getY(i) * k + 0.037, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();
/** Outre : une nappe cousue sur elle-même, son goulot lié, sa bretelle. Couchée sur x. */
export const SKIN_BAG = (() => {
  const g = new THREE.SphereGeometry(1, 26, 18).rotateZ(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i), neck = t > 0.55 ? 1 - ((t - 0.55) / 0.45) ** 0.5 * 0.35 : 1, a = Math.atan2(p.getZ(i), p.getY(i));
    const r = (0.085 + 0.02 * Math.sin(t * 2.2 + 2.4)) * neck * (1 + 0.035 * Math.sin(a * 7 + t * 6) * Math.abs(t));
    p.setXYZ(i, t * 0.17, Math.max(0.004, p.getY(i) * r + 0.075), p.getZ(i) * r);
  }
  g.computeVertexNormals();
  return mergeGeometries([g, new THREE.CylinderGeometry(0.024, 0.032, 0.07, 14).rotateZ(-Math.PI / 2).translate(0.185, 0.085, 0)]);
})();
export const SKIN_TIES = mergeGeometries([ring(0.031, 0.0065, 0.165).translate(0, 0.085, 0), ring(0.031, 0.0065, 0.178).translate(0, 0.085, 0), line([v(0.17, 0.11, 0.01), v(0.09, 0.24, 0.05), v(-0.06, 0.24, 0.05), v(-0.165, 0.09, 0.01)], 0.008, 24)]);
/** Miche fendue, et boule de pâte ; meule entamée. */
const lump = (x: number, y: number, z: number, slash: number) => {
  const g = new THREE.SphereGeometry(1, 34, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), d = p.getZ(i), cut = b > 0.3 ? Math.max(0, Math.cos(a * 9 + d * 2.5)) ** 10 * slash * (b - 0.3) : 0, k = 1 + 0.03 * Math.sin(a * 5 + d * 7) + 0.02 * Math.sin(d * 13 + b * 4);
    p.setXYZ(i, a * x * k, Math.max(-0.62, b) * y * (1 - cut) * k + y * 0.62, d * z * k);
  }
  g.computeVertexNormals();
  return g;
};
export const LOAF = lump(0.15, 0.075, 0.1, 0.34), DOUGH = lump(0.105, 0.062, 0.095, 0);
export const CHEESE = mergeGeometries([new THREE.CylinderGeometry(0.095, 0.1, 0.062, 30, 1, false, 0.45, Math.PI * 2 - 0.9).toNonIndexed(), ...[0.45, -0.45].map((a) => new THREE.PlaneGeometry(0.097, 0.062).translate(0.0485, 0, 0).rotateY(a - Math.PI / 2).toNonIndexed())]).translate(0, 0.031, 0);
/** Teintes de ce qui se mange blanc ou doré, sur une même matière. */
const tone = (r: number, g: number, b: number) => ({ tint: v(r, g, b), glow: v(0, 0, 0) });
export const FARE = { pate: tone(1, 0.96, 0.84), pain: tone(0.74, 0.42, 0.17), lait: tone(1.12, 1.12, 1.08), fromage: tone(1.05, 0.88, 0.52) };

/** Trois plumes : une hampe, des barbes légèrement bombées. */
const PLUMES = mergeGeometries([[0, 0.02, 0, 0.3], [0.02, 0.032, 0.03, 1.5], [-0.03, 0.026, -0.02, -1]].map(([x, y, z, turn]) => {
  const g = new THREE.PlaneGeometry(0.24, 0.05, 16, 4).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.24 + 0.5, wide = u < 0.2 ? 0.08 : Math.sin(((u - 0.2) / 0.8) ** 0.7 * Math.PI) ** 0.6, w = p.getZ(i) * wide;
    p.setXYZ(i, p.getX(i), 0.02 * Math.sin(u * 3) - Math.abs(w) * 0.35, w);
  }
  g.computeVertexNormals();
  return g.rotateY(turn).translate(x, y, z);
}));

/** Panier d'épaule : ventru, son arceau par-dessus. */
export const PANNIER = (() => {
  const parts: THREE.BufferGeometry[] = [], wide = (t: number) => 0.13 + 0.075 * Math.sin(0.35 + t * 1.75);
  for (let i = 0; i < 13; i++) {
    const t = i / 12, points = Array.from({ length: 36 }, (_, k) => {
      const a = (k / 36) * Math.PI * 2, weave = 0.007 * Math.cos(k * Math.PI * 0.5 + (i % 2) * Math.PI);
      return v(Math.cos(a) * (wide(t) + weave) * 1.25, 0.02 + t * 0.24 + 0.003 * Math.sin(k * 2.1 + i), Math.sin(a) * (wide(t) + weave));
    });
    parts.push(line(points, i === 12 ? 0.013 : 0.0085, 72, true));
  }
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    parts.push(line([0, 0.3, 0.65, 1].map((t) => v(Math.cos(a) * wide(t) * 1.25, 0.01 + t * 0.25, Math.sin(a) * wide(t))), 0.007, 10));
  }
  parts.push(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 24).scale(1.2, 1, 0.95).translate(0, 0.016, 0));
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
})();
export const HANDLE = line([v(-0.24, 0.2, 0), v(-0.22, 0.38, 0), v(0, 0.5, 0), v(0.22, 0.38, 0), v(0.24, 0.2, 0)], 0.013, 30);

/** Lanterne : une claie roulée en cage au bout d'une poignée, tendue d'une peau. Couchée sur x, la flamme au milieu. */
export const CAGE = { from: 0.06, to: 0.34, r: 0.085 };
export const LANTERN = (() => {
  const { from, to, r } = CAGE, parts: THREE.BufferGeometry[] = [ring(r, 0.008, from), ring(r * 1.06, 0.007, (from + to) / 2), ring(r, 0.008, to)];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, y = Math.cos(a) * r, z = Math.sin(a) * r;
    parts.push(line([v(from, y, z), v((from + to) / 2, y * 1.08, z * 1.08), v(to, y, z)], 0.0055, 8));
    if (k % 2) parts.push(line([v(from, y, z), v(from - 0.05, y * 0.3, z * 0.3)], 0.006, 4), line([v(to, y, z), v(to + 0.05, y * 0.25, z * 0.25)], 0.005, 4));
  }
  parts.push(new THREE.CylinderGeometry(0.017, 0.02, 0.34, 9).rotateZ(-Math.PI / 2).translate(from - 0.2, 0, 0));
  return mergeGeometries(parts).translate(0, 0.03, 0);
})();
export const SHADE = (() => {
  const { from, to, r } = CAGE, g = new THREE.CylinderGeometry(r * 0.97, r * 0.97, to - from - 0.012, 26, 8, true).rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getY(i)), k = 1 + 0.05 * Math.cos(((p.getX(i) - from) / (to - from) - 0.5) * 3) - 0.035 * Math.cos(a * 8 + Math.PI);
    p.setXYZ(i, p.getX(i), p.getY(i) * k + 0.03, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();
/** Feu de la lanterne : 0 éteinte, 1 allumée. */
export const lampLit: N = uniform(0);
/** Feu des lampes de chemin : il monte avec la nuit. */
export const nightLit: N = uniform(0);

/** Longue-vue : deux étuis emboîtés, cerclés de lien, un verre à chaque bout. Couchée sur x. */
export const TUBE = mergeGeometries([
  new THREE.CylinderGeometry(0.036, 0.033, 0.27, 22, 6, true).rotateZ(-Math.PI / 2).translate(0.13, 0, 0),
  new THREE.CylinderGeometry(0.027, 0.026, 0.24, 20, 6, true).rotateZ(-Math.PI / 2).translate(-0.1, 0, 0),
]).translate(0, 0.04, 0);
export const BANDS = mergeGeometries([[0.262, 0.036], [0.25, 0.037], [0.01, 0.034], [0.0, 0.034], [0.12, 0.035], [-0.212, 0.027], [-0.205, 0.028]].map(([x, r]) => ring(r, 0.005, x))).translate(0, 0.04, 0);
export const EYES = mergeGeometries([[0.255, 0.034], [-0.21, 0.025]].map(([x, r]) => bead(r).rotateZ(Math.PI / 2).translate(x, 0.04, 0)));

/** Une botte de peau, plissée à la cheville ; la paire se pose côte à côte. */
const boot = (side: number) => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 22, 22), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, cap = Math.hypot(p.getX(i), p.getZ(i)) < 0.5 ? 0 : 1, a = Math.atan2(p.getZ(i), p.getX(i));
    // Du bout du pied (t = 0) au haut de la jambe (t = 1), le long d'un coude.
    const bend = Math.min(1, Math.max(0, (t - 0.38) / 0.24)), k = bend * bend * (3 - 2 * bend), foot = Math.min(1, t / 0.5), leg = Math.max(0, (t - 0.5) / 0.5);
    const r = (0.034 + 0.024 * Math.sin(Math.min(1, foot * 1.15) * 1.8) + leg * 0.018 + 0.004 * Math.sin(t * 46)) * cap, x = 0.17 - foot * 0.2, y = 0.045 + leg * 0.23;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    p.setXYZ(i, x + k * px, Math.max(0.002, y + (1 - k) * px * 0.9 + k * px * 0.25), pz * (1 - 0.1 * k) + side * 0.075);
  }
  g.computeVertexNormals();
  return g;
};
export const BOOTS = mergeGeometries([boot(-1), boot(1)]);
export const LACES = mergeGeometries([-1, 1].flatMap((s) => [0.1, 0.115, 0.13].map((y) => new THREE.TorusGeometry(0.066, 0.006, 5, 22).rotateX(Math.PI / 2 + 0.2).translate(-0.03, y, s * 0.075))));

/** Caisse défoncée et tonneau, à demi pris par le sable. */
export const CRATE = (() => {
  const rand = rng(515), parts: THREE.BufferGeometry[] = [], plank = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d, 5, 1, 1);
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) if (z < 0 || i < 3) parts.push(plank(0.86 + rand() * 0.05, 0.13, 0.024).rotateZ((rand() - 0.5) * 0.05).translate((rand() - 0.5) * 0.03, 0.07 + i * 0.145, z * 0.29));
  for (const x of [-1, 1]) for (let i = 0; i < 4; i++) parts.push(plank(0.56, 0.13, 0.024).rotateY(Math.PI / 2).translate(x * 0.41, 0.07 + i * 0.145, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(new THREE.BoxGeometry(0.05, 0.6, 0.05).translate(x * 0.375, 0.29, z * 0.255));
  // Le couvercle a cédé : deux planches restent, de travers.
  parts.push(plank(0.9, 0.024, 0.15).rotateY(0.05).translate(0.01, 0.6, -0.2), plank(0.88, 0.024, 0.14).rotateX(0.5).rotateY(-0.16).translate(0.06, 0.57, 0.06), plank(0.7, 0.024, 0.13).rotateY(0.7).rotateZ(0.1).translate(0.68, 0.05, 0.42));
  parts.push(new THREE.BoxGeometry(0.8, 0.02, 0.54).translate(0, 0.02, 0));
  return mergeGeometries(parts);
})();
export const BARREL = (() => {
  const staves = Array.from({ length: 16 }, (_, i) => {
    const g = new THREE.BoxGeometry(0.118, 0.82, 0.026, 2, 10, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k), belly = Math.cos((y / 0.41) * 1.05);
      p.setXYZ(k, p.getX(k) * (0.78 + 0.22 * belly), y, p.getZ(k) + 0.22 + 0.075 * belly);
    }
    g.computeVertexNormals();
    return g.rotateY((i / 16) * Math.PI * 2);
  });
  return mergeGeometries([...staves, new THREE.CylinderGeometry(0.25, 0.25, 0.024, 22).translate(0, -0.36, 0), new THREE.CylinderGeometry(0.25, 0.25, 0.024, 22, 1, false, 0, 4.4).translate(0, 0.35, 0)]);
})();
export const HOOPS = mergeGeometries([[-0.33, 0.262], [-0.16, 0.302], [0.16, 0.302], [0.33, 0.262]].map(([y, r]) => new THREE.CylinderGeometry(r, r, 0.042, 32, 1, true).translate(0, y, 0)));

/** Voile échouée : un grand pan mouillé, drapé sur sa vergue. */
export const WASHED = (() => {
  const g = new THREE.PlaneGeometry(2.3, 1.5, 46, 32).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), over = 0.13 * Math.exp(-((z + 0.38) ** 2) / 0.018), edge = Math.max(Math.abs(x) / 1.15, Math.abs(z) / 0.75);
    const fold = 0.035 * Math.sin(x * 7 + z * 3) + 0.026 * Math.sin(z * 13 - x * 6) + 0.014 * Math.sin(x * 23 + z * 17);
    p.setXYZ(i, x + 0.05 * Math.sin(z * 8), over + 0.045 + fold * (1.1 - 0.5 * edge) - 0.05 * Math.max(0, edge - 0.75) * 4, z + 0.06 * Math.sin(x * 6.3));
  }
  g.computeVertexNormals();
  return g;
})();

/** Marque dans le sable découvert : un renflement, un trou, un filet rejeté autour. */
export const MOUND = (() => {
  const parts: THREE.BufferGeometry[] = [], disc = new THREE.RingGeometry(0.012, 0.44, 44, 16).rotateX(-Math.PI / 2), p = disc.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), rough = 0.012 * Math.sin(x * 31) * Math.sin(z * 27 + 1);
    p.setY(i, 0.085 * Math.exp(-((d - 0.13) ** 2) / 0.012) - 0.05 * Math.exp(-(d * d) / 0.0022) + rough * (1 - d / 0.44) - 0.03 * (d / 0.44) ** 3);
  }
  disc.computeVertexNormals();
  parts.push(disc);
  const cast: THREE.Vector3[] = [];
  for (let i = 0; i < 46; i++) cast.push(v(0.24 + Math.cos(i * 0.9) * (0.045 - i * 0.0007), 0.035 + i * 0.0007, 0.06 + Math.sin(i * 0.9) * (0.045 - i * 0.0007)));
  parts.push(line(cast, 0.009, 110));
  return mergeGeometries(parts);
})();

/** Aspects des trois matières que l'île n'amène que certains jours. */
export function findLooks(tex: Textures) {
  const clam = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42, clearcoat: 0.25, side: THREE.DoubleSide }), p: N = positionGeometry;
  const band: N = sin(p.x.mul(p.x).add(p.z.mul(p.z)).sqrt().mul(420)).mul(0.5).add(0.5);
  clam.colorNode = mix(vec3(0.33, 0.25, 0.17), vec3(0.62, 0.55, 0.43), band.mul(0.5).add((texture(tex.noise, p.xz.mul(5)) as N).r.mul(0.6)));
  const lens = new THREE.MeshPhysicalNodeMaterial({ color: 0x9fb4b0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, side: THREE.DoubleSide });
  const face: N = (normalView as N).z.abs();
  lens.opacityNode = mix(float(0.95), float(0.4), smoothstep(0.2, 0.9, face));
  const star = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.38, metalness: 0.55 }), at: N = (texture(tex.noise, drape().mul(2.1)) as N).toVar();
  star.colorNode = mix(vec3(0.03, 0.028, 0.032), vec3(0.13, 0.115, 0.11), at.r);
  // Des veines claires, qui frémissent sans rythme : tout le contraire du pouls de l'algue.
  const crack: N = smoothstep(0.035, 0.0, at.g.sub(0.5).abs()).mul(smoothstep(0.35, 0.6, at.b));
  const quiver: N = sin(time.mul(7.3).add(at.r.mul(20))).mul(sin(time.mul(4.1).add(at.b.mul(31)))).mul(0.4).add(0.6);
  star.emissiveNode = vec3(0.55, 0.8, 1).mul(crack.mul(quiver).mul(1.5).add(0.012));
  // La chasse : graisse en mottes luisantes, corne annelée, plumes éparses.
  const tallow = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, clearcoat: 0.4 });
  tallow.colorNode = mix(vec3(0.62, 0.52, 0.36), vec3(0.84, 0.78, 0.62), at.r);
  const horn = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.4, clearcoat: 0.3 });
  horn.colorNode = mix(vec3(0.09, 0.07, 0.05), vec3(0.42, 0.33, 0.22), sin((positionGeometry as N).x.mul(150)).mul(0.25).add(at.r.mul(0.8)));
  const down = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  down.colorNode = mix(vec3(0.24, 0.21, 0.17), vec3(0.1, 0.36, 0.28), smoothstep(0.02, 0.09, p.x)).mul(sin(p.x.sub(p.z.abs()).mul(420)).mul(0.12).add(0.9));
  const straw = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  straw.colorNode = mix(vec3(0.3, 0.24, 0.1), vec3(0.66, 0.5, 0.21), smoothstep(-0.18, 0.16, p.x).mul(0.7).add(at.r.mul(0.35)));
  const eggshell = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.55, clearcoat: 0.12 });
  eggshell.colorNode = mix(vec3(0.74, 0.65, 0.5), vec3(0.36, 0.24, 0.15), smoothstep(0.6, 0.68, (texture(tex.noise, drape().mul(9)) as N).g));
  return { epis: { geo: EARS, mat: straw }, oeuf: { geo: EGG, mat: eggshell }, graisse: { geo: TALLOW, mat: tallow }, corne: { geo: HORN, mat: horn }, plume: { geo: PLUMES, mat: down }, palourde: { geo: CLAMS, mat: clam }, loupe: { geo: LENS, mat: lens }, etoile: { geo: STAR, mat: star } };
}

/** La peau tendue de la lanterne : éteinte, un cuir mince ; allumée, elle garde la lumière. */
export function shadeMaterial(tex: Textures, lit: N = lampLit): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide }), at: N = drape().mul(3).toVar();
  const skin: N = mix(vec3(0.36, 0.25, 0.14), vec3(0.6, 0.46, 0.29), (texture(tex.noise, at.mul(0.4)) as N).r).mul(gain((texture(tex.photo.lin.c, at) as N).rgb));
  m.colorNode = skin;
  const heart: N = smoothstep(0.19, 0.02, (positionGeometry as N).x.sub((CAGE.from + CAGE.to) / 2 - 0.02).abs());
  m.emissiveNode = skin.mul(vec3(1.9, 0.92, 0.36)).mul(heart.mul(2.1).add(0.5)).mul(sin(time.mul(9.1)).mul(sin(time.mul(5.3))).mul(0.08).add(1)).mul(lit);
  return m;
}
