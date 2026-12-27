import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import { isle } from './isle';
import { heightAt, shoreZ } from './terrain';

/** L'épave n'est échouée que devant la première île. */
export const WRECKED = isle.id === 'epave';

/** Ruban courbe suivant une liste de points, avec UV le long des fibres. */
function strip(a: THREE.Vector3[], b: THREE.Vector3[]): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  a.forEach((p, i) => {
    pos.push(p.x, p.y, p.z, b[i].x, b[i].y, b[i].z);
    uv.push(0, i * 0.6, 0.5, i * 0.6);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function spar(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  const d = to.clone().sub(from);
  return new THREE.CylinderGeometry(r1, r0, d.length(), 9, 1)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate(...from.clone().addScaledVector(d, 0.5).toArray());
}

const LENGTH = 30;

/** Échouée au large, couchée sur bâbord, la proue vers la côte. */
export const WRECK = { x: -16, z: shoreZ(0) + 66, yaw: 2.25 };

const sheerAt = (u: number) => 5.6 + 1.5 * u * u + (u < -0.55 ? 1.5 : 0);

/** Section de la coque : u de -1 (poupe) à 1 (proue), v de 0 (quille) à 1 (plat-bord), côté ±1. */
function hull(u: number, v: number, side: number): THREE.Vector3 {
  const fullness = u > 0 ? (1 - u ** 2.6) ** 0.75 : 1 - 0.35 * u ** 4;
  const half = 4.1 * fullness * Math.sin((0.12 + 0.88 * v) * 1.5) ** 0.62;
  const sheer = sheerAt(u);
  return new THREE.Vector3(side * half * (v === 0 ? 0.04 : 1), v * sheer + 0.8 * Math.max(0, u - 0.75) * (1 - v) * 4, u * LENGTH * 0.5 + (u > 0 ? v * 1.6 * u ** 6 : 0));
}

/** Place de la coque dans le monde : couchée sur bâbord (x local négatif). */
const PLACE = new THREE.Matrix4().compose(
  new THREE.Vector3(WRECK.x, heightAt(WRECK.x, WRECK.z) + 3.3, WRECK.z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0.07, WRECK.yaw, 0.3, 'YXZ')),
  new THREE.Vector3(1, 1, 1),
);

/** Pont, dans le repère de la coque : hauteur, et étendue de la poupe à la proue. */
const DECK = 4.68;
const STERN = -13.6, BOW = 11.6;

/** Demi-largeur du pont à la longueur `z`. */
const deckHalf = (z: number) => hull(z / 15, DECK / sheerAt(z / 15), 1).x - 0.12;

const onDeck = (x: number, z: number, up = 0) => new THREE.Vector3(x, DECK + up, z).applyMatrix4(PLACE);

/** Hauteur du pont à la verticale de (x, z), ou null hors du bord. */
export function deckAt(x: number, z: number): number | null {
  if (!WRECKED) return null;
  const m = PLACE.elements;
  const dx = x - m[12] - m[4] * DECK, dz = z - m[14] - m[6] * DECK;
  const det = m[0] * m[10] - m[8] * m[2];
  const lx = (dx * m[10] - dz * m[8]) / det, lz = (dz * m[0] - dx * m[2]) / det;
  if (lz < STERN || lz > BOW || Math.abs(lx) > deckHalf(lz)) return null;
  return m[1] * lx + m[5] * DECK + m[9] * lz + m[13];
}

const LADDER_Z = 1.6;
/** Pied du filet, au ras de l'eau, et point du pont où il mène. */
export const LADDER = {
  foot: new THREE.Vector3(-3.9, 2.6, LADDER_Z).applyMatrix4(PLACE),
  top: onDeck(-(deckHalf(LADDER_Z) - 0.75), LADDER_Z),
};

/** Ce qui se fouille à bord. */
export type SpotId = 'habitacle' | 'coffre' | 'ecoutille' | 'barrique' | 'mat';
export const SPOTS: { id: SpotId; name: string; verb?: string; at: THREE.Vector3 }[] = [
  { id: 'habitacle', name: 'l’habitacle', at: onDeck(-0.5, -9.3, 0.9) },
  { id: 'coffre', name: 'le coffre', at: onDeck(-1.7, -6.9, 0.4) },
  { id: 'ecoutille', name: 'l’écoutille', at: onDeck(0, 0.4, 0.2) },
  { id: 'barrique', name: 'la barrique', at: onDeck(-1.1, 7.2, 0.5) },
  { id: 'mat', name: 'la carte clouée au mât', verb: 'Lire', at: onDeck(-0.1, 4.2, 1.35) },
];

/** Volumes simples pour marcher à bord : pont, pavois, mâts, mobilier. Jamais dessinés. */
function wreckCollider(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const N = 16, zs = Array.from({ length: N + 1 }, (_, i) => STERN + ((BOW - STERN) * i) / N);
  const rail = (side: number, up: number) => zs.map((z) => new THREE.Vector3(side * deckHalf(z), DECK + up, z));
  parts.push(strip(rail(-1, 0), rail(1, 0)), strip(rail(-1, -0.2), rail(-1, 1.5)), strip(rail(1, 1.5), rail(1, -0.2)));
  for (const z of [STERN, BOW]) parts.push(new THREE.BoxGeometry(deckHalf(z) * 2, 1.7, 0.1).translate(0, DECK + 0.75, z));
  for (const [x, z, r] of [[0.12, -5.25, 0.36], [-0.12, 4.65, 0.36], [0, -11.8, 0.28], [-1.1, 7.2, 0.42]]) parts.push(new THREE.CylinderGeometry(r, r, 2.4, 8).translate(x, DECK + 1.1, z));
  parts.push(new THREE.BoxGeometry(0.95, 0.6, 0.6).translate(-1.7, DECK + 0.3, -6.9), new THREE.BoxGeometry(0.5, 1.1, 0.45).translate(-0.5, DECK + 0.55, -9.3));
  const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.applyMatrix4(PLACE);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** Épave d'un trois-mâts échoué : bordés arrachés, membrures à nu, mâts brisés. */
export function createWreck(material: THREE.Material): { group: THREE.Group; collider: THREE.Mesh } {
  const rand = rng(1871);
  const parts: THREE.BufferGeometry[] = [];
  const us = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

  // Bordés : planche par planche, avec une grande brèche à tribord avant.
  const ROWS = 15;
  for (const side of [-1, 1]) {
    for (let r = 0; r < ROWS; r++) {
      let u = -1;
      while (u < 0.99) {
        const end = Math.min(0.995, u + 0.22 + rand() * 0.28);
        const mid = (u + end) / 2, v = r / ROWS;
        const breach = side > 0 && Math.abs(mid - 0.25) < 0.42 - v * 0.12 && v > 0.22;
        const torn = v > 0.7 && rand() < 0.42;
        if (!(breach && rand() < 0.86) && !torn && rand() > 0.07) {
          const span = us(u, end - 0.004, 5);
          parts.push(strip(span.map((x) => hull(x, v + 0.004, side)), span.map((x) => hull(x, v + 1 / ROWS - 0.006, side))));
        }
        u = end;
      }
    }
  }
  // Membrures.
  for (let i = 0; i < 25; i++) {
    const u = -0.94 + (i / 24) * 1.84, top = rand() < 0.35 ? 0.6 + rand() * 0.3 : 1.02 + rand() * 0.05;
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(us(0, top, 7).map((v) => hull(u, Math.min(v, 1.05), side).multiply(new THREE.Vector3(0.96, 1, 1))));
      parts.push(new THREE.TubeGeometry(curve, 10, 0.15, 5));
    }
  }
  parts.push(spar(new THREE.Vector3(0, 0, -15), new THREE.Vector3(0, 0.6, 14.5), 0.32, 0.32));
  // Pont : des planches jointives, usées, une de loin en loin arrachée.
  const board = (g: THREE.BufferGeometry) => {
    const uv = g.attributes.uv, shift = rand() * 5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + shift, uv.getY(i) * 1.5 + shift);
    parts.push(g);
  };
  for (let x = -3.96; x < 4; x += 0.24) {
    for (let z = STERN; z < BOW; ) {
      const len = Math.min(BOW - z, 1.6 + rand() * 2.4), mid = z + len / 2;
      const inside = Math.abs(x) < Math.min(deckHalf(z), deckHalf(z + len)) + 0.12, hatch = Math.abs(x) < 0.9 && Math.abs(mid - 0.4) < 0.9;
      if (inside && !hatch && rand() > 0.045) board(new THREE.BoxGeometry(0.225, 0.07, len - 0.02).rotateZ((rand() - 0.5) * 0.05).translate(x, DECK - 0.045 + rand() * 0.012, mid));
      z += len;
    }
  }
  // Écoutille : surbau et caillebotis.
  for (const s of [-1, 1]) board(new THREE.BoxGeometry(0.12, 0.26, 1.9).translate(s * 0.92, DECK + 0.08, 0.4)), board(new THREE.BoxGeometry(1.96, 0.26, 0.12).translate(0, DECK + 0.08, 0.4 + s * 0.92));
  for (let i = 0; i < 7; i++) board(new THREE.BoxGeometry(0.09, 0.06, 1.8).translate(-0.72 + i * 0.24, DECK + 0.1, 0.4)), board(new THREE.BoxGeometry(1.8, 0.05, 0.09).translate(0, DECK + 0.13, -0.32 + i * 0.24));
  // Coffre du charpentier, calé contre la pente.
  board(new THREE.BoxGeometry(0.9, 0.42, 0.52).translate(-1.7, DECK + 0.21, -6.9));
  board(new THREE.CylinderGeometry(0.27, 0.27, 0.92, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-0.12).translate(-1.7, DECK + 0.43, -6.9));
  for (const x of [-2.02, -1.38]) board(new THREE.BoxGeometry(0.06, 0.45, 0.56).translate(x, DECK + 0.22, -6.9));
  // Habitacle et barre à roue.
  board(new THREE.CylinderGeometry(0.17, 0.24, 0.95, 8).translate(-0.5, DECK + 0.47, -9.3));
  board(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(-0.5, DECK + 0.95, -9.3));
  board(new THREE.TorusGeometry(0.5, 0.035, 6, 24).translate(0.35, DECK + 0.95, -10.4));
  for (let i = 0; i < 4; i++) board(new THREE.CylinderGeometry(0.02, 0.02, 1.36, 6).rotateZ((i * Math.PI) / 4).translate(0.35, DECK + 0.95, -10.4));
  board(new THREE.BoxGeometry(0.16, 0.95, 0.3).translate(0.35, DECK + 0.45, -10.58));
  // Barrique.
  board(new THREE.LatheGeometry([[0, 0], [0.27, 0], [0.33, 0.25], [0.35, 0.45], [0.33, 0.65], [0.27, 0.9], [0.24, 0.9], [0.24, 0.82], [0, 0.82]].map(([r, y]) => new THREE.Vector2(r, y)), 14).translate(-1.1, DECK, 7.2));
  // Planchette clouée au mât de misaine, tournée vers le milieu du pont.
  board(new THREE.BoxGeometry(0.46, 0.36, 0.03).translate(-0.06, DECK + 1.4, 4.17));
  // Ce qu'elle porte : une île, un trait qui s'en éloigne, une croix.
  const ink = (x0: number, y0: number, x1: number, y1: number) => parts.push(spar(new THREE.Vector3(-0.06 + x0, DECK + 1.4 + y0, 4.128), new THREE.Vector3(-0.06 + x1, DECK + 1.4 + y1, 4.128), 0.0035, 0.0035));
  const isle = Array.from({ length: 10 }, (_, i): [number, number] => [-0.08 + (0.035 + 0.008 * Math.sin(i * 2.4)) * Math.cos(i * 0.628), -0.04 + 0.032 * Math.sin(i * 0.628)]);
  isle.forEach((p, i) => ink(...p, ...isle[(i + 1) % 10]));
  for (let i = 0; i < 5; i++) ink(-0.03 + i * 0.027, -0.03 + i * 0.018, -0.014 + i * 0.027, -0.019 + i * 0.018);
  ink(0.108, 0.058, 0.138, 0.088), ink(0.108, 0.088, 0.138, 0.058);
  // Filet pendu du côté où elle penche.
  const net = (z: number) => [1.04, 0.9, 0.75, 0.6, 0.45, 0.3].map((v) => hull(z / 15, v, -1).add(new THREE.Vector3(-0.14, 0, 0)));
  const ropes = [-0.75, -0.25, 0.25, 0.75].map((d) => net(LADDER_Z + d));
  for (const r of ropes) parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r), 14, 0.028, 5));
  for (let i = 0; i < 12; i++) {
    const at = (r: THREE.Vector3[]) => new THREE.CatmullRomCurve3(r).getPoint((i + 0.5) / 12);
    parts.push(spar(at(ropes[0]), at(ropes[3]), 0.024, 0.024));
  }
  // Mâts : un debout, un brisé, un couché en travers ; vergues et beaupré.
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  parts.push(spar(v(0, 1, -5), v(0.4, 19, -6), 0.34, 0.17), spar(v(-4.6, 13.2, -5.4), v(4.4, 14.6, -5.9), 0.13, 0.13), spar(v(-3, 17, -5.8), v(2.2, 15.9, -5.9), 0.1, 0.08));
  parts.push(spar(v(0, 1, 4.5), v(-0.3, 9.4, 4.9), 0.34, 0.27), spar(v(-0.6, 9.6, 5), v(-9.5, 1.5, 8.5), 0.25, 0.14));
  parts.push(spar(v(0, 1, -11.5), v(0.1, 11.5, -12.4), 0.26, 0.12), spar(v(0, 6.6, 14), v(0, 9.8, 21), 0.24, 0.1));
  // Haubans.
  for (const [x0, y0, z0, x1, y1, z1] of [[0.4, 18.5, -6, -3.9, 6, -7], [0.4, 18.5, -6, 3.9, 6, -7.5], [0.4, 18.5, -6, -3.9, 6, -4], [0.1, 11, -12.3, -3.4, 7.5, -13], [0.4, 18.8, -6, -0.3, 9.4, 4.9]]) {
    parts.push(spar(v(x0, y0, z0), v(x1, y1, z1), 0.03, 0.03));
  }
  const ship = new THREE.Group();
  const wood = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), material);
  wood.castShadow = wood.receiveShadow = true;
  ship.add(wood);

  // Lambeaux de voile.
  const cloth: number[] = [];
  for (let i = 0; i < 14; i++) {
    const x = -4 + i * 0.6, len = 1.2 + rand() ** 2 * 5.2, w = 0.62, y = 13.4 + x * 0.15;
    cloth.push(x, y, -5.4, x + w, y + 0.09, -5.4, x + w * 0.6, y - len, -5.1 + rand() * 0.9);
  }
  // La carte, un coin relevé.
  const y = DECK + 1.4;
  cloth.push(-0.24, y - 0.13, 4.145, 0.12, y - 0.13, 4.145, 0.12, y + 0.13, 4.14, -0.24, y - 0.13, 4.145, 0.12, y + 0.13, 4.14, -0.24, y + 0.12, 4.1);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute(cloth, 3));
  sail.computeVertexNormals();
  ship.add(new THREE.Mesh(sail, new THREE.MeshStandardNodeMaterial({ color: 0x8b8474, side: THREE.DoubleSide, roughness: 1 })));

  ship.applyMatrix4(PLACE);
  return { group: ship, collider: wreckCollider() };
}

/** Débris rejetés sur la plage. */
export function createDebris(material: THREE.Material): THREE.Mesh {
  const rand = rng(404);
  const parts: THREE.BufferGeometry[] = [];
  const drop = (g: THREE.BufferGeometry, x: number, back: number, yaw: number, pitch: number, up: number) => {
    const z = shoreZ(x) - back;
    // Chaque pièce lit une autre bande de fibres.
    const uv = g.attributes.uv, shift = rand();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6 + shift, uv.getY(i) * 1.7 + shift * 3);
    parts.push(g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).setPosition(x, heightAt(x, z) + up, z)));
  };
  for (let i = 0; i < 9; i++) drop(new THREE.BoxGeometry(0.22, 0.05, 1.2 + rand() * 1.8), -11 + i * 2.7 + rand() * 2, 2 + rand() * 6, rand() * 6, (rand() - 0.5) * 0.2, 0.03);
  drop(new THREE.CylinderGeometry(0.31, 0.31, 0.95, 16, 1).rotateZ(Math.PI / 2), 5.5, 4.4, 0.7, 0.05, 0.2);
  drop(new THREE.TorusGeometry(0.33, 0.02, 5, 20).rotateY(Math.PI / 2).translate(0.28, 0, 0), 5.5, 4.4, 0.7, 0.05, 0.2);
  drop(new THREE.TorusGeometry(0.33, 0.02, 5, 20).rotateY(Math.PI / 2).translate(-0.28, 0, 0), 5.5, 4.4, 0.7, 0.05, 0.2);
  // Caisse : des planches disjointes sur chaque face, une manquante.
  const crate = (g: THREE.BufferGeometry) => drop(g, -5.2, 3.6, 0.5, 0.25, 0.16);
  for (let i = 0; i < 4; i++) {
    const y = -0.24 + i * 0.16;
    for (const side of [-1, 1]) {
      crate(new THREE.BoxGeometry(0.86, 0.145, 0.03).translate(0, y, side * 0.31));
      if (!(i === 3 && side === 1)) crate(new THREE.BoxGeometry(0.03, 0.145, 0.6).translate(side * 0.41, y, 0));
    }
    if (i !== 1) crate(new THREE.BoxGeometry(0.86, 0.03, 0.145).translate(0, 0.33, y));
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
