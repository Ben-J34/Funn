import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { Contact } from './contact';
import { heightAt, shoreZ } from './terrain';

it('couche une tache sous ce qui est proche, sur la pente, et oublie le reste', () => {
  const c = new Contact(true), at = new THREE.Matrix4(), Z = shoreZ(0) - 8, eye = new THREE.Vector3(0, 0, Z);
  c.update(eye, [{ x: 4, z: Z + 2, w: 0.5, d: 0.3, yaw: 0.7 }, { x: 80, z: Z, w: 1, d: 1, yaw: 0 }]);
  expect(c.mesh.count).toBe(1);
  c.mesh.getMatrixAt(0, at);
  for (const [x, z] of [[1, 0], [0, 1], [-1, 0]]) {
    const p = new THREE.Vector3(x, 0, z).applyMatrix4(at);
    expect(Math.hypot(p.x - 4, p.z - Z - 2)).toBeCloseTo(x ? 0.5 : 0.3, 4);
    expect(Math.abs(p.y - 0.015 - heightAt(p.x, p.z))).toBeLessThan(0.06);
  }
  c.update(eye, []);
  c.mesh.getMatrixAt(0, at);
  expect(at.determinant()).toBe(0);
});
