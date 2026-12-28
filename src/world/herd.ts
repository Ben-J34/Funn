import * as THREE from 'three/webgpu';
import { CAST } from '../core/renderer';

/** La même place pour tous : elle est écrite dans le shader, une autre obligerait à le recompiler. */
const ROOM = 64;
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Beaucoup de choses pareilles (rochers, galets, branches au sol), un seul ordre de dessin : sur un téléphone, c'est le nombre d'ordres
 * qui plafonne les images par seconde, bien avant les triangles. À chaque image : `clear()`, un `put()` par chose à montrer, `settle()`.
 * Ce qui porte une ombre passe par un second maillage, vu de la seule caméra d'ombre : même hors champ, il y a sa place.
 */
export class Herd {
  readonly meshes: THREE.InstancedMesh[];

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, layer = 0) {
    this.meshes = [false, true].map((cast) => {
      const m = new THREE.InstancedMesh(geometry, material, ROOM);
      // Le tri se fait avant, chose par chose.
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.castShadow = cast;
      m.receiveShadow = !cast;
      m.layers.set(cast ? CAST : layer);
      m.count = 0;
      return m;
    });
  }

  clear(): void {
    for (const m of this.meshes) m.count = 0;
  }

  /** Faux s'il n'y a plus de place : à la chose de se dessiner seule. */
  put(at: THREE.Matrix4, seen: boolean, casts: boolean): boolean {
    if (this.meshes.some((m) => m.count >= ROOM)) return false;
    if (seen) this.add(this.meshes[0], at);
    if (casts) this.add(this.meshes[1], at);
    return true;
  }

  private add(m: THREE.InstancedMesh, at: THREE.Matrix4): void {
    m.setMatrixAt(m.count++, at);
  }

  /** `ready` : faux tant que les matières se préparent ; il faut alors que tout passe au dessin, même vide. */
  settle(ready = true): void {
    for (const m of this.meshes) {
      m.visible = m.count > 0 || !ready;
      if (!m.count) m.setMatrixAt(m.count++, NOWHERE);
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
