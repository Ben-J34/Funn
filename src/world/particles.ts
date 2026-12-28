import * as THREE from 'three/webgpu';
import { attribute, cameraWorldMatrix, float, mix, smoothstep, step, texture, uv, vec3, vec4 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { daylight } from './sky';
import type { Textures } from './textures';
import type { N } from './tsl';
import { wind } from './wind';

export type Puff = 'copeau' | 'etincelle' | 'embrun' | 'sable' | 'motte' | 'fumee' | 'escarbille' | 'feuille' | 'rousse';

interface Recipe {
  color: [number, number, number];
  /** Teinte variable d'un grain à l'autre. */
  vary: number;
  size: number;
  grow: number;
  life: number;
  speed: number;
  up: number;
  gravity: number;
  drag: number;
  alpha: number;
  glow?: boolean;
  /** Part du vent que prend le grain, 1 par défaut. */
  sail?: number;
  /** Il volette en tombant. */
  flutter?: number;
}

const RECIPES: Record<Puff, Recipe> = {
  copeau: { color: [0.42, 0.3, 0.17], vary: 0.4, size: 0.016, grow: 0, life: 0.8, speed: 1.5, up: 1.6, gravity: 9, drag: 0.6, alpha: 1 },
  etincelle: { color: [3.2, 1.5, 0.45], vary: 0.3, size: 0.007, grow: 0, life: 0.45, speed: 2.2, up: 1.4, gravity: 6, drag: 1.5, alpha: 1, glow: true },
  embrun: { color: [0.62, 0.68, 0.7], vary: 0.15, size: 0.022, grow: 0.02, life: 0.7, speed: 1.1, up: 2.1, gravity: 8, drag: 0.5, alpha: 0.75 },
  sable: { color: [0.42, 0.36, 0.28], vary: 0.2, size: 0.05, grow: 0.22, life: 0.6, speed: 0.6, up: 0.35, gravity: 0.6, drag: 3, alpha: 0.22, sail: 0.35 },
  motte: { color: [0.16, 0.105, 0.065], vary: 0.4, size: 0.022, grow: 0, life: 0.75, speed: 1.1, up: 1.9, gravity: 9, drag: 0.5, alpha: 1 },
  fumee: { color: [0.3, 0.3, 0.31], vary: 0.2, size: 0.11, grow: 0.3, life: 3.6, speed: 0.1, up: 0.75, gravity: -0.1, drag: 0.25, alpha: 0.16 },
  escarbille: { color: [3.4, 1.3, 0.25], vary: 0.3, size: 0.008, grow: 0, life: 1.5, speed: 0.28, up: 1.15, gravity: -0.5, drag: 0.4, alpha: 1, glow: true },
  feuille: { color: [0.13, 0.15, 0.045], vary: 0.5, size: 0.034, grow: 0, life: 5.5, speed: 0.35, up: 0, gravity: 1.7, drag: 2.3, alpha: 1, sail: 0.45, flutter: 2.4 },
  rousse: { color: [0.34, 0.16, 0.04], vary: 0.55, size: 0.038, grow: 0, life: 6.5, speed: 0.35, up: 0, gravity: 1.6, drag: 2.4, alpha: 1, sail: 0.45, flutter: 2.6 },
};

interface Grain { r: Recipe; p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; shade: number; size: number }

/** Copeaux, étincelles, embruns, fumée : une seule réserve, dessinée d'un seul appel. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly grains: Grain[] = [];
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();

  constructor(private readonly q: Quality, tex: Textures) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.setAttribute('uv', quad.attributes.uv);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(q.particles * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(q.particles * 4), 4);
    for (const a of [this.place, this.tint]) a.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('place', this.place);
    this.geometry.setAttribute('tint', this.tint);
    this.geometry.instanceCount = 0;

    const place: N = attribute('place', 'vec4'), tint: N = attribute('tint', 'vec4'), corner: N = attribute('position', 'vec3');
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.positionNode = place.xyz.add((cameraWorldMatrix as N).mul(vec4(corner.xy.mul(place.w), 0, 0)).xyz);
    // Une opacité au-dessus de 1 marque ce qui brille par soi-même.
    const hot: N = step(1.01, tint.a), p: N = (uv() as N).sub(0.5);
    const cloud: N = (texture(tex.noise, (uv() as N).mul(0.35).add(tint.rg)) as N).r;
    const disc: N = smoothstep(0.5, 0.1, p.length().add(cloud.sub(0.5).mul(0.35)));
    m.colorNode = tint.rgb.mul(mix(daylight, vec3(1), hot));
    m.opacityNode = disc.mul(tint.a.sub(hot.mul(float(1.01))).max(0).min(1));
    this.mesh = new THREE.Mesh(this.geometry, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** `n` grains en `at`, projetés vers `away` s'il est donné. */
  burst(kind: Puff, at: THREE.Vector3, n: number, away?: THREE.Vector3): void {
    const r = RECIPES[kind], rand = Math.random;
    for (let i = 0; i < n && this.grains.length < this.q.particles; i++) {
      const v = new THREE.Vector3(rand() - 0.5, (rand() - 0.3) * 0.6, rand() - 0.5).multiplyScalar(r.speed * 2);
      if (away) v.addScaledVector(away, r.speed * (0.4 + rand() * 0.6));
      v.y += r.up * (0.5 + rand() * 0.7);
      const p = at.clone().add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.08));
      this.grains.push({ r, p, v, age: 0, life: r.life * (0.6 + rand() * 0.7), shade: 1 + (rand() - 0.5) * 2 * r.vary, size: r.size * (0.6 + rand() * 0.9) });
    }
  }

  update(dt: number): void {
    const place = this.place.array as Float32Array, tint = this.tint.array as Float32Array;
    let n = 0;
    for (let i = this.grains.length - 1; i >= 0; i--) {
      const g = this.grains[i], { r } = g;
      if ((g.age += dt) >= g.life) {
        this.grains.splice(i, 1);
        continue;
      }
      g.v.y -= r.gravity * dt;
      // L'air freine tout grain vers sa propre vitesse : ce qui est léger finit par aller avec le vent.
      const keep = Math.exp(-r.drag * dt), [ax, az] = wind.at(g.p.x, g.p.z, 1.2), sail = r.sail ?? 1;
      g.v.x = ax * sail + (g.v.x - ax * sail) * keep;
      g.v.y *= keep;
      g.v.z = az * sail + (g.v.z - az * sail) * keep;
      if (r.flutter) {
        const a = g.age * 4.6 + g.shade * 40;
        g.v.x += Math.cos(a) * r.flutter * dt;
        g.v.z += Math.sin(a * 0.83) * r.flutter * dt;
        g.v.y += Math.cos(a * 2) * r.flutter * 0.6 * dt;
      }
      g.p.addScaledVector(g.v, dt);
      const t = g.age / g.life, fade = Math.min(1, t * 8) * (r.grow ? (1 - t) ** 1.3 : Math.min(1, (1 - t) * 4));
      place.set([g.p.x, g.p.y, g.p.z, (g.size + r.grow * g.age) * (r.grow ? 2 : 1)], n * 4);
      tint.set([r.color[0] * g.shade, r.color[1] * g.shade, r.color[2] * g.shade, r.alpha * fade + (r.glow ? 1.01 : 0)], n * 4);
      n++;
    }
    this.geometry.instanceCount = n;
    if (!n) return;
    this.place.needsUpdate = this.tint.needsUpdate = true;
  }
}
