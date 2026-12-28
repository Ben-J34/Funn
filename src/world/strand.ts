import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import type { Quality } from '../core/quality';
import { scanMaterial, type Models } from './models';
import { heightAt, shoreZ } from './terrain';

/** Troncs échoués : abscisse, distance au rivage, orientation, taille. À l'écart du point de réveil. */
const LOGS: [number, number, number, number][] = [[-8.5, 5.2, 0.35, 1], [9.5, 6.5, 2.6, 1.25], [17, 3.6, 1.3, 0.9]];

const up = new THREE.Vector3(0, 1, 0);

/** Couché sur la pente du sable : le modèle suit la normale du sol. */
function laid(x: number, z: number, yaw: number, size: number, sink: number): THREE.Matrix4 {
  const e = 0.6, normal = new THREE.Vector3(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(up, normal).multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - sink, z), turn, new THREE.Vector3(size, size, size));
}

/** Ce que la mer a laissé pour de bon : bois mort et coquillages. */
export function createStrand(q: Quality, models: Models): { group: THREE.Group; collider: THREE.Mesh[] } {
  const group = new THREE.Group(), collider: THREE.Mesh[] = [];
  if (models.tronc) {
    // Bois blanchi par le sel.
    const mesh = new THREE.Mesh(
      mergeGeometries(LOGS.map(([x, back, yaw, size]) => models.tronc!.geo.clone().applyMatrix4(laid(x, shoreZ(x) - back, yaw, size, 0.05)))),
      scanMaterial(models.tronc, [2.3, 2.2, 2.05], 0.45, 0.95, 1.2, 0, q.drawn),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    collider.push(mesh);
  }
  if (models.coquillage) {
    const rand = rng(77), many = q.smallShadows ? 18 : 9;
    const shells = new THREE.InstancedMesh(models.coquillage.geo, scanMaterial(models.coquillage, [0.9, 0.88, 0.84], 0.6, 0.45, 1, 0, q.drawn), many);
    for (let i = 0; i < many; i++) {
      const x = -17 + (36 * (i + rand())) / many;
      shells.setMatrixAt(i, laid(x, shoreZ(x) - 1.6 - rand() * 3.4, rand() * 6.3, 0.8 + rand() * 0.7, 0.014));
    }
    shells.receiveShadow = true;
    shells.computeBoundingSphere();
    group.add(shells);
  }
  return { group, collider };
}
