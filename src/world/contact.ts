import * as THREE from 'three/webgpu';
import { positionGeometry, smoothstep, vec3 } from 'three/tsl';
import { heightAt } from './terrain';
import type { N } from './tsl';

/** Ce qui touche le sol : son milieu, ses demi-côtés et leur sens. `soft` : force de l'ombre, de 0 à 1. */
export interface Foot { x: number; z: number; w: number; d: number; yaw: number; soft?: number; y?: number }

/** Portée, en mètres, et réserve : au-delà, l'œil ne voit plus si une chose touche le sol. */
const REACH = 15, ROOM = 48;

/**
 * Ombre de contact du téléphone : une tache douce sous les gens, les bêtes, les objets et les ouvrages. L'occlusion ambiante du PC
 * redessinerait toute la scène ; ici, un seul ordre de dessin et quelques carrés posés sur le sol.
 */
export class Contact {
  readonly mesh: THREE.InstancedMesh;
  private readonly at = new THREE.Matrix4();

  constructor(drawn: boolean) {
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // Bleutée dans le style Dessin, couleur de terre sinon.
    m.colorNode = drawn ? vec3(0.05, 0.07, 0.14) : vec3(0.03, 0.022, 0.015);
    m.opacityNode = (smoothstep(1, 0.25, (positionGeometry as N).xz.length()) as N).mul(0.42);
    this.mesh = new THREE.InstancedMesh(quad, m, ROOM);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.setMatrixAt(0, this.at.makeScale(0, 0, 0));
    this.mesh.count = 1;
  }

  update(eye: THREE.Vector3, feet: Iterable<Foot>): void {
    let n = 0;
    for (const f of feet) {
      const away = Math.hypot(f.x - eye.x, f.z - eye.z);
      if (away > REACH || n >= ROOM) continue;
      // Au bord de la portée, la tache rétrécit au lieu de disparaître d'un coup.
      const k = Math.min(1, (REACH - away) / 4) * (f.soft ?? 1), e = 0.25, y = heightAt(f.x, f.z);
      const gx = (heightAt(f.x + e, f.z) - y) / e, gz = (heightAt(f.x, f.z + e) - y) / e, s = Math.sin(f.yaw), c = Math.cos(f.yaw), w = f.w * k, d = f.d * k;
      // Couchée sur la pente ; sur un plancher, à plat.
      const flat = f.y !== undefined && f.y > y + 0.05, up = flat ? 0 : 1;
      this.at.set(c * w, 0, s * d, f.x, (gx * c - gz * s) * w * up, 1, (gx * s + gz * c) * d * up, (flat ? f.y! : y) + 0.015, -s * w, 0, c * d, f.z, 0, 0, 0, 1);
      this.mesh.setMatrixAt(n++, this.at);
    }
    this.mesh.count = Math.max(1, n);
    if (!n) this.mesh.setMatrixAt(0, this.at.makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
