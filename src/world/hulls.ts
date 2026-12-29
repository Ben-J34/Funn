import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId } from '../craft/matter';
import type { Hull } from '../craft/raft';
import { DETAIL } from '../core/renderer';
import { pole } from './steading';

/**
 * Coques : la pirogue de peau tendue sur ses côtes, seule ou par deux sous un plancher, le voilier bordé à clins, la goélette à deux mâts. Calculées, dans les matières déjà là.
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
  /** Écart des deux coques à l'axe ; 0 : il n'y en a qu'une. */
  twin: number;
  /** Mât, bras du flotteur, barre. */
  mast: [z: number, high: number];
  arm: number;
  helm: [y: number, z: number];
  /** Où l'on se tient : à l'arrière, un peu de côté, la vue libre devant. */
  stand: [x: number, z: number, y?: number];
  /** Bancs, de la poupe (-1) à la proue (1). */
  seats: number[];
  /** Taille de ce que l'on porte en main. */
  small: number;
  /** Une parure à la proue, une lampe au mât. */
  prow: [y: number, z: number];
  lamp: [y: number, z: number];
}
export const HULLS: Record<Hull, Lines> = {
  pirogue: { long: 2.75, half: 0.44, keel: -0.36, rim: 0.3, sheer: 0.3, floor: 0.02, stern: 0, strakes: 0, twin: 0, mast: [0.95, 3.5], arm: 1.55, helm: [0.42, -2.0], stand: [0.1, -1.05], seats: [-0.5, 0.42], small: 0.28, prow: [0.4, 2.78], lamp: [2.3, 0.95] },
  double: { long: 3.5, half: 0.4, keel: -0.42, rim: 0.2, sheer: 0.5, floor: 0.02, stern: 0, strakes: 0, twin: 0.92, mast: [0.75, 5.0], arm: 0, helm: [0.62, -2.35], stand: [0.3, -1.35, 0.32], seats: [-0.72, 0.62], small: 0.2, prow: [0.42, 1.62], lamp: [2.5, 0.75] },
  voilier: { long: 3.3, half: 1.02, keel: -0.5, rim: 0.52, sheer: 0.42, floor: 0.02, stern: 0.62, strakes: 5, twin: 0, mast: [1.05, 5.1], arm: 0, helm: [0.74, -2.75], stand: [0.42, -1.3], seats: [-0.62, 0.6], small: 0.24, prow: [0.82, 3.32], lamp: [2.7, 1.05] },
  goelette: { long: 4.7, half: 1.32, keel: -0.72, rim: 0.66, sheer: 0.62, floor: 0.06, stern: 0.58, strakes: 7, twin: 0, mast: [0.2, 6.2], arm: 0, helm: [0.92, -4.0], stand: [0.55, -2.3, 0.04], seats: [-0.7, -0.12, 0.56], small: 0.17, prow: [1.16, 4.74], lamp: [2.9, 0.2] },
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
export function hull(kind: Hull, own: Paint, hide: BaseId, wood: BaseId): THREE.Group {
  const l = HULLS[kind], planked = l.strakes > 0, g = new THREE.Group(), bones: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [], trim: THREE.BufferGeometry[] = [];
  /** Une coque, ou deux côte à côte. */
  const both = (one: THREE.BufferGeometry): THREE.BufferGeometry => (l.twin ? fuse([-1, 1].map((s) => one.clone().translate(s * l.twin, 0, 0))) : one);
  const ts = Array.from({ length: 13 }, (_, i) => (i / 12) * 2 - 1);
  for (const s of [-1, 1]) bones.push(tube(ts.map((t) => skin(l, t, s).add(v(0, 0.01, 0))), planked ? 0.042 : 0.03, 40));
  // Les côtes se voient dedans ; l'échine court d'un bout à l'autre.
  for (let i = 0; i < 7; i++) {
    const t = -0.78 + i * 0.26;
    bones.push(tube(Array.from({ length: 9 }, (_, j) => skin(l, t, (j / 4 - 1) * 0.98, 0.035)), planked ? 0.026 : 0.018, 16));
  }
  bones.push(tube(ts.map((t) => skin(l, t * 0.999, 0).add(v(0, -0.02, 0))), 0.045, 30));
  // Le plancher, en lattes, et les bancs.
  const wide = (t: number) => {
    let u = 1;
    while (u > 0.05 && skin(l, t, u, 0.04).y > l.floor) u -= 0.03;
    return Math.abs(skin(l, t, u, 0.04).x);
  };
  const lattes = planked ? 9 : 4, w = (wide(0) * 2) / lattes;
  for (let i = 0; i < lattes; i++) {
    const x = (i + 0.5 - lattes / 2) * w;
    let reach = 0.9;
    while (reach > 0.1 && wide(reach) < Math.abs(x) + w / 2) reach -= 0.03;
    let back = -0.9;
    while (back < -0.1 && wide(back) < Math.abs(x) + w / 2) back += 0.03;
    trim.push(plank(w * 0.94, 0.025, (reach - back) * l.long, x, l.floor - 0.012 + (i % 2) * 0.004, ((reach + back) / 2) * l.long));
  }
  for (const t of l.seats) trim.push(plank(beam(l, t) * 1.94, 0.035, 0.24, 0, rimAt(l, t) - 0.13, t * l.long));
  if (l.stern) {
    // Le tableau ferme l'arrière.
    const face = new THREE.Shape(Array.from({ length: 21 }, (_, j) => skin(l, -1, j / 10 - 1)).map((p) => new THREE.Vector2(p.x, p.y)));
    trim.push(new THREE.ExtrudeGeometry(face, { depth: 0.045, bevelEnabled: false }).translate(0, 0, -l.long - 0.02));
  } else for (const s of [-1, 1]) {
    // Les bouts sont cousus, et la poix les ferme.
    for (let i = 0; i < 4; i++) cords.push(new THREE.TorusGeometry(0.05 + i * 0.012, 0.01, 5, 12).translate(0, rimAt(l, 0.97) - 0.02 - i * 0.07, s * (l.long * 0.985 - i * 0.03)));
  }
  g.add(own(both(shell(l, 0)), hide), own(both(shell(l, 0.03)), hide), own(both(fuse(bones)), wood), own(both(fuse(trim)), planked ? 'bois' : wood));
  if (!planked) {
    const seams = [-0.52, 0.02, 0.5].map((t) => tube(Array.from({ length: 11 }, (_, j) => skin(l, t, (j / 5 - 1) * 0.99).multiplyScalar(1.004)), 0.011, 20));
    g.add(own(both(fuse(seams)), 'resine'));
    for (const t of [-0.78, -0.26, 0, 0.26, 0.78]) for (const s of [-1, 1]) {
      const p = skin(l, t, s);
      for (const d of [-0.02, 0.02]) cords.push(new THREE.TorusGeometry(0.036, 0.008, 5, 10).translate(p.x, p.y + 0.01, p.z + d));
    }
  }
  if (cords.length) g.add(own(both(fuse(cords)), 'liane'));
  if (l.twin) g.add(...deck(l, own, wood));
  if (kind === 'goelette') {
    // Une lisse au-dessus du plat-bord, sur ses jambettes, et le beaupré qui tend les focs.
    const rail: THREE.BufferGeometry[] = [], up = v(0, 0.24, 0);
    for (const s of [-1, 1]) {
      const run = ts.map((_, i) => -0.98 + (i / 12) * 1.8);
      rail.push(tube(run.map((t) => skin(l, t, s).add(up)), 0.03, 40), ...run.filter((_, i) => i % 2 === 0).map((t) => pole(skin(l, t, s), skin(l, t, s).add(up), 0.022)));
    }
    rail.push(pole(v(0, rimAt(l, 0.72) - 0.02, l.long * 0.72), v(0, rimAt(l, 1) + 0.42, l.long + 1.25), 0.05));
    g.add(own(fuse(rail), 'bois'));
  }
  return g;
}

/** Le plancher qui tient les deux coques : des traverses liées aux plats-bords, des lattes, et une main courante à l'arrière. */
function deck(l: Lines, own: Paint, wood: BaseId): THREE.Mesh[] {
  const y = l.stand[2]!, beams: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [], boards: THREE.BufferGeometry[] = [], out = l.twin + l.half;
  for (const z of [-1.95, -1.05, -0.15, 0.75, 1.5]) {
    beams.push(tube([v(-out - 0.12, y - 0.06, z), v(0, y - 0.04, z), v(out + 0.12, y - 0.06, z)], 0.04, 10));
    for (const s of [-1, 1]) for (const e of [-1, 1]) for (const d of [-0.02, 0.02]) cords.push(new THREE.TorusGeometry(0.052, 0.01, 5, 10).rotateY(Math.PI / 2).translate(s * (l.twin + e * l.half * 0.94) + d, y - 0.07, z));
  }
  const n = 12, w = (l.twin * 2 + 0.3) / n;
  for (let i = 0; i < n; i++) boards.push(plank(w * 0.9, 0.03, 3.7 + 0.12 * Math.sin(i * 2.7), (i + 0.5 - n / 2) * w, y - 0.005 + (i % 3) * 0.004, -0.22 + 0.05 * Math.sin(i * 4.1)));
  for (const s of [-1, 1]) beams.push(pole(v(s * l.twin, y, -1.98), v(s * l.twin, y + 0.62, -2.02), 0.028));
  beams.push(tube([v(-l.twin - 0.08, y + 0.6, -2.02), v(0, y + 0.63, -2.06), v(l.twin + 0.08, y + 0.6, -2.02)], 0.026, 10));
  return [own(fuse(beams), wood), own(fuse(boards), 'bois'), own(fuse(cords), 'liane')];
}

/** Écrit la profondeur, jamais la couleur : dessiné juste avant la mer, il l'empêche d'entrer dans la coque. */
const DRY = new THREE.MeshBasicNodeMaterial({ colorWrite: false });
export function lid(kind: Hull): THREE.Mesh {
  const l = HULLS[kind], n = 24, pos: number[] = [], idx: number[] = [];
  for (const side of l.twin ? [-l.twin, l.twin] : [0]) for (let i = 0, at = pos.length / 3; i <= n; i++) {
    const t = ((i / n) * 2 - 1) * 0.97, x = Math.max(0, beam(l, t) - 0.045), y = rimAt(l, t) - 0.04;
    pos.push(side - x, y, t * l.long, side + x, y, t * l.long);
    if (i < n) idx.push(...[0, 2, 1, 1, 2, 3].map((k) => at + i * 2 + k));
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

/** Une toile entre une corne et une bôme : deux coins en haut, deux en bas, du mât vers l'arrière. */
function quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, belly: number): THREE.BufferGeometry {
  const n = 12, g = new THREE.PlaneGeometry(1, 1, n, n), p = g.attributes.position, uv = g.attributes.uv, q = v(0, 0, 0), low = v(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) + 0.5, t = 0.5 - p.getY(i);
    q.copy(a).lerp(b, s).lerp(low.copy(c).lerp(d, s), t);
    q.x += belly * Math.sin(Math.PI * Math.min(1, s * 0.92 + 0.04)) * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1)));
    p.setXYZ(i, q.x, q.y, q.z);
    uv.setXY(i, q.z * 0.66, q.y * 0.66);
  }
  g.computeVertexNormals();
  return g;
}

/** Une voile de coque et ses espars. La toile, à part, se gonfle en x. `rank` : la seconde du voilier est un foc ; la goélette en a une par mât, puis le foc. */
export function rig(kind: Hull, rank: number, own: Paint, cloth: BaseId): { group: THREE.Group; cloth: THREE.Mesh } {
  const l = HULLS[kind], [z, high] = l.mast, g = new THREE.Group(), spars: THREE.BufferGeometry[] = [], ropes: THREE.BufferGeometry[] = [];
  let sheet: THREE.BufferGeometry;
  if (kind === 'pirogue') {
    // Pince de crabe : deux espars s'ouvrent depuis la proue, la toile entre eux.
    const tack = v(0, 0.55, z + 1.0), peak = v(0, 4.0, z + 0.35), clew = v(0, 2.7, z - 1.35);
    spars.push(pole(v(0, l.keel + 0.1, z), v(0, high, z), 0.04), pole(tack, peak, 0.026), pole(tack, clew, 0.026));
    // Devant le barreur : un cordage au ras des yeux barrerait la vue.
    ropes.push(...[-1, 1].map((s) => pole(v(0, high - 0.1, z), v(s * beam(l, 0.2), rimAt(l, 0.2), 0.55), 0.006)), pole(clew, v(-0.42, 0.34, -0.1), 0.006));
    sheet = canvas(tack, peak, clew, 0.34);
  } else if (kind === 'double') {
    // La même pince, bien plus haute, dressée sur le plancher ; le barreur voit dessous.
    const y = l.stand[2]!, tack = v(0, y + 0.42, z + 1.35), peak = v(0, high + 0.55, z + 0.5), clew = v(0, 3.15, z - 2.35);
    spars.push(pole(v(0, y - 0.05, z), v(0, high, z), 0.06), pole(tack, peak, 0.036), pole(tack, clew, 0.036), pole(v(0, y, z + 1.3), tack, 0.03));
    ropes.push(...[-1, 1].flatMap((s) => [pole(v(0, high - 0.15, z), v(s * l.twin, l.rim + 0.1, z + 0.5), 0.009), pole(v(0, high - 0.15, z), v(s * (l.twin + l.half), l.rim + 0.08, z - 0.75), 0.009)]), pole(clew, v(-0.8, y + 0.62, -2.0), 0.008));
    sheet = canvas(tack, peak, clew, 0.5);
  } else if (kind === 'goelette' && rank < 2) {
    // Deux mâts, la misaine devant, plus courte : chaque toile pend entre sa corne et sa bôme.
    const m = rank ? z + 2.15 : z, top = rank ? high - 0.7 : high, foot = rank ? 2.35 : 2.2, end = m - (rank ? 2.0 : 3.2), gaff = v(0, top - 0.25, m - (rank ? 1.35 : 2.1)), throat = v(0, top - 1.15, m - 0.09);
    spars.push(pole(v(0, l.keel + 0.15, m), v(0, top, m), 0.075), pole(v(0, foot, m - 0.06), v(0, foot + 0.12, end - 0.12), 0.042), pole(throat, gaff.clone().add(v(0, 0.06, -0.12)), 0.036));
    ropes.push(...[-1, 1].flatMap((s) => [-0.35, 0.3].map((d) => pole(v(0, top - 0.3, m), skin(l, (m + d) / l.long, s), 0.01))), pole(v(0, top - 0.05, m), gaff, 0.008), rank ? pole(v(0, top - 0.05, m), v(0, rimAt(l, 1) + 0.4, l.long + 1.2), 0.01) : pole(v(0, top - 0.05, m), v(0, high - 0.8, z + 2.15), 0.009));
    if (!rank) ropes.push(pole(v(0, foot + 0.1, end), v(0, rimAt(l, -0.97), -l.long * 0.97), 0.009));
    sheet = quad(throat, gaff, v(0, foot + 0.06, m - 0.1), v(0, foot + 0.17, end), rank ? 0.34 : 0.46);
  } else if (kind === 'goelette') sheet = canvas(v(0, high - 1.0, z + 2.3), v(0, rimAt(l, 1) + 0.5, l.long + 1.1), v(0.1, 2.0, z + 2.45), 0.3);
  else if (rank === 0) {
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
export function model(kind: Hull, hide: BaseId, wood: BaseId): [THREE.BufferGeometry, BaseId][] {
  const key = `${kind}|${hide}|${wood}`, size = HULLS[kind].small;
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
