import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality';
import { fbm, rng } from '../core/noise';
import { beachMask, heightAt, shoreZ, slopeAt } from './terrain';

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

export interface Rocks {
  group: THREE.Group;
  /** Version allégée et fusionnée, pour les collisions. */
  collider: THREE.Mesh;
}

export function createRocks(q: Quality, material: THREE.Material): Rocks {
  const rand = rng(77);
  const SHAPES = 4;
  const spots: THREE.Matrix4[][] = Array.from({ length: SHAPES }, () => []);
  const place = (x: number, z: number, size: number, sink: number) => {
    const squash = 0.6 + rand() * 0.45;
    spots[Math.floor(rand() * SHAPES)].push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, heightAt(x, z) + size * squash * (1 - sink), z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 0.5, rand() * 6.3, rand() * 0.5)),
        new THREE.Vector3(size * (0.8 + rand() * 0.5), size * squash, size * (0.8 + rand() * 0.5)),
      ),
    );
  };

  // Éboulis sur les côtes rocheuses et au pied des falaises.
  for (let tries = 0, n = 0; tries < 4000 && n < 62; tries++) {
    const a = rand() * Math.PI * 2, r = 12 + rand() * 62;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, h = heightAt(x, z);
    if (h < -3.2 || h > 9 || beachMask(x, z) > 0.6) continue;
    if (h > 2.5 && slopeAt(x, z) < 0.35) continue;
    place(x, z, 0.7 + rand() ** 2 * 3.2, 0.55);
    n++;
  }
  // Bornes de la plage : deux amas qui cadrent la vue sur le large, et des blocs isolés dans l'eau.
  for (const [x, dz, s] of [[-24, -1, 2.7], [-27, -5, 3.4], [-21, 4, 1.4], [-29, 3, 2.2], [23, 0, 2.3], [27, -4, 3.6], [20, 5, 1.1], [30, 3, 2.9], [-9, 13, 1.3], [12, 17, 1.9], [15, 14, 0.9]]) {
    place(x, shoreZ(x) + dz, s, 0.5);
  }
  // Blocs éboulés dans le haut de la plage.
  for (const [x, dz, s] of [[-7, -19, 1.2], [-10, -21, 2.1], [9, -20, 1.7], [4, -25, 1.0], [16, -17, 0.8]]) place(x, shoreZ(x) + dz, s, 0.45);

  const group = new THREE.Group();
  const solid: THREE.BufferGeometry[] = [];
  spots.forEach((list, shape) => {
    const mesh = new THREE.InstancedMesh(rockGeometry(shape * 11 + 3, q.boulderDetail), material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    const light = rockGeometry(shape * 11 + 3, 3);
    for (const m of list) solid.push(light.clone().applyMatrix4(m));
  });
  const collider = new THREE.Mesh(mergeGeometries(solid), new THREE.MeshBasicMaterial());

  // Galets : du sable fin au cordon de galets en haut de plage.
  const pebble = new THREE.InstancedMesh(rockGeometry(5, 1), material, q.pebbles);
  const m = new THREE.Matrix4(), rot = new THREE.Quaternion(), e = new THREE.Euler();
  let n = 0;
  for (let tries = 0; n < q.pebbles && tries < q.pebbles * 30; tries++) {
    const x = (rand() - 0.5) * 84, z = shoreZ(x) + 4 - rand() ** 0.7 * 24, h = heightAt(x, z);
    const patch = fbm(x * 0.16, z * 0.16, 21, 3);
    if (h < -0.6 || patch < rand() * 0.5 - 0.05) continue;
    const s = 0.018 + rand() ** 5 * 0.13;
    rot.setFromEuler(e.set(rand() * 6, rand() * 6, rand() * 6));
    pebble.setMatrixAt(n++, m.compose(new THREE.Vector3(x, h + s * 0.2, z), rot, new THREE.Vector3(s * 1.3, s * 0.75, s)));
  }
  pebble.count = n;
  pebble.receiveShadow = true;
  pebble.castShadow = q.smallShadows;
  pebble.computeBoundingSphere();
  group.add(pebble);
  return { group, collider };
}
