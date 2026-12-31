import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId, Matter } from '../craft/matter';
import type { ShelterState } from '../craft/shelter';
import type { PlanId, Role } from '../craft/plans';
import { draw } from '../survival/eras';
import type { Boat } from '../survival/neighbours';
import { coursesOf, kindAt, PORT, type Landmark, type WorkKind, type Yard } from '../survival/works';
import type { Camp } from './camp';
import type { Foot } from './contact';
import { nightLit } from './finds';
import { lattice } from './items';
import { fromQuay, Mooring, QUAY, quayGlass, quayHard, quayLamp, quayLevel, quayStage } from './quay';
import { board, moved, rod, type Solid } from './solids';
import { pole, type Kit } from './steading';
import { heightAt } from './terrain';

/**
 * Les grands ouvrages, à l'image : piquets et cordes d'abord, puis assise après assise, avec ce qui attend en tas à côté.
 * Tout est calculé, dans les matières déjà là. Règles dans `survival/works.ts`.
 */
type G = THREE.BufferGeometry;
type V = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Une assise : ses géométries par matière, et ce qui s'y dessine autrement. */
type Heap = Map<BaseId, G[]>;

/** Demi-largeur et demi-longueur de l'emprise. */
export const SPAN: Record<WorkKind, [number, number]> = { halle: [2.35, 3.9], vigie: [1.3, 1.3], moulin: [1.5, 1.5], port: [2.9, 6.2], mat: [0.45, 0.45] };
/** Le milieu de l'emprise. Un port part du bord de l'eau : le sien est devant. */
export const hubOf = (kind: WorkKind, at: { x: number; z: number; yaw: number }): [number, number] => (kind === 'port' ? fromQuay(at, 0, 4.4) : [at.x, at.z]);
const HALL = { w: 2.05, d: 3.6, wall: 2.15, ridge: 3.75 };
const TOWER = { foot: 1.15, top: 0.72, mid: 3.1, high: 6.1 };
const MILL = { foot: 1.4, top: 0.98, high: 3.7, hub: 4.15, sail: 2.05 };
/** Hauteur du foyer de la tour, au-dessus du sol. */
export const BLAZE = TOWER.high + 0.62;

const bare = (g: G): G => {
  const c = new THREE.BufferGeometry(), t = g.index ? g.toNonIndexed() : g;
  for (const k of ['position', 'normal', 'uv']) c.setAttribute(k, t.attributes[k]);
  return c;
};

class Draft {
  readonly heap: Heap = new Map();
  constructor(private readonly stone: G, /** Hauteur du sol à cet endroit, rapportée au centre. */ readonly soil: (x: number, z: number) => number, /** Tablier d'un port, rapporté de même. */ readonly up = 0) {}
  add(look: BaseId, ...g: G[]): void {
    this.heap.set(look, [...(this.heap.get(look) ?? []), ...g.map(bare)]);
  }
  pole(a: V, b: V, r: number): void {
    this.add('bois', pole(a, b, r));
  }
  rock(x: number, y: number, z: number, size: number, turn = x * 7 + z * 3): void {
    this.add('pierre', this.stone.clone().scale(size, size * 0.95, size).rotateY(turn).translate(x, y, z));
  }
  /** Trois tours de corde autour d'un poteau. */
  knot(x: number, y: number, z: number, r: number): void {
    for (const i of [-1, 0, 1]) this.add('liane', new THREE.TorusGeometry(r, 0.014, 5, 12).rotateX(Math.PI / 2).translate(x, y + i * 0.024, z));
  }
}

function halle(d: Draft, stage: number): void {
  const { w, d: long, wall, ridge } = HALL, bays = [-1, -1 / 3, 1 / 3, 1];
  if (stage === 0) for (const x of [-1, 1]) for (const t of bays) d.pole(v(x * w, d.soil(x * w, t * long) - 0.5, t * long), v(x * w, wall + 0.05, t * long), 0.095);
  if (stage === 1) {
    for (const x of [-1, 1]) {
      d.pole(v(x * w, wall, -long - 0.3), v(x * w, wall, long + 0.3), 0.075);
      for (const t of bays) {
        d.knot(x * w, wall - 0.08, t * long, 0.1);
        // Les bras de force, du poteau à la sablière.
        if (Math.abs(t) < 0.9) for (const s of [-1, 1]) d.pole(v(x * w, wall - 0.62, t * long), v(x * w, wall, t * long + s * 0.55), 0.035);
      }
    }
    for (const t of bays) {
      d.pole(v(-w - 0.15, wall + 0.02, t * long), v(w + 0.15, wall + 0.02, t * long), 0.07);
      d.pole(v(0, wall, t * long), v(0, ridge, t * long), 0.055);
      for (const x of [-1, 1]) {
        d.pole(v(x * (w + 0.5), wall - 0.32, t * long), v(-x * 0.1, ridge + 0.1, t * long), 0.055);
        d.pole(v(x * w * 0.5, wall, t * long), v(0, wall + 0.75, t * long), 0.035);
      }
    }
    d.pole(v(0, ridge, -long - 0.45), v(0, ridge, long + 0.45), 0.07);
    for (const x of [-1, 1]) for (const k of [0.33, 0.7]) {
      const at = v(x * (w + 0.5) * k, ridge + 0.05 - (ridge - wall + 0.37) * k, 0);
      d.pole(at.clone().setZ(-long - 0.35), at.clone().setZ(long + 0.35), 0.032);
    }
  }
  if (stage === 3) {
    // Une longue table sur des pierres, et deux bancs : on y mange tous ensemble.
    const plank = (x: number, y: number, wide: number) => {
      for (const s of [-1, 1]) d.add('bois', new THREE.BoxGeometry(wide * 0.48, 0.06, 4.2, 1, 1, 8).translate(x + s * wide * 0.25, y, 0));
    };
    plank(0, 0.74, 0.8);
    for (const z of [-1.5, 0, 1.5]) for (const y of [0, 0.22, 0.44]) d.rock(0, d.soil(0, z) + y + 0.06, z, 2.6 - y);
    for (const x of [-0.85, 0.85]) {
      plank(x, 0.42, 0.34);
      for (const z of [-1.6, 1.6]) for (const y of [0, 0.2]) d.rock(x, d.soil(x, z) + y + 0.02, z, 1.9);
    }
  }
}

function vigie(d: Draft, stage: number): void {
  const { foot, top, mid, high } = TOWER, at = (y: number) => foot + (top - foot) * (y / high), leg = (x: number, z: number, y: number) => v(x * at(y), y, z * at(y)), corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const frame = (from: number, to: number) => corners.forEach(([x, z], i) => {
    const [a, b] = corners[(i + 1) % 4];
    d.pole(leg(x, z, from ? from - 0.35 : d.soil(x * foot, z * foot) - 0.5), leg(x, z, to), 0.09);
    d.pole(leg(x, z, from + 0.35), leg(a, b, to - 0.15), 0.042);
    d.pole(leg(a, b, from + 0.35), leg(x, z, to - 0.15), 0.042);
    d.pole(leg(x, z, to - 0.1), leg(a, b, to - 0.1), 0.055);
    d.knot(x * at(to - 0.1), to - 0.1, z * at(to - 0.1), 0.1);
  });
  if (stage === 0) for (const [x, z] of corners) for (let i = 0; i < 9; i++) {
    const a = (i / (i < 6 ? 6 : 3)) * 6.283, r = i < 6 ? 0.27 : 0.12;
    const px = x * foot + Math.sin(a) * r, pz = z * foot + Math.cos(a) * r;
    d.rock(px, d.soil(px, pz) + (i < 6 ? 0.02 : 0.17), pz, 1.9 - (i % 3) * 0.2);
  }
  if (stage === 1) frame(0, mid);
  if (stage === 2) {
    frame(mid, high);
    const w = top + 0.32;
    d.add('bois', lattice(w * 2, w * 2, 12, 12, 0.022).rotateX(-Math.PI / 2).translate(0, high, w));
    for (const s of [-1, 1]) d.pole(v(-w, high - 0.03, s * top), v(w, high - 0.03, s * top), 0.05);
    for (const [x, z] of corners) d.pole(v(x * (w - 0.06), high, z * (w - 0.06)), v(x * (w - 0.04), high + 0.8, z * (w - 0.04)), 0.035);
    corners.forEach(([x, z], i) => {
      const [a, b] = corners[(i + 1) % 4];
      // Un côté reste ouvert, là où arrive l'échelle.
      if (i !== 2) for (const y of [0.4, 0.74]) d.pole(v(x * (w - 0.05), high + y, z * (w - 0.05)), v(a * (w - 0.05), high + y, b * (w - 0.05)), 0.026);
    });
    const rung = (y: number) => v(0, y, at(y) + 0.3 - 0.12 * (y / high));
    for (const x of [-0.2, 0.2]) d.pole(rung(-0.3).setX(x), rung(high + 0.5).setX(x), 0.032);
    for (let y = 0.3; y < high; y += 0.36) d.pole(rung(y).setX(-0.24), rung(y).setX(0.24), 0.02);
  }
  if (stage === 3) {
    for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) {
      const a = ((i + k * 0.5) / 9) * 6.283;
      d.rock(Math.sin(a) * 0.36, high + 0.06 + k * 0.17, Math.cos(a) * 0.36, 1.35);
    }
    for (let i = 0; i < 6; i++) d.pole(v(Math.sin(i) * 0.26, high + 0.14, Math.cos(i) * 0.26), v(-Math.sin(i) * 0.12, high + 0.5, -Math.cos(i) * 0.12), 0.035);
    d.add('resine', new THREE.SphereGeometry(0.2, 12, 7).scale(1, 0.45, 1).translate(0, high + 0.2, 0));
  }
}

/** Quatre ailes, à part : elles tournent. */
function sails(): Heap {
  const d = new Draft(new THREE.BoxGeometry(), () => 0), { sail } = MILL;
  d.add('bois', new THREE.CylinderGeometry(0.13, 0.16, 0.3, 10).rotateX(Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const turn = new THREE.Matrix4().makeRotationZ((i * Math.PI) / 2), part = new Draft(new THREE.BoxGeometry(), () => 0);
    part.pole(v(0, 0, 0.06), v(0, sail, 0.06), 0.045);
    part.pole(v(0.62, 0.5, 0.0), v(0.56, sail - 0.05, 0.0), 0.02);
    for (let k = 0; k < 5; k++) {
      const y = 0.5 + (k / 4) * (sail - 0.6);
      part.pole(v(-0.06, y, 0.06), v(0.66, y, 0), 0.017);
    }
    // La toile, un peu gonflée entre les barreaux.
    const cloth = new THREE.PlaneGeometry(0.6, sail - 0.58, 6, 12), p = cloth.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, 0.045 * Math.sin((p.getX(k) / 0.6 + 0.5) * Math.PI) - 0.05 * (p.getX(k) / 0.6 + 0.5));
    cloth.computeVertexNormals();
    part.add('toile', cloth.translate(0.31, 0.5 + (sail - 0.58) / 2, 0.07));
    for (const [look, g] of part.heap) d.add(look, ...g.map((o) => o.applyMatrix4(turn)));
  }
  return d.heap;
}

function moulin(d: Draft, stage: number): void {
  const { foot, top, high, hub } = MILL, at = (y: number) => foot + (top - foot) * (y / high);
  if (stage === 0) {
    for (let row = 0; row < 5; row++) for (let i = 0; i < 17; i++) {
      const a = ((i + row * 0.5) / 17) * 6.283, y = row * 0.21, r = at(y);
      // L'entrée, dans l'axe des ailes, est de l'autre côté.
      if (Math.cos(a) < -0.94) continue;
      d.rock(Math.sin(a) * r, y + Math.min(0.1, d.soil(Math.sin(a) * r, Math.cos(a) * r)), Math.cos(a) * r, 2.15 - (i % 3) * 0.16);
    }
    const wall = new THREE.CylinderGeometry(at(high), at(0) - 0.04, high + 0.35, 28, 12, true), p = wall.attributes.position;
    // Lissé à la main : jamais tout à fait rond.
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.018 * Math.sin(p.getY(i) * 5 + p.getX(i) * 4) + 0.012 * Math.sin(p.getZ(i) * 9);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    wall.computeVertexNormals();
    d.add('argile', wall.translate(0, high / 2 - 0.175, 0));
  }
  if (stage === 1) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283;
      d.pole(v(Math.sin(a) * (top + 0.3), high - 0.2, Math.cos(a) * (top + 0.3)), v(Math.sin(a) * 0.05, high + 1.3, Math.cos(a) * 0.05), 0.035);
    }
    d.pole(v(0, hub, -0.4), v(0, hub, top + 0.5), 0.085);
    // La porte et son linteau, à l'arrière.
    for (const x of [-0.42, 0.42]) d.pole(v(x, d.soil(x, -foot) - 0.3, -foot - 0.02), v(x, 1.72, -at(1.7) - 0.05), 0.05);
    d.pole(v(-0.55, 1.72, -at(1.7) - 0.05), v(0.55, 1.72, -at(1.7) - 0.05), 0.055);
    d.add('bois', lattice(0.8, 1.68, 6, 9, 0.018).rotateX(0.17).translate(0, 0, -foot - 0.03));
  }
  if (stage === 2) for (const [low, r, up, tip] of [[high - 0.22, top + 0.4, high + 0.62, 0.52], [high + 0.3, 0.86, high + 1.42, 0.03]]) {
    const cap = new THREE.CylinderGeometry(tip, r, up - low, 40, 7, true), p = cap.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), t = (p.getY(i) + (up - low) / 2) / (up - low), rag = t < 0.01 ? 0.06 * Math.sin(a * 17) + 0.04 * Math.sin(a * 29) : 0, k = 1 + 0.022 * Math.sin(a * 23 + t * 9);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) + rag, p.getZ(i) * k);
    }
    cap.computeVertexNormals();
    d.add('fougere', cap.translate(0, (low + up) / 2, 0));
  }
}

/** Un mât : des figures empilées, taillées par ceux qui étaient là. Jamais deux fois les mêmes. */
const TONES: BaseId[] = ['argile', 'nacre', 'resine', 'bois'];
function mat(d: Draft, stage: number, seed: number, n: number): void {
  const roll = (k: number) => draw(seed, 47500 + n, k), many = 3 + Math.floor(roll(0) * 3), r = 0.17 + roll(1) * 0.04;
  let y = 0.55;
  const spots: number[] = [];
  const figure = (i: number): number => {
    const kind = Math.floor(roll(10 + i * 3) * 5), tone = TONES[Math.floor(roll(11 + i * 3) * TONES.length)], fat = r * (1.25 + roll(12 + i * 3) * 0.3);
    const put = (g: G, look: BaseId = 'bois') => d.add(look, g.translate(0, y, 0)), side = (g: (s: number) => G, look: BaseId = tone) => [-1, 1].forEach((s) => put(g(s), look));
    if (kind === 0) {
      // Un visage : front lourd, nez droit, yeux ronds.
      put(new THREE.CylinderGeometry(fat, fat * 0.94, 0.8, 12).translate(0, 0.4, 0));
      put(new THREE.BoxGeometry(fat * 1.7, 0.09, 0.12).translate(0, 0.62, fat * 0.78));
      put(new THREE.BoxGeometry(0.08, 0.27, 0.13).rotateX(-0.12).translate(0, 0.45, fat * 0.95));
      side((s) => new THREE.SphereGeometry(0.052, 10, 7).translate(s * fat * 0.46, 0.5, fat * 0.82));
      put(new THREE.TorusGeometry(0.085, 0.022, 6, 14).scale(1.3, 0.6, 1).translate(0, 0.2, fat * 0.92), tone);
      return 0.84;
    }
    if (kind === 1) {
      // Des ailes ouvertes.
      put(new THREE.CylinderGeometry(fat * 0.9, fat, 0.5, 12).translate(0, 0.25, 0));
      side((s) => {
        const wing = new THREE.BoxGeometry(0.72, 0.34, 0.05, 6, 1, 1), p = wing.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const t = p.getX(k) / 0.72 + 0.5;
          p.setXYZ(k, p.getX(k), p.getY(k) * (1 - t * 0.55) + t * t * 0.24, p.getZ(k));
        }
        wing.computeVertexNormals();
        return wing.rotateY(s < 0 ? Math.PI : 0).translate(s * (fat + 0.3), 0.26, 0);
      });
      return 0.54;
    }
    if (kind === 2) {
      // Un soleil.
      put(new THREE.CylinderGeometry(r, r, 0.62, 12).translate(0, 0.31, 0));
      put(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 22).rotateX(Math.PI / 2).translate(0, 0.31, r + 0.02), tone);
      for (let k = 0; k < 8; k++) put(new THREE.ConeGeometry(0.04, 0.13, 5).translate(0, 0.28, 0).rotateZ((k / 8) * 6.283).translate(0, 0.31, r + 0.02), tone);
      return 0.66;
    }
    if (kind === 3) {
      // Des anneaux, un par personne qui compte.
      put(new THREE.CylinderGeometry(r, r, 0.5, 12).translate(0, 0.25, 0));
      for (let k = 0; k < 4; k++) put(new THREE.TorusGeometry(r + 0.012, 0.036, 7, 20).rotateX(Math.PI / 2).translate(0, 0.07 + k * 0.12, 0), k % 2 ? 'bois' : tone);
      return 0.52;
    }
    // Un poisson qui remonte.
    put(new THREE.CylinderGeometry(r, r, 0.86, 12).translate(0, 0.43, 0));
    put(new THREE.SphereGeometry(0.15, 14, 9).scale(0.8, 1.9, 0.5).translate(0, 0.5, r + 0.03), tone);
    side((s) => new THREE.ConeGeometry(0.075, 0.2, 5).scale(1, 1, 0.4).rotateZ(s * 0.6).translate(s * 0.065, 0.16, r + 0.04));
    return 0.88;
  };
  const drawn: number[] = [];
  if (stage === 0) {
    d.add('bois', new THREE.CylinderGeometry(r * 1.02, r * 1.12, 1.1, 12).translate(0, 0.0, 0));
    for (let i = 0; i < many; i++) {
      spots.push(y);
      drawn.push((y += figure(i)));
    }
    d.add('bois', new THREE.ConeGeometry(r * 1.1, 0.34, 12).translate(0, y + 0.17, 0));
    for (let i = 0; i < 9; i++) d.rock(Math.sin(i * 0.698) * 0.36, d.soil(Math.sin(i * 0.698) * 0.36, Math.cos(i * 0.698) * 0.36) + 0.02, Math.cos(i * 0.698) * 0.36, 1.9);
  } else {
    // Des rubans noués, un par maison.
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + roll(2) * 6, strip = new THREE.PlaneGeometry(0.075, 0.62 + 0.2 * roll(40 + i), 1, 7), p = strip.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, 0.03 * Math.sin(p.getY(k) * 11 + i));
      strip.computeVertexNormals();
      d.add(i % 2 ? 'peau' : 'toile', strip.translate(0, 0.25, r * 1.32).rotateY(a));
    }
    d.knot(0, 0.55, 0, r * 1.18);
  }
}

const BUILD: Record<WorkKind, (d: Draft, stage: number, seed: number, n: number) => void> = { halle, vigie, moulin, port: (d, stage) => quayStage(d, stage, d.up), mat };
/** Ce qui attend en tas, par rôle : sa matière d'emprunt, et sa façon de s'empiler. */
const PILES: Partial<Record<Role, (d: Draft, x: number, z: number, many: number) => void>> = {
  manche: (d, x, z, many) => {
    for (let i = 0; i < many; i++) {
      const row = i < 5 ? 0 : 1, a = x + ((i % 5) - 2 + row * 0.5) * 0.13, y = d.soil(x, z) + 0.06 + row * 0.11;
      d.pole(v(a, y, z - 0.95 + (i % 3) * 0.06), v(a + 0.03, y, z + 0.95), 0.055);
    }
  },
  dur: (d, x, z, many) => {
    for (let i = 0; i < many; i++) d.rock(x + Math.sin(i * 2.4) * 0.3 * Math.sqrt(i / 4), d.soil(x, z) + (i > 6 ? 0.2 : 0.03), z + Math.cos(i * 2.4) * 0.3 * Math.sqrt(i / 4), 2);
  },
  lien: (d, x, z, many) => {
    for (let i = 0; i < many; i++) d.add('liane', new THREE.TorusGeometry(0.2 - (i % 2) * 0.03, 0.028, 6, 18).rotateX(Math.PI / 2).translate(x, d.soil(x, z) + 0.03 + i * 0.05, z));
  },
  nappe: (d, x, z, many) => {
    for (let i = 0; i < many; i++) d.add('fougere', new THREE.CylinderGeometry(0.1, 0.1, 1, 10, 4).rotateZ(Math.PI / 2).translate(x, d.soil(x, z) + 0.1 + Math.floor(i / 4) * 0.18, z + ((i % 4) - 1.5) * 0.21));
  },
  terre: (d, x, z, many) => d.add('argile', new THREE.SphereGeometry(0.3 + many * 0.045, 16, 8).scale(1, 0.55, 1).translate(x, d.soil(x, z), z)),
  poix: (d, x, z, many) => {
    for (let i = 0; i < many; i++) d.add('resine', new THREE.SphereGeometry(0.12, 10, 7).scale(1, 0.7, 1).translate(x + i * 0.2 - 0.2, d.soil(x, z) + 0.06, z));
  },
};

/** Ce qui arrête un corps, une fois debout ; repère de l'ouvrage. */
function hardOf(kind: WorkKind, stages: number, up: number): Solid[] {
  if (kind === 'port') return quayHard(stages, up);
  const out: Solid[] = [];
  if (kind === 'halle') {
    if (stages > 0) for (const x of [-1, 1]) for (const t of [-1, -1 / 3, 1 / 3, 1]) out.push(rod([x * HALL.w, -0.5, t * HALL.d], [x * HALL.w, HALL.wall, t * HALL.d], 0.1));
    if (stages > 3) out.push(board([0, 0, 0], [0, 0.77, 0], [1, 0, 0], 0.8, 4.2), ...[-0.85, 0.85].map((x) => board([x, 0, 0], [x, 0.45, 0], [1, 0, 0], 0.34, 4.2)));
  } else if (kind === 'vigie') {
    if (stages > 0) for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(rod([x * TOWER.foot, -0.3, z * TOWER.foot], [x * (TOWER.foot - 0.14), 2.2, z * (TOWER.foot - 0.14)], 0.24));
    if (stages > 2) out.push(rod([0, 0, TOWER.foot + 0.3], [0, 2.2, TOWER.foot + 0.12], 0.24));
  } else if (stages > 0) out.push(kind === 'moulin' ? rod([0, -0.4, 0], [0, 3, 0], MILL.foot + 0.12) : rod([0, -0.4, 0], [0, 2.4, 0], 0.34));
  return out;
}

/** Sous la halle : la pluie s'arrête, le vent passe. */
const AIRY: ShelterState = { roof: 1, walls: 0, closed: 0, bed: false, door: false, whole: false, exposure: 0.55 };
const THATCH = { content: { fougere: 1 }, plan: 'toitepais' as PlanId } as unknown as Matter;

export class Landmarks {
  readonly group = new THREE.Group();
  private shown = '';
  private readonly wheels: THREE.Object3D[] = [];
  /** Un groupe par ouvrage, confié à `Packs`. */
  private readonly drawn: THREE.Group[] = [];
  private readonly blazes: { flame: THREE.Object3D; at: V }[] = [];
  /** La coque du passeur, au port. */
  private hull: Mooring | null = null;
  private readonly lamps: V[] = [];
  private spin = 0;
  private sites: { kind: WorkKind; at: Landmark; stages: number }[] = [];
  /** Une flamme, prêtée par les effets. */
  flame: ((size: number) => THREE.Object3D) | null = null;

  constructor(private readonly camp: Camp) {}

  /** Redessine ce qui a changé. `boat` : la coque du passeur, quand il n'est pas en mer. */
  show(works: readonly Landmark[], yard: Yard | null, seed: number, boat: Boat | null = null): void {
    const key = `${seed}|${works.some((w) => w.n === PORT) ? boat : ''}|${works.map((w) => w.n)}|${yard ? [yard.n, yard.x, yard.z, yard.stage, yard.got, yard.down] : ''}`;
    if (key === this.shown) return;
    this.shown = key;
    this.group.traverse((o) => o.userData.own && (o as THREE.Mesh).geometry.dispose());
    for (const g of this.drawn.splice(0)) this.camp.packs.drop(g);
    this.group.clear();
    this.wheels.length = this.blazes.length = this.lamps.length = 0;
    this.hull = null;
    this.sites = [...works.map((at) => ({ kind: kindAt(seed, at.n), at, stages: 9 })), ...(yard ? [{ kind: kindAt(seed, yard.n), at: yard, stages: yard.stage }] : [])];
    const port = boat && works.find((w) => w.n === PORT);
    if (port) this.group.add((this.hull = new Mooring(this.camp.kit, port, boat)).group);
    for (const s of this.sites) this.drawn.push(this.draw(s.kind, s.at, Math.min(s.stages, coursesOf(seed, s.at.n).length), seed, s.at === yard ? yard : null));
    if (this.drawn.length) this.group.add(...this.drawn);
    this.camp.landmarks.splice(0, Infinity, ...this.sites.map(({ kind, at, stages }) => {
      const base = heightAt(at.x, at.z), wide = Math.hypot(...SPAN[kind]), [x, z] = hubOf(kind, at), up = quayLevel(at) - base;
      return { x, z, reach: wide + 0.5, solids: [...hardOf(kind, stages, up), ...(kind === 'port' && this.hull ? [this.hull.hard(up)] : [])].map((o) => moved(o, at.x, base, at.z, at.yaw)), ...(kind === 'halle' && stages > 2 && { roof: AIRY, yaw: at.yaw, half: [HALL.w + 0.45, HALL.d + 0.4] as [number, number] }) };
    }));
    this.camp.moor(this.sites.filter((s) => s.kind === 'port' && s.stages > 1).map(({ at: { x, z, yaw } }) => ({ x, z, yaw, boat: !!this.hull })));
    this.camp.bare('ouvrages', this.sites.flatMap(({ kind, at }) => {
      const [w, d] = SPAN[kind];
      if (kind === 'port') return [-1.8, 0, 1.8].flatMap((a) => [-1, 1.2].map((b) => fromQuay(at, a, b))).map(([x, z]) => ({ x, z, radius: 1.5 }));
      return kind === 'halle' ? [-0.75, -0.25, 0.25, 0.75].map((t) => ({ x: at.x + Math.sin(at.yaw) * d * t, z: at.z + Math.cos(at.yaw) * d * t, radius: w })) : [{ x: at.x, z: at.z, radius: w + 0.35 }];
    }));
  }

  private draw(kind: WorkKind, at: Landmark, stages: number, seed: number, yard: Yard | null): THREE.Group {
    const g = new THREE.Group(), moving: THREE.Object3D[] = [], kit: Kit = this.camp.kit, base = heightAt(at.x, at.z), c = Math.cos(at.yaw), n = Math.sin(at.yaw);
    const d = new Draft(kit.items.looks.pierre.geo, (x, z) => heightAt(at.x + x * c + z * n, at.z - x * n + z * c) - base, quayLevel(at) - base);
    for (let s = 0; s < stages; s++) BUILD[kind](d, s, seed, at.n);
    if (yard) this.pegs(d, kind, seed, yard);
    for (const [look, list] of d.heap) g.add(kit.own(mergeGeometries(list), look));
    if (kind === 'halle' && stages > 2) for (const x of [-1, 1]) kit.cover(g, THATCH, v(0, HALL.ridge + 0.14, 0), v(x * (HALL.w + 0.6), HALL.wall - 0.34, 0), HALL.d * 2 + 1);
    if (kind === 'moulin' && stages > 3) {
      const wheel = new THREE.Group();
      for (const [look, list] of sails()) wheel.add(kit.own(mergeGeometries(list), look));
      wheel.position.set(0, MILL.hub, MILL.top + 0.52);
      this.wheels.push(wheel);
      moving.push(wheel);
      g.add(wheel);
    }
    if (kind === 'port' && stages > 3) {
      g.add(quayGlass(kit, d.up));
      this.lamps.push(quayLamp(at));
    }
    if (kind === 'vigie' && stages > 3 && this.flame) {
      const flame = this.flame(1.15);
      flame.position.set(0, BLAZE - 0.35, 0);
      this.blazes.push({ flame, at: v(at.x, base + BLAZE, at.z) });
      g.add(flame);
      moving.push(flame);
    }
    g.position.set(at.x, base, at.z);
    g.rotation.y = at.yaw;
    g.traverse((o) => o.userData.own && (o.castShadow = o.receiveShadow = true));
    this.camp.packs.add(g, moving);
    return g;
  }

  /** Piquets, corde tendue de l'un à l'autre, et les tas qui montent. */
  private pegs(d: Draft, kind: WorkKind, seed: number, y: Yard): void {
    const heaps = (at: (i: number) => [number, number]) => {
      const { needs } = coursesOf(seed, y.n)[y.stage] ?? { needs: [] };
      needs.forEach(([r], i) => y.got[i] && PILES[r]?.(d, ...at(i - (needs.length - 1) / 2), y.got[i]));
    };
    if (kind === 'port') {
      // De l'eau jusqu'au bout : les piquets dépassent, la corde court de l'un à l'autre, et les tas attendent au sec.
      const { half, deep, pier, long } = QUAY, ring: [number, number][] = [[-half, 0], [-half, deep], [-pier, deep], [-pier, long * 0.55], [-pier, long], [pier, long], [pier, long * 0.55], [pier, deep], [half, deep], [half, 0]], top = d.up + 0.45;
      ring.forEach(([x, z], i) => {
        const [a, b] = ring[(i + 1) % ring.length];
        d.pole(v(x, d.soil(x, z) - 0.3, z), v(x + 0.02, top + 0.12, z), 0.034);
        d.add('liane', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(x, top, z), v((x + a) / 2, top - 0.1, (z + b) / 2), v(a, top, b)]), 10, 0.011, 5));
      });
      return heaps((i) => [i * 2.1, -QUAY.ramp - 1.1]);
    }
    const [w, l] = SPAN[kind].map((k) => k + 0.45), round = kind !== 'halle' && kind !== 'vigie', many = round ? (kind === 'mat' ? 4 : 9) : 4;
    const pegs = round ? Array.from({ length: many }, (_, i): [number, number] => [Math.sin((i / many) * 6.283) * w, Math.cos((i / many) * 6.283) * l]) : [[-w, -l], [w, -l], [w, l], [-w, l]];
    pegs.forEach(([x, z], i) => {
      const [a, b] = pegs[(i + 1) % many], low = d.soil(x, z), next = d.soil(a, b);
      d.pole(v(x, low - 0.2, z), v(x + 0.02, low + 0.52, z), 0.032);
      const sag = new THREE.CatmullRomCurve3([v(x, low + 0.4, z), v((x + a) / 2, (low + next) / 2 + 0.3, (z + b) / 2), v(a, next + 0.4, b)]);
      d.add('liane', new THREE.TubeGeometry(sag, 10, 0.011, 5));
    });
    heaps((i) => [w + 0.85, i * 2.1]);
  }

  /** `breeze` : force du vent. */
  update(dt: number, breeze: number): void {
    this.hull?.update(dt);
    this.spin -= dt * (0.15 + breeze * 0.55);
    for (const w of this.wheels) w.rotation.z = this.spin;
    for (const b of this.blazes) b.flame.visible = nightLit.value > 0.15;
  }

  /** Feux de tour allumés. */
  get fires(): V[] {
    return this.blazes.map((b) => b.at);
  }
  /** La lampe du port. */
  get beacons(): readonly V[] {
    return this.lamps;
  }

  /** Le chantier, ou l'ouvrage, à portée de main, si on le regarde. */
  facing(eye: V, forward: V, yard: Landmark | null, seed: number): boolean {
    if (!yard) return false;
    const kind = kindAt(seed, yard.n), [w, l] = SPAN[kind], [x, z] = hubOf(kind, yard), dx = x - eye.x, dz = z - eye.z, far = Math.hypot(dx, dz);
    // Au milieu du tracé, on est au chantier où que l'on regarde.
    if (far < Math.min(w, l) + 0.4) return true;
    return far < Math.hypot(w, l) + 2.2 && (dx * forward.x + dz * forward.z) / (far * (Math.hypot(forward.x, forward.z) || 1)) > 0.55;
  }

  /** Où que l'on se tienne pour y travailler. */
  static reach(seed: number, y: Landmark): number {
    return SPAN[kindAt(seed, y.n)][0] + 1;
  }

  *feet(): Generator<Foot> {
    for (const { kind, at, stages } of this.sites) if (stages > 0 && kind !== 'port') {
      const [w, d] = SPAN[kind];
      yield { x: at.x, z: at.z, w: kind === 'mat' ? 0.5 : w + 0.2, d: kind === 'mat' ? 0.5 : d + 0.2, yaw: at.yaw };
    }
  }
}
