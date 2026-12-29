import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId } from '../craft/matter';
import type { Craft } from '../craft/raft';
import { DETAIL } from '../core/renderer';
import { pole } from './steading';

/**
 * Coques : la pirogue de peau tendue sur ses côtes, et le voilier bordé à clins. Calculées, dans les matières déjà là.
 * La proue est vers z ; l'origine est le plancher où l'on se tient, à seize centimètres au-dessus de l'eau.
 */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

interface Lines {
  /** Demi-longueur, demi-largeur, bas de la quille, plat-bord au milieu, ce dont il se relève aux bouts, et plancher. */
  long: number;
  half: number;
  keel: number;
  rim: number;
  sheer: number;
  floor: number;
  /** Largeur du tableau arrière, en part de la plus grande ; 0 : pointue des deux bouts. */
  stern: number;
  strakes: number;
  /** Mât, bras du flotteur, barre. */
  mast: [z: number, high: number];
  arm: number;
  helm: [y: number, z: number];
  /** Où l'on se tient : à l'arrière, un peu de côté, la vue libre devant. */
  stand: [x: number, z: number];
}
export const HULLS: Record<Exclude<Craft, 'radeau'>, Lines> = {
  pirogue: { long: 2.75, half: 0.44, keel: -0.36, rim: 0.3, sheer: 0.3, floor: 0.02, stern: 0, strakes: 0, mast: [0.95, 3.5], arm: 1.55, helm: [0.42, -2.0], stand: [0.1, -1.05] },
  voilier: { long: 3.3, half: 1.02, keel: -0.5, rim: 0.52, sheer: 0.42, floor: 0.02, stern: 0.62, strakes: 5, mast: [1.05, 5.1], arm: 0, helm: [0.74, -2.75], stand: [0.42, -1.3] },
};

const beam = (l: Lines, t: number): number => {
  const nose = Math.max(0, 1 - Math.abs(t) ** 2.4) ** 0.8;
  return l.half * (t < 0 && l.stern ? 1 - (1 - l.stern) * t * t : nose);
};
const rimAt = (l: Lines, t: number): number => l.rim + l.sheer * Math.abs(t) ** 2.6 * (t > 0 ? 1 : 0.6);
const keelAt = (l: Lines, t: number): number => l.keel + (rimAt(l, t) - l.keel) * (l.stern && t < 0 ? 0.35 : 0.8) * Math.abs(t) ** 4;
/** Un point de la coque : `t` de la poupe (-1) à la proue (1), `u` d'un plat-bord (-1) à l'autre (1). */
function skin(l: Lines, t: number, u: number, inset = 0): THREE.Vector3 {
  const k = Math.abs(u), top = rimAt(l, t), low = keelAt(l, t) + inset, b = Math.max(0, beam(l, t) - inset * 0.8);
  // Chaque bordage recouvre un peu celui du dessous.
  const lap = l.strakes ? (((1 - k) * l.strakes) % 1) * 0.024 * (inset ? 0 : 1) * Math.min(1, b * 4) : 0;
  return v(Math.sign(u) * (b * Math.sin((Math.min(1, k * 1.04) * Math.PI) / 2) ** 0.8 - lap), low + (top - low) * (1 - Math.cos((k * Math.PI) / 2)) ** 0.9, t * l.long);
}
function shell(l: Lines, inset: number): THREE.BufferGeometry {
  const nt = 34, nu = l.strakes ? 40 : 18, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nt; i++) for (let j = 0; j <= nu; j++) {
    const t = Math.sin(((i / nt) * 2 - 1) * (Math.PI / 2)) * (inset ? 0.985 : 1), u = (j / nu) * 2 - 1, p = skin(l, t, u, inset);
    pos.push(p.x, p.y, p.z);
    uv.push(u * l.half * 1.6, t * l.long);
    if (i < nt && j < nu) {
      const a = i * (nu + 1) + j, b = a + nu + 1;
      idx.push(...(inset ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const tube = (points: THREE.Vector3[], r: number, steps = 24): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, r, 6);
/** Une planche posée de travers, d'un bord à l'autre. */
const plank = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => (g.index ? g.toNonIndexed() : g);
export const fuse = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(list.map(plain));

export type Paint = (g: THREE.BufferGeometry, look: BaseId) => THREE.Mesh;
/** Dessine une coque. `hide` et `wood` : les matières de sa peau et de sa carcasse. */
export function hull(kind: Exclude<Craft, 'radeau'>, own: Paint, hide: BaseId, wood: BaseId): THREE.Group {
  const l = HULLS[kind], g = new THREE.Group(), bones: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [], trim: THREE.BufferGeometry[] = [];
  const ts = Array.from({ length: 13 }, (_, i) => (i / 12) * 2 - 1);
  for (const s of [-1, 1]) bones.push(tube(ts.map((t) => skin(l, t, s).add(v(0, 0.01, 0))), kind === 'voilier' ? 0.042 : 0.03, 40));
  // Les côtes se voient dedans ; l'échine court d'un bout à l'autre.
  for (let i = 0; i < 7; i++) {
    const t = -0.78 + i * 0.26;
    bones.push(tube(Array.from({ length: 9 }, (_, j) => skin(l, t, (j / 4 - 1) * 0.98, 0.035)), kind === 'voilier' ? 0.026 : 0.018, 16));
  }
  bones.push(tube(ts.map((t) => skin(l, t * 0.999, 0).add(v(0, -0.02, 0))), 0.045, 30));
  // Le plancher, en lattes, et les bancs.
  const wide = (t: number) => {
    let u = 1;
    while (u > 0.05 && skin(l, t, u, 0.04).y > l.floor) u -= 0.03;
    return Math.abs(skin(l, t, u, 0.04).x);
  };
  const lattes = kind === 'voilier' ? 9 : 4, w = (wide(0) * 2) / lattes;
  for (let i = 0; i < lattes; i++) {
    const x = (i + 0.5 - lattes / 2) * w;
    let reach = 0.9;
    while (reach > 0.1 && wide(reach) < Math.abs(x) + w / 2) reach -= 0.03;
    let back = -0.9;
    while (back < -0.1 && wide(back) < Math.abs(x) + w / 2) back += 0.03;
    trim.push(plank(w * 0.94, 0.025, (reach - back) * l.long, x, l.floor - 0.012 + (i % 2) * 0.004, ((reach + back) / 2) * l.long));
  }
  for (const t of kind === 'voilier' ? [-0.62, 0.6] : [-0.5, 0.42]) trim.push(plank(beam(l, t) * 1.94, 0.035, 0.24, 0, rimAt(l, t) - 0.13, t * l.long));
  if (l.stern) {
    // Le tableau ferme l'arrière.
    const face = new THREE.Shape(Array.from({ length: 21 }, (_, j) => skin(l, -1, j / 10 - 1)).map((p) => new THREE.Vector2(p.x, p.y)));
    trim.push(new THREE.ExtrudeGeometry(face, { depth: 0.045, bevelEnabled: false }).translate(0, 0, -l.long - 0.02));
  } else for (const s of [-1, 1]) {
    // Les bouts sont cousus, et la poix les ferme.
    for (let i = 0; i < 4; i++) cords.push(new THREE.TorusGeometry(0.05 + i * 0.012, 0.01, 5, 12).translate(0, rimAt(l, 0.97) - 0.02 - i * 0.07, s * (l.long * 0.985 - i * 0.03)));
  }
  g.add(own(shell(l, 0), hide), own(shell(l, 0.03), hide), own(fuse(bones), wood), own(fuse(trim), kind === 'voilier' ? 'bois' : wood));
  if (kind === 'pirogue') {
    const seams = [-0.52, 0.02, 0.5].map((t) => tube(Array.from({ length: 11 }, (_, j) => skin(l, t, (j / 5 - 1) * 0.99).multiplyScalar(1.004)), 0.011, 20));
    g.add(own(fuse(seams), 'resine'));
    for (const t of [-0.78, -0.26, 0, 0.26, 0.78]) for (const s of [-1, 1]) {
      const p = skin(l, t, s);
      for (const d of [-0.02, 0.02]) cords.push(new THREE.TorusGeometry(0.036, 0.008, 5, 10).translate(p.x, p.y + 0.01, p.z + d));
    }
  }
  if (cords.length) g.add(own(fuse(cords), 'liane'));
  return g;
}

/** Écrit la profondeur, jamais la couleur : dessiné juste avant la mer, il l'empêche d'entrer dans la coque. */
const DRY = new THREE.MeshBasicNodeMaterial({ colorWrite: false });
export function lid(kind: Exclude<Craft, 'radeau'>): THREE.Mesh {
  const l = HULLS[kind], n = 24, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = ((i / n) * 2 - 1) * 0.97, x = Math.max(0, beam(l, t) - 0.045), y = rimAt(l, t) - 0.04;
    pos.push(-x, y, t * l.long, x, y, t * l.long);
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, DRY);
  // Vu de la seule caméra du jeu : l'occlusion et l'ombre y verraient un pont.
  m.layers.set(DETAIL);
  m.renderOrder = 0.9;
  return m;
}

/** Les deux bras qui portent le flotteur, et ce qui les attache. */
export function arms(own: Paint, wood: BaseId): THREE.Group {
  const l = HULLS.pirogue, g = new THREE.Group(), poles: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [];
  for (const z of [-0.72, 0.62]) {
    const y = rimAt(l, z / l.long) + 0.04;
    poles.push(tube([v(0.62, y, z), v(0, y + 0.03, z), v(-0.8, y + 0.05, z), v(-l.arm + 0.1, y - 0.1, z), v(-l.arm - 0.04, -0.02, z)], 0.026, 26));
    for (const [x, h] of [[0.42, y], [-0.42, y + 0.02], [-l.arm - 0.02, 0.02]]) for (const d of [-0.018, 0.018]) cords.push(new THREE.TorusGeometry(0.036, 0.009, 5, 10).rotateY(Math.PI / 2).translate(x + d, h, z));
  }
  g.add(own(fuse(poles), wood), own(fuse(cords), 'liane'));
  return g;
}

/** Une toile tendue entre trois coins, creusée vers x ; son côté bas reste au-dessus des yeux ou devant. */
function canvas(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, belly: number): THREE.BufferGeometry {
  const n = 12, pos: number[] = [], uv: number[] = [], idx: number[] = [], row = (i: number) => (i * (i + 1)) / 2;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= i; j++) {
    // Du premier coin vers le côté opposé.
    const s = i / n, r = i ? j / i : 0, p = a.clone().multiplyScalar(1 - s).addScaledVector(b, s * (1 - r)).addScaledVector(c, s * r);
    p.x += belly * 4 * r * (1 - r) * s * (1.6 - s);
    pos.push(p.x, p.y, p.z);
    uv.push(p.z * 0.66, p.y * 0.66);
    if (i < n) idx.push(row(i) + j, row(i + 1) + j, row(i + 1) + j + 1);
    if (i < n && j < i) idx.push(row(i) + j, row(i + 1) + j + 1, row(i) + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Une voile de coque et ses espars. La toile, à part, se gonfle en x. `rank` : la seconde du voilier est un foc. */
export function rig(kind: Exclude<Craft, 'radeau'>, rank: number, own: Paint, cloth: BaseId): { group: THREE.Group; cloth: THREE.Mesh } {
  const l = HULLS[kind], [z, high] = l.mast, g = new THREE.Group(), spars: THREE.BufferGeometry[] = [], ropes: THREE.BufferGeometry[] = [];
  let sheet: THREE.BufferGeometry;
  if (kind === 'pirogue') {
    // Pince de crabe : deux espars s'ouvrent depuis la proue, la toile entre eux.
    const tack = v(0, 0.55, z + 1.0), peak = v(0, 4.0, z + 0.35), clew = v(0, 2.7, z - 1.35);
    spars.push(pole(v(0, l.keel + 0.1, z), v(0, high, z), 0.04), pole(tack, peak, 0.026), pole(tack, clew, 0.026));
    // Devant le barreur : un cordage au ras des yeux barrerait la vue.
    ropes.push(...[-1, 1].map((s) => pole(v(0, high - 0.1, z), v(s * beam(l, 0.2), rimAt(l, 0.2), 0.55), 0.006)), pole(clew, v(-0.42, 0.34, -0.1), 0.006));
    sheet = canvas(tack, peak, clew, 0.34);
  } else if (rank === 0) {
    const foot = 2.02, end = z - 3.3;
    spars.push(pole(v(0, l.keel + 0.12, z), v(0, high, z), 0.062), pole(v(0, foot, z - 0.05), v(0, foot + 0.12, end - 0.1), 0.036));
    ropes.push(pole(v(0, high - 0.06, z), v(0, 0.95, l.long * 0.98), 0.009), ...[-1, 1].map((s) => pole(v(0, high - 0.3, z), v(s * beam(l, 0.2), rimAt(l, 0.2), 0.62), 0.009)), pole(v(0, foot + 0.1, end), v(0, rimAt(l, -0.95), -l.long * 0.95), 0.008));
    sheet = canvas(v(0, high - 0.12, z - 0.08), v(0, foot + 0.06, z - 0.1), v(0, foot + 0.18, end), 0.42);
  } else sheet = canvas(v(0, high - 0.5, z + 0.2), v(0, 1.28, l.long * 0.93), v(0.1, 1.7, z + 0.32), 0.26);
  const mesh = own(sheet, cloth);
  if (spars.length) g.add(own(fuse(spars), 'bois'));
  if (ropes.length) g.add(own(fuse(ropes), 'liane'));
  g.add(mesh);
  return { group: g, cloth: mesh };
}

const models = new Map<string, [THREE.BufferGeometry, BaseId][]>();
/** La même coque, à la taille de ce qui se porte. Calculée une fois. */
export function model(kind: Exclude<Craft, 'radeau'>, hide: BaseId, wood: BaseId): [THREE.BufferGeometry, BaseId][] {
  const key = `${kind}|${hide}|${wood}`, size = kind === 'voilier' ? 0.24 : 0.28;
  let all = models.get(key);
  if (!all) {
    const list: [THREE.BufferGeometry, BaseId][] = [];
    hull(kind, (g, look) => {
      list.push([g.rotateY(Math.PI / 2).scale(size, size, size).translate(0, 0.1, 0), look]);
      return new THREE.Mesh();
    }, hide, wood);
    models.set(key, (all = list));
  }
  return all;
}
