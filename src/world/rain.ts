import * as THREE from 'three/webgpu';
import { cross, float, fract, hash, instanceIndex, normalize, positionGeometry, smoothstep, time, uniform, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { hazeBase } from './sky';
import type { N } from './tsl';

/** Volume de pluie qui suit l'œil ; les gouttes y tournent en boucle, fixes par rapport au monde. */
const BOX = vec3(17, 11, 17) as N;
const FALL = 10.5;

/** Traits de pluie, calculés dans le vertex shader : ni compute, ni mise à jour par image. */
export class Rain {
  readonly mesh: THREE.InstancedMesh;
  private readonly eye: N = uniform(new THREE.Vector3());
  private readonly force: N = uniform(0);
  /** Distance sous laquelle aucune goutte n'apparaît : grandit sous un toit. */
  private readonly dry: N = uniform(0.7);
  private readonly max: number;

  constructor(q: Quality) {
    this.max = q.rain;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const id: N = float(instanceIndex);
    const seed: N = vec3(hash(id), hash(id.add(7919)), hash(id.add(15887)));
    const velocity: N = vec3(1.3, -FALL, -2.6);
    const rel: N = fract(seed.add(velocity.mul(seed.x.mul(0.2).add(0.9)).mul(time).sub(this.eye).div(BOX))).sub(0.5).mul(BOX).toVar();
    const along: N = normalize(velocity);
    const g: N = positionGeometry;
    m.positionNode = this.eye.add(rel).add(along.mul(g.y.mul(0.42))).add(normalize(cross(along, rel)).mul(g.x.mul(0.0055)));
    const dist: N = rel.length();
    m.colorNode = hazeBase.mul(1.7).add(0.012);
    m.opacityNode = smoothstep(this.dry, this.dry.add(1.2), dist).mul(smoothstep(8.4, 5, dist)).mul(this.force).mul(0.34).toVertexStage();
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, q.rain);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  update(rain: number, eye: THREE.Vector3, sheltered: boolean): void {
    this.mesh.visible = rain > 0.02;
    this.mesh.count = Math.max(1, Math.round(this.max * rain));
    this.force.value = Math.min(1, rain * 1.5);
    this.eye.value.copy(eye);
    this.dry.value = sheltered ? 2.4 : 0.7;
  }
}
