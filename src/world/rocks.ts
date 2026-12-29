import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality';
import { fbm, rng } from '../core/noise';
import { VOLCANO } from './grande';
import { reserved } from './large';
import { isle } from './isle';
import { beachMask, calm, heightAt, shoreZ, slopeAt } from './terrain';

/** Rocher : une boule taillée par des plans (cassures franches), puis érodée. */
export function rockGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const rand = rng(seed);
  const planes = Array.from({ length: 13 }, () => {
    const n = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return { n, d: 0.62 + rand() * 0.3 };
  });
  const src = new THREE.IcosahedronGeometry(1, detail);
  src.deleteAttribute('uv');
  src.deleteAttribute('normal');
  const geo = mergeVertices(src);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1.05;
    for (const { n, d } of planes) {
      const c = v.dot(n);
      if (c > 0.05) r = Math.min(r, d / c);
    }
    r += fbm(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2, 4) * 0.16 + fbm(v.x * 9, v.y * 9 + seed, v.z * 9, 2) * 0.035;
    v.multiplyScalar(r);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier;
/** Bloc scanné, ramené à la taille des rochers calculés, à trois finesses. `first` : la plus fine que l'appareil affiche. */
function scanned(from: THREE.BufferGeometry, tool: Simplifier, first: number): THREE.BufferGeometry[] {
  const base = from.clone(), box = (base.computeBoundingBox(), base.boundingBox!), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const wide = 2.1 / Math.sqrt(size.x * size.z);
  // Aplatis, ils flotteraient au-dessus du sol : tous ont à peu près la même hauteur.
  base.translate(-mid.x, -mid.y, -mid.z).scale(wide, 1.9 / size.y, wide);
  base.computeBoundingSphere();
  const p = base.attributes.position, all = Uint32Array.from(base.index!.array);
  return [first, first * 0.34, 0.07].map((share) => {
    if (share >= 1) return base;
    const [index] = tool.simplify(all, p.array as Float32Array, 3, Math.floor((all.length * share) / 3) * 3, 0.08);
    // Chaque finesse n'emporte que ses points : la plus grossière sert aussi aux collisions.
    const used = new Map<number, number>(), order: number[] = [];
    const out = Array.from(index, (i) => used.get(i) ?? (used.set(i, order.length), order.push(i) - 1));
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const a = base.attributes[name];
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(order.flatMap((i) => [a.getX(i), a.getY(i), a.getZ(i)])), 3));
    }
    g.setIndex(out);
    return g;
  });
}

export interface Boulder { mesh: THREE.Mesh; levels: THREE.BufferGeometry[]; size: number }

export interface Rocks {
  boulders: Boulder[];
  /** Version allégée et fusionnée, pour les collisions. */
  collider: THREE.Mesh;
}

/** Blocs éboulés sur les côtes, selon le visage d'une île lointaine. */
const STREWN = { foret: 74, dent: 110, croissant: 104, table: 84, atoll: 12, marais: 14 };

/** `scans` : blocs scannés ; sans eux, des formes calculées. */
export async function createRocks(q: Quality, material: THREE.Material, scans: THREE.BufferGeometry[] = []): Promise<Rocks> {
  const rand = rng(77 + (isle.far?.shift ?? 0)), kept = isle.far ? reserved() : [];
  const SHAPES = 4, tool = scans.length ? (await import('meshoptimizer/simplifier')).MeshoptSimplifier : null;
  await tool?.ready;
  const spots: THREE.Matrix4[][] = Array.from({ length: SHAPES }, () => []);
  const place = (x: number, z: number, size: number, sink: number) => {
    const squash = 0.6 + rand() * 0.45;
    if (kept.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius + size)) return;
    spots[Math.floor(rand() * SHAPES)].push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, heightAt(x, z) + size * squash * (1 - sink), z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 0.5, rand() * 6.3, rand() * 0.5)),
        new THREE.Vector3(size * (0.8 + rand() * 0.5), size * squash, size * (0.8 + rand() * 0.5)),
      ),
    );
  };

  // Éboulis sur les côtes rocheuses et au pied des falaises.
  const wide = isle.id === 'grande', many = wide ? 150 : isle.far ? STREWN[isle.far.face] : 62, reach = isle.id === 'epave' ? 62 : isle.reach + 14;
  for (let tries = 0, n = 0; tries < 4000 && n < many; tries++) {
    const a = rand() * Math.PI * 2, r = 12 + rand() * reach;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, h = heightAt(x, z, true);
    if (h < -3.2 || h > 9 || beachMask(x, z) > 0.6 || calm(x, z) > 0.05) continue;
    if (h > 2.5 && slopeAt(x, z, true) < 0.35) continue;
    place(x, z, 0.7 + rand() ** 2 * 3.2, 0.55);
    n++;
  }
  if (wide) {
    // Bombes de lave semées sur les flancs du volcan et autour de la coulée.
    for (let i = 0; i < 26; i++) {
      const a = rand() * 6.283, r = 18 + rand() * 40, x = VOLCANO.x + Math.sin(a) * r, z = VOLCANO.z + Math.cos(a) * r;
      if (heightAt(x, z) > 2) place(x, z, 0.5 + rand() ** 2 * 1.7, 0.5);
    }
  } else {
    // Bornes de la plage : deux amas qui cadrent la vue sur le large, et des blocs isolés dans l'eau.
    for (const [x, dz, s] of [[-24, -1, 2.7], [-27, -5, 3.4], [-21, 4, 1.4], [-29, 3, 2.2], [23, 0, 2.3], [27, -4, 3.6], [20, 5, 1.1], [30, 3, 2.9], [-9, 13, 1.3], [12, 17, 1.9], [15, 14, 0.9]]) {
      place(x, shoreZ(x) + dz, s, 0.5);
    }
    // Blocs éboulés dans le haut de la plage.
    for (const [x, dz, s] of [[-7, -19, 1.2], [-10, -21, 2.1], [9, -20, 1.7], [4, -25, 1.0], [16, -17, 0.8]]) place(x, shoreZ(x) + dz, s, 0.45);
  }

  // Affleurements : la roche perce les pentes trop raides pour qu'on y marche, couchée dans le sens du terrain.
  const up = new THREE.Vector3(0, 1, 0), lean = new THREE.Vector3(), out: [number, number, number][] = [];
  for (let tries = 0; tries < 9000 && out.length < (wide ? 130 : isle.far ? 90 : 46); tries++) {
    const a = rand() * Math.PI * 2, r = 8 + rand() * (isle.id === 'epave' ? 54 : isle.reach + 6), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (heightAt(x, z, true) < 2 || slopeAt(x, z, true) < 0.72 || out.some(([u, v, s]) => Math.hypot(u - x, v - z) < s * 1.1)) continue;
    const size = 0.9 + rand() ** 1.6 * 2.3;
    // Pentue tout autour aussi : un affleurement ne déborde jamais sur un sol où l'on marche.
    if (!steepAround(x, z, size * 1.2) || kept.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius + size)) continue;
    out.push([x, z, size]);
    lean.set(heightAt(x - 1, z) - heightAt(x + 1, z), 2, heightAt(x, z - 1) - heightAt(x, z + 1)).normalize();
    spots[Math.floor(rand() * SHAPES)].push(new THREE.Matrix4().compose(
      new THREE.Vector3(x, heightAt(x, z), z).addScaledVector(lean, size * -0.14),
      new THREE.Quaternion().setFromUnitVectors(up, lean).multiply(new THREE.Quaternion().setFromAxisAngle(up, rand() * 6.3)),
      new THREE.Vector3(size * (1 + rand() * 0.5), size * (0.55 + rand() * 0.25), size * (1 + rand() * 0.5)),
    ));
  }

  const solid: THREE.BufferGeometry[] = [], boulders: Boulder[] = [];
  spots.forEach((list, shape) => {
    const seed = shape * 11 + 3;
    const levels = tool ? scanned(scans[shape % scans.length], tool, q.boulderShare) : [q.boulderDetail, Math.round(q.boulderDetail / 2), 3].map((d) => rockGeometry(seed, d));
    const light = levels[2];
    for (const m of list) {
      const mesh = new THREE.Mesh(levels[0], material);
      mesh.applyMatrix4(m);
      mesh.updateMatrixWorld(true);
      mesh.castShadow = mesh.receiveShadow = true;
      boulders.push({ mesh, levels, size: Math.max(mesh.scale.x, mesh.scale.z) });
      solid.push(light.clone().applyMatrix4(m));
    }
  });
  const collider = new THREE.Mesh(mergeGeometries(solid), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return { boulders, collider };
}

/** Pente assez forte sur tout un cercle pour que personne n'y passe à pied. */
function steepAround(x: number, z: number, r: number): boolean {
  for (let k = 0; k < 8; k++) if (slopeAt(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r, true) < 0.55) return false;
  return true;
}

/** Hauteur où poser quelqu'un qui se réveillerait dans la roche (une partie d'avant ce rocher) ; sinon, la sienne. */
export function clearOfRock(collider: THREE.Mesh, x: number, y: number, z: number): number {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y + 1, z), new THREE.Vector3(0, 1, 0));
  const over = ray.intersectObject(collider, false)[0];
  // Vue de l'intérieur, la première paroi au-dessus de la tête tourne le dos.
  return over?.face && over.face.normal.y > 0 ? over.point.y + 0.1 : y;
}
