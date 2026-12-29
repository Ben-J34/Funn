import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cos, float, mix, positionWorld, select, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, varying } from 'three/tsl';
import type { Quality } from '../core/quality';
import { daylight } from './sky';
import type { Textures } from './textures';
import type { N } from './tsl';
import { wind } from './wind';

export type Puff = 'copeau' | 'etincelle' | 'embrun' | 'sable' | 'poussiere' | 'motte' | 'fumee' | 'escarbille' | 'feuille' | 'rousse' | 'jet';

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
  /** Il tourne sur lui-même, en radians par seconde au plus. */
  spin?: number;
  /** Il s'étire dans le sens de sa course : un trait de feu, pas un point. */
  streak?: number;
}

const RECIPES: Record<Puff, Recipe> = {
  copeau: { color: [0.42, 0.3, 0.17], vary: 0.4, size: 0.016, grow: 0, life: 0.8, speed: 1.5, up: 1.6, gravity: 9, drag: 0.6, alpha: 1, spin: 14 },
  etincelle: { color: [3.2, 1.5, 0.45], vary: 0.3, size: 0.007, grow: 0, life: 0.45, speed: 2.2, up: 1.4, gravity: 6, drag: 1.5, alpha: 1, glow: true, streak: 0.028 },
  embrun: { color: [0.62, 0.68, 0.7], vary: 0.15, size: 0.022, grow: 0.02, life: 0.7, speed: 1.1, up: 2.1, gravity: 8, drag: 0.5, alpha: 0.75, spin: 3 },
  // Le souffle d'une baleine : une colonne de buée, vue de loin.
  jet: { color: [0.8, 0.85, 0.87], vary: 0.08, size: 0.32, grow: 0.75, life: 2.6, speed: 0.5, up: 5.2, gravity: 4.2, drag: 0.9, alpha: 0.42, spin: 0.6 },
  sable: { color: [0.42, 0.36, 0.28], vary: 0.2, size: 0.05, grow: 0.22, life: 0.6, speed: 0.6, up: 0.35, gravity: 0.6, drag: 3, alpha: 0.22, sail: 0.35, spin: 0.8 },
  poussiere: { color: [0.36, 0.31, 0.24], vary: 0.25, size: 0.06, grow: 0.2, life: 1.9, speed: 0.38, up: 0.3, gravity: 0.12, drag: 2.2, alpha: 0.2, sail: 0.6, spin: 0.7 },
  motte: { color: [0.16, 0.105, 0.065], vary: 0.4, size: 0.022, grow: 0, life: 0.75, speed: 1.1, up: 1.9, gravity: 9, drag: 0.5, alpha: 1, spin: 9 },
  fumee: { color: [0.3, 0.3, 0.31], vary: 0.2, size: 0.11, grow: 0.3, life: 3.6, speed: 0.1, up: 0.75, gravity: -0.1, drag: 0.25, alpha: 0.16, spin: 0.4 },
  escarbille: { color: [3.4, 1.3, 0.25], vary: 0.3, size: 0.008, grow: 0, life: 1.5, speed: 0.28, up: 1.15, gravity: -0.5, drag: 0.4, alpha: 1, glow: true, streak: 0.02 },
  feuille: { color: [0.13, 0.15, 0.045], vary: 0.5, size: 0.034, grow: 0, life: 5.5, speed: 0.35, up: 0, gravity: 1.7, drag: 2.3, alpha: 1, sail: 0.45, flutter: 2.4, spin: 2.6 },
  rousse: { color: [0.34, 0.16, 0.04], vary: 0.55, size: 0.038, grow: 0, life: 6.5, speed: 0.35, up: 0, gravity: 1.6, drag: 2.4, alpha: 1, sail: 0.45, flutter: 2.6, spin: 2.6 },
};

/** Nombres par grain : naissance (lieu, instant), élan (vitesse, durée), teinte (rvb, opacité), forme (taille, croissance, freinage, pesanteur), air (vent x et z, angle, rotation), port (volettement, étirement, hauteur du sol, phase). */
const STRIDE = 24;

/** Fondu au fil de la vie `t` (0 à 1) : on apparaît vite, on s'efface lentement ; ce qui gonfle se dissout dès le milieu. */
export const FADE = { rise: 0.1, solid: 0.72, cloud: 0.3 };

/**
 * Poussière, étincelles, copeaux, embruns, fumée : une réserve fixe, un seul appel de dessin.
 * Le processeur n'écrit un grain qu'à sa naissance, à la place du plus ancien. La carte graphique en déduit tout le reste d'après son âge :
 * trajet dans l'air et le vent, rotation, taille, fondu. Rien n'est créé ni détruit en cours de partie.
 */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly store: THREE.InstancedInterleavedBuffer;
  private readonly now: N = uniform(0);
  /** Prochaine place à reprendre, et instant où le dernier grain s'éteint. */
  private head = 0;
  private until = 0;

  constructor(private readonly q: Quality, tex: Textures) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.setAttribute('uv', quad.attributes.uv);
    this.store = new THREE.InstancedInterleavedBuffer(new Float32Array(q.particles * STRIDE), STRIDE, 1);
    this.store.setUsage(THREE.DynamicDrawUsage);
    ['birth', 'push', 'tint', 'form', 'air', 'way'].forEach((name, i) => this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.store, 4, i * 4)));
    this.geometry.instanceCount = q.particles;

    const [birth, push, tint, form, air, way] = ['birth', 'push', 'tint', 'form', 'air', 'way'].map((name): N => attribute(name, 'vec4'));
    const age: N = this.now.sub(birth.w), t: N = age.div(push.w.max(0.001)), corner: N = attribute('position', 'vec3');
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide });
    m.positionNode = Fn(() => {
      // L'air freine le grain vers une vitesse limite : le vent à plat, la chute vers le bas. Le trajet s'écrit d'un coup, sans pas de calcul.
      const drag: N = form.z.max(0.05), end: N = vec3(air.x, form.w.negate().div(drag), air.y), keep: N = drag.mul(age).negate().exp();
      const start: N = push.xyz.sub(end), place: N = birth.xyz.add(end.mul(age)).add(start.mul(keep.oneMinus()).div(drag)).toVar();
      const a: N = age.mul(4.6).add(way.w.mul(6.28)), sway: N = way.x.mul(age.min(1));
      place.addAssign(vec3(cos(a), cos(a.mul(2)).mul(0.3), sin(a.mul(0.83))).mul(sway));
      // Un trait de feu suit sa course à l'écran ; le reste tourne à son gré.
      const speed: N = (cameraViewMatrix as N).mul(vec4(end.add(start.mul(keep)), 0)).xy.toVar(), fast: N = speed.length();
      const angle: N = air.z.add(air.w.mul(age)), own: N = vec2(cos(angle), sin(angle));
      const axis: N = select(way.y.greaterThan(0), speed.div(fast.max(0.001)), own).toVar();
      const size: N = form.x.add(form.y.mul(age)).mul(select(age.greaterThanEqual(0).and(t.lessThan(1)), float(1), float(0)));
      const at: N = corner.xy.mul(vec2(size.add(fast.mul(way.y).mul(step(0.0001, size))), size));
      const flat: N = vec2(at.x.mul(axis.x).sub(at.y.mul(axis.y)), at.x.mul(axis.y).add(at.y.mul(axis.x)));
      return place.add((cameraWorldMatrix as N).mul(vec4(flat, 0, 0)).xyz);
    })() as N;
    // Une opacité au-dessus de 1 marque ce qui brille par soi-même.
    const hot: N = step(1.01, tint.a), p: N = (uv() as N).sub(0.5), cloudy: N = step(0.0001, form.y);
    const fade: N = varying((smoothstep(0, FADE.rise, t) as N).mul(smoothstep(1, mix(float(FADE.solid), float(FADE.cloud), cloudy), t)) as N);
    const wisp: N = (texture(tex.noise, (uv() as N).mul(0.35).add(way.w.mul(vec2(3.7, 7.3)))) as N).r;
    // Du cœur au bord, l'opacité descend en pente douce ; un nuage de poussière s'effiloche, un copeau reste plein.
    const r: N = p.length().add(wisp.sub(0.5).mul(mix(float(0.1), float(0.4), cloudy))), disc: N = smoothstep(0.5, mix(float(0.3), float(0), cloudy), r);
    // Ce qui flotte s'efface au ras du sol et tout contre l'œil, au lieu d'y être tranché.
    const low: N = mix(float(1), smoothstep(-0.02, 0.1, positionWorld.y.sub(way.z)), cloudy), close: N = mix(float(1), smoothstep(0.15, 0.7, positionWorld.distance(cameraPosition)), cloudy);
    m.colorNode = tint.rgb.mul(mix(daylight, vec3(1), hot));
    m.opacityNode = disc.mul(tint.a.sub(hot.mul(1.01)).clamp(0, 1)).mul(fade).mul(low).mul(close);
    this.mesh = new THREE.Mesh(this.geometry, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** `n` grains en `at`, projetés vers `away` s'il est donné. Réserve pleine : les plus anciens cèdent leur place. */
  burst(kind: Puff, at: THREE.Vector3, n: number, away?: THREE.Vector3): void {
    const r = RECIPES[kind], rand = Math.random, all = this.store.array as Float32Array, now = this.now.value as number;
    const [ax, az] = wind.at(at.x, at.z, 1.2), sail = r.sail ?? 1;
    for (let i = 0; i < Math.min(n, this.q.particles); i++) {
      const v = [rand() - 0.5, (rand() - 0.3) * 0.6, rand() - 0.5].map((x) => x * r.speed * 2), pull = away ? r.speed * (0.4 + rand() * 0.6) : 0;
      if (away) [v[0], v[1], v[2]] = [v[0] + away.x * pull, v[1] + away.y * pull, v[2] + away.z * pull];
      const life = r.life * (0.6 + rand() * 0.7), shade = 1 + (rand() - 0.5) * 2 * r.vary, size = r.size * (0.5 + rand() ** 2 * 1.4), wide = r.grow ? 2 : 1;
      all.set([
        at.x + (rand() - 0.5) * 0.08, at.y + (rand() - 0.5) * 0.08, at.z + (rand() - 0.5) * 0.08, now,
        v[0], v[1] + r.up * (0.5 + rand() * 0.7), v[2], life,
        r.color[0] * shade, r.color[1] * shade, r.color[2] * shade, r.alpha + (r.glow ? 1.01 : 0),
        size * wide, r.grow * wide * (0.7 + rand() * 0.6), r.drag, r.gravity,
        ax * sail, az * sail, rand() * 6.28, (rand() - 0.5) * 2 * (r.spin ?? 0),
        (r.flutter ?? 0) * 0.05, r.streak ?? 0, at.y - 0.06, rand(),
      ], this.head * STRIDE);
      this.store.addUpdateRange(this.head * STRIDE, STRIDE);
      this.head = (this.head + 1) % this.q.particles;
      this.until = Math.max(this.until, now + life);
    }
    this.store.needsUpdate = true;
  }

  update(dt: number): void {
    const calm = (this.now.value as number) >= this.until;
    // Plus rien en l'air : on ne dessine rien, et l'horloge repart de zéro pour rester précise.
    this.geometry.instanceCount = calm ? 0 : this.q.particles;
    if (!calm) this.now.value += dt;
    else if (this.until) this.rest();
  }

  private rest(): void {
    (this.store.array as Float32Array).fill(0);
    this.store.clearUpdateRanges();
    this.store.needsUpdate = true;
    this.now.value = this.until = this.head = 0;
  }
}
