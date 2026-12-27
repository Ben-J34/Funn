import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import { heightAt, shoreZ } from './terrain';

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

/** Section de la coque : u de -1 (poupe) à 1 (proue), v de 0 (quille) à 1 (plat-bord), côté ±1. */
function hull(u: number, v: number, side: number): THREE.Vector3 {
  const fullness = u > 0 ? (1 - u ** 2.6) ** 0.75 : 1 - 0.35 * u ** 4;
  const half = 4.1 * fullness * Math.sin((0.12 + 0.88 * v) * 1.5) ** 0.62;
  const sheer = 5.6 + 1.5 * u * u + (u < -0.55 ? 1.5 : 0);
  return new THREE.Vector3(side * half * (v === 0 ? 0.04 : 1), v * sheer + 0.8 * Math.max(0, u - 0.75) * (1 - v) * 4, u * LENGTH * 0.5 + (u > 0 ? v * 1.6 * u ** 6 : 0));
}

/** Épave d'un trois-mâts échoué : bordés arrachés, membrures à nu, mâts brisés. */
export function createWreck(material: THREE.Material): THREE.Group {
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
  // Pont défoncé.
  for (let i = 0; i < 34; i++) {
    const u = -0.92 + rand() * 1.7, x = (rand() - 0.5) * 5.6;
    if (Math.abs(u - 0.25) < 0.3 && rand() < 0.75) continue;
    parts.push(new THREE.BoxGeometry(0.28, 0.07, 2 + rand() * 3).rotateX((rand() - 0.5) * 0.12).translate(x, 4.6, u * 15));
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
  wood.castShadow = true;
  ship.add(wood);

  // Lambeaux de voile.
  const cloth: number[] = [];
  for (let i = 0; i < 14; i++) {
    const x = -4 + i * 0.6, len = 1.2 + rand() ** 2 * 5.2, w = 0.62, y = 13.4 + x * 0.15;
    cloth.push(x, y, -5.4, x + w, y + 0.09, -5.4, x + w * 0.6, y - len, -5.1 + rand() * 0.9);
  }
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute(cloth, 3));
  sail.computeVertexNormals();
  ship.add(new THREE.Mesh(sail, new THREE.MeshStandardNodeMaterial({ color: 0x8b8474, side: THREE.DoubleSide, roughness: 1 })));

  const { x, z, yaw } = WRECK;
  ship.position.set(x, heightAt(x, z) + 3.3, z);
  ship.rotation.set(0.07, yaw, 0.3, 'YXZ');
  return ship;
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
