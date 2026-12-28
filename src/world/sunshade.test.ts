import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { SHADE, followSun, frameSun } from './sunshade';

/** Place d'un point du monde dans la carte d'ombre, en cases. */
function cell(sun: THREE.DirectionalLight, p: THREE.Vector3): THREE.Vector2 {
  sun.updateMatrixWorld(true);
  sun.target.updateMatrixWorld(true);
  sun.shadow.updateMatrices(sun);
  const q = p.clone().applyMatrix4(sun.shadow.matrix);
  return new THREE.Vector2(q.x, q.y).multiplyScalar(sun.shadow.mapSize.x);
}

describe('ombre du soleil', () => {
  const dirs = [[0.3, 0.8, 0.5], [-0.9, 0.12, 0.2], [0.05, 0.99, -0.1]].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());

  it.each([4096, 2048])('glisse par cases entières de sa carte (%i) : rien ne scintille quand on bouge', (size) => {
    const sun = new THREE.DirectionalLight(), p = new THREE.Vector3(3.21, 4.7, -2.13), eye = new THREE.Vector3(1, 6, 1), look = new THREE.Vector3(0, 0, -1);
    frameSun(sun, size);
    for (const dir of dirs) {
      followSun(sun, dir, eye, look);
      const from = cell(sun, p);
      for (let i = 1; i < 40; i++) {
        followSun(sun, dir, eye.clone().add(new THREE.Vector3(i * 0.013, i * 0.004, -i * 0.021)), new THREE.Vector3(Math.sin(i * 0.03), 0.2, -Math.cos(i * 0.03)));
        const move = cell(sun, p).sub(from);
        expect(Math.abs(move.x - Math.round(move.x))).toBeLessThan(0.03);
        expect(Math.abs(move.y - Math.round(move.y))).toBeLessThan(0.03);
      }
    }
  });

  it('garde le joueur et ses abords dans le cadre, à toute heure et à toute hauteur', () => {
    const sun = new THREE.DirectionalLight();
    frameSun(sun, 2048);
    for (const dir of dirs) for (const y of [1, 14, 40]) {
      const eye = new THREE.Vector3(12, y, -30), look = new THREE.Vector3(0.6, -0.3, 0.8);
      followSun(sun, dir, eye, look);
      for (let a = 0; a < 6.28; a += 0.5) {
        const c = cell(sun, eye.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(SHADE.half - SHADE.ahead - 1)));
        expect(Math.min(c.x, c.y)).toBeGreaterThan(0);
        expect(Math.max(c.x, c.y)).toBeLessThan(2048);
      }
    }
  });
});
