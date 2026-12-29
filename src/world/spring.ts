import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Items } from './items';
import { board, moved, rod, type Solid } from './solids';
import { SPRING_R, heightAt } from './terrain';

/** La source de la première île : un filet qui sort du talus, une vasque de pierres, et le trop-plein qui se perd dans l'herbe. */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Ruban d'eau le long d'un tracé, de largeur `wide` ; ses coordonnées suivent le courant. */
export function runnel(path: THREE.Vector3[], wide: (t: number) => number, lift = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path), n = 26, g = new THREE.PlaneGeometry(1, 1, 3, n), p = g.attributes.position, uv = g.attributes.uv, long = curve.getLength();
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / 4), t = row / n, u = p.getX(i), at = curve.getPoint(t), to = curve.getTangent(t), side = v(to.z, 0, -to.x);
    if (side.lengthSq() < 1e-3) side.set(1, 0, 0);
    side.normalize();
    const w = wide(t);
    p.setXYZ(i, at.x + side.x * u * w, at.y + lift + 0.012 * (1 - 4 * u * u), at.z + side.z * u * w);
    uv.setXY(i, u * w * 2.2, -t * long * 0.8);
  }
  g.computeVertexNormals();
  return g;
}

/** `yaw` : vers l'aval. */
export function createSpring(items: Items, x: number, z: number, yaw: number): { group: THREE.Group; solids: Solid[]; fall: THREE.Vector3 } {
  const group = new THREE.Group(), base = heightAt(x, z), c = Math.cos(yaw), n = Math.sin(yaw), stone = items.looks.pierre, grit = items.looks.silex;
  const soil = (a: number, b: number) => heightAt(x + a * c + b * n, z - a * n + b * c) - base;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    group.add(o);
  };
  const level = 0.16, rocks: THREE.BufferGeometry[] = [];
  const put = (a: number, y: number, b: number, sx: number, sy: number, sz: number, turn: number) => rocks.push(stone.geo.clone().scale(sx, sy, sz).rotateY(turn).translate(a, y, b));
  // La vasque : des pierres serrées, plus basses devant, où l'eau déborde.
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2, r = SPRING_R + 0.12 * Math.sin(i * 2.7), front = Math.cos(a);
    if (front > 0.955) continue;
    const k = 1.75 + 0.55 * Math.sin(i * 1.9);
    put(Math.sin(a) * r * 1.12, Math.max(soil(Math.sin(a) * r, front * r) - 0.05, level - 0.2) - (front > 0.8 ? 0.05 : 0), front * r, k, k * (front > 0.7 ? 0.8 : 1.1), k * 0.95, i * 2.3);
  }
  // Le talus : trois gros blocs, et d'autres pour les caler.
  for (const [a, y, b, sx, sy, sz, turn] of [[-0.5, 0.02, -0.92, 5, 6.4, 3.8, 0.4], [0.52, 0, -0.95, 5.4, 5.6, 3.9, 2.2], [0, 0.3, -1.3, 6.2, 5.6, 4.4, 1.1], [-1.02, 0, -0.62, 3.6, 3.6, 3, 1.9], [1.05, 0, -0.55, 3.2, 3.8, 3, 0.2], [0.02, 0.24, -0.86, 2.3, 2, 2, 0.8]]) put(a, y, b, sx, sy, sz, turn);
  mesh(mergeGeometries(rocks), stone.mat);
  mesh(mergeGeometries(Array.from({ length: 16 }, (_, i) => {
    const a = i * 2.4, r = 0.95 + 0.5 * ((i * 0.37) % 1);
    return grit.geo.clone().scale(0.7, 0.7, 0.7).rotateY(i).translate(Math.sin(a) * r, soil(Math.sin(a) * r, Math.cos(a) * r), Math.cos(a) * r);
  })), grit.mat);
  // L'eau : le filet qui tombe, la vasque, le trop-plein.
  const pool = new THREE.CircleGeometry(SPRING_R * 1.02, 36).rotateX(-Math.PI / 2).translate(0, level, 0), uv = pool.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.6);
  const lip = v(0, level + 0.42, -0.74), fall = runnel([v(0.03, level + 0.5, -1.02), lip, v(0.01, level + 0.2, -0.56), v(0, level - 0.02, -0.5)], (t) => 0.1 + 0.05 * t);
  const run = [0.62, 0.9, 1.3, 1.8, 2.4, 3].map((b, i) => { const a = 0.05 * i * Math.sin(i * 1.7); return v(a, i ? soil(a, b) + 0.03 : level - 0.005, b); });
  mesh(mergeGeometries([pool, fall, runnel(run, (t) => 0.34 * (1 - t * 0.75))].map((g) => g.toNonIndexed())), items.works.onde);
  group.position.set(x, base, z);
  group.rotation.y = yaw;
  const solids = [board([0, -0.4, -1.12], [0, 0.72, -1.12], [1, 0, 0], 1.7, 0.75), rod([-0.5, 0, 0], [0.5, 0, 0], 0.3)].map((s) => moved(s, x, base, z, yaw));
  return { group, solids, fall: v(x - 0.5 * n, base + level, z - 0.5 * c) };
}
