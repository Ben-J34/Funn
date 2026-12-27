import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, positionGeometry, sin, time, uniform, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { fbm, rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { Sculpt, foliageMaterial } from './foliage';
import { windForce } from './materials';
import { TREES, shakeTree } from './plants';
import { hiddenByRelief } from './sight';
import { beachMask, heightAt, jungle, shoreZ, slopeAt } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * La jungle. Chaque arbre est trié un par un à chaque image : hors du champ, trop loin pour son niveau de finesse
 * ou caché par une colline, il n'est pas envoyé à la carte graphique. Une espèce et une finesse font un seul appel de dessin.
 */
export type Species = 'geant' | 'arborescente' | 'palmier';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Grand arbre à cime étalée : contreforts, lianes, fougères perchées. `level` : 0 de près, 2 de loin. */
function giant(level: number): THREE.BufferGeometry {
  const rand = rng(31), s = new Sculpt(v(0, 5.6, 0)), sides = [9, 6, 4][level];
  const lean = (t: number) => v(0.5 * t * t, 5.4 * t, -0.35 * t * t);
  s.tube(Array.from({ length: [7, 5, 3][level] }, (_, i) => lean(i / ([7, 5, 3][level] - 1))), (t) => 0.2 + 0.1 * (1 - t) + 0.3 * Math.exp(-t * 11), sides, 0.35, () => 0, 0.8);
  const fork = lean(1), limbs = [6, 5, 0][level];
  for (let i = 0; i < limbs; i++) {
    const a = i * 2.4 + 0.4, out = v(Math.cos(a), 0, Math.sin(a)), long = 2.1 + rand() * 1.1;
    s.tube([0, 0.4, 1].map((t) => fork.clone().add(v(0, -0.5 + 1.75 * t ** 0.8, 0)).addScaledVector(out, long * t)), (t) => 0.13 - 0.09 * t, level ? 3 : 5, 0.35, (t) => t * 0.1, 0.55);
  }
  // Cime en dôme : des bouquets tournés vers le dehors, sombres au cœur.
  const many = [84, 34, 13][level], size = [1.7, 2.5, 3.8][level];
  for (let i = 0; i < many; i++) {
    const t = (i + 0.5) / many, a = i * 2.39996, flat = Math.sqrt(1 - (1 - t * 1.25) ** 2 || 0) || 0.9;
    const wide = 3.1 * (0.82 + 0.3 * fbm(Math.cos(a) * 1.7, Math.sin(a) * 1.7, 5, 2)), deep = i % 4 === 0 ? 0.6 : 1;
    const p = fork.clone().add(v(Math.cos(a) * flat * wide * deep, 0.75 + (1 - t * 1.25) * 2 * deep, Math.sin(a) * flat * wide * deep));
    const dir = v(Math.cos(a) * flat, 0.35 + (1 - t) * 0.75, Math.sin(a) * flat).add(v(rand() - 0.5, rand() * 0.4 - 0.2, rand() - 0.5).multiplyScalar(0.9));
    s.frond({ at: p.addScaledVector(dir.clone().normalize(), -size * 0.45), dir, long: size, wide: size * 1.05, cell: 'bouquet', steps: level ? 1 : 2, droop: 0.7, roll: (rand() - 0.5) * 1.6, shade: [0.34 + 0.2 * deep * (1 - t), 0.6 + 0.4 * deep * (1 - t * 0.5)], flex: [0.2, 1] });
  }
  for (let i = 0; i < [7, 3, 0][level]; i++) {
    const a = i * 2.1 + 1, r = 0.9 + rand() * 1.6, top = fork.clone().add(v(Math.cos(a) * r, 0.7, Math.sin(a) * r)), long = 2 + rand() * 3.1, side = (rand() - 0.5) * 0.7;
    s.tube([0, 0.3, 0.65, 1].map((t) => top.clone().add(v(side * Math.sin(t * 3), -long * t, side * t * t))), () => 0.017, 3, 0.15, (t) => t * 1.4, 0.5);
    if (!level) for (let k = 0; k < 3; k++) s.frond({ at: top.clone().add(v(side * Math.sin((0.4 + k * 0.25) * 3), -long * (0.4 + k * 0.25), side * (0.4 + k * 0.25) ** 2)), dir: v(Math.cos(k * 2 + i), -0.5, Math.sin(k * 2 + i)), long: 0.34, wide: 0.24, cell: 'feuille', steps: 1, flex: [0.8, 1.3], shade: [0.5, 0.8] });
  }
  if (!level) {
    for (let i = 0; i < 9; i++) {
      const t = 0.42 + (i % 3) * 0.2, a = i * 1.9, out = v(Math.cos(a), 0.9, Math.sin(a));
      s.frond({ at: lean(t).add(v(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17)), dir: out, long: 0.85, wide: 0.42, cell: 'fronde', steps: 3, droop: 1.9, shade: [0.4, 0.85], flex: [0, 0.5] });
    }
  }
  return s.build();
}

/** Fougère arborescente : un stipe sombre et velu, une couronne de frondes, une jupe de frondes mortes. */
function treeFern(level: number): THREE.BufferGeometry {
  const s = new Sculpt(v(0, 2.2, 0)), top = v(0.22, 3.05, 0.1), rand = rng(8);
  const path = (t: number) => v(top.x * t * t, top.y * t, top.z * t * t);
  s.tube(Array.from({ length: [6, 4, 2][level] }, (_, i) => path(i / ([6, 4, 2][level] - 1))), (t) => 0.1 + 0.07 * Math.exp(-t * 7) + 0.035 * t * t, [8, 5, 3][level], 0, () => 0, 0.75);
  const many = [17, 12, 8][level];
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996, rise = 0.25 + 0.95 * ((i * 0.618) % 1), long = 2.25 + rand() * 0.5;
    s.frond({ at: top.clone().add(v(Math.cos(a) * 0.06, -0.05, Math.sin(a) * 0.06)), dir: v(Math.cos(a), rise, Math.sin(a)), long, wide: level === 2 ? 1.25 : 0.98, cell: 'fronde', steps: [5, 3, 2][level], droop: 1.25 + rise * 0.55, fold: level ? 0 : 0.35, shade: [0.4, 1], flex: [0, 0.9], roll: (rand() - 0.5) * 0.3 });
  }
  for (let i = 0; i < [8, 4, 0][level]; i++) {
    const a = i * 2.2 + 0.7;
    s.frond({ at: top.clone().add(v(Math.cos(a) * 0.1, -0.12, Math.sin(a) * 0.1)), dir: v(Math.cos(a), -0.1, Math.sin(a)), long: 1.35, wide: 0.5, cell: 'fronde', steps: 3, droop: 2.3, shade: [0.35, 0.7], flex: [0, 0.4], dry: 1 });
  }
  return s.build();
}

/** Palmier penché vers la mer. */
function palm(level: number): THREE.BufferGeometry {
  const top = v(1.25, 6.1, 0), s = new Sculpt(v(1.2, 4.9, 0)), rand = rng(17);
  const path = (t: number) => v(top.x * t ** 1.8, top.y * t, 0);
  s.tube(Array.from({ length: [9, 5, 3][level] }, (_, i) => path(i / ([9, 5, 3][level] - 1))), (t) => 0.105 + 0.03 * (1 - t) + 0.12 * Math.exp(-t * 14), [8, 5, 3][level], 0.85, () => 0, 0.85);
  const many = [19, 13, 8][level];
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996, rise = 1.25 - 1.5 * (i / many), long = 3.3 + rand() * 0.5;
    s.frond({ at: top.clone(), dir: v(Math.cos(a), rise, Math.sin(a)), long, wide: level === 2 ? 1.3 : 1.05, cell: 'palme', steps: [6, 3, 2][level], droop: 1.75, fold: level ? 0 : 0.55, shade: [0.42, 1], flex: [0, 1], dry: i > many - 3 ? 0.9 : 0 });
  }
  return s.build();
}

const SHAPES: Record<Species, { build(level: number): THREE.BufferGeometry; tall: number; wide: number; trunk: number }> = {
  geant: { build: giant, tall: 9.2, wide: 4.6, trunk: 0.34 },
  arborescente: { build: treeFern, tall: 4.4, wide: 2.6, trunk: 0.16 },
  palmier: { build: palm, tall: 7.6, wide: 3.9, trunk: 0.17 },
};

/** Arbre debout, qu'on peut entailler : pin de la plage ou arbre de la jungle. */
export interface Trunk {
  species: Species | 'pin';
  x: number; y: number; z: number;
  radius: number;
  size: number; high: number; yaw: number;
  /** Caché par le relief, au dernier examen. */
  hidden: boolean;
}

interface Batch { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; spot: THREE.InstancedBufferAttribute; form: THREE.InstancedBufferAttribute; n: number; stamp: number }

/** Arbre frappé (son numéro) et force de la secousse. */
const struck: N = uniform(new THREE.Vector2(-1, 0));

/** Où poussent les arbres : toujours les mêmes, sauf là où le joueur a bâti. */
export function plantJungle(rocks: readonly { x: number; z: number; radius: number }[], built: readonly { x: number; z: number }[]): Trunk[] {
  const out: Trunk[] = TREES.map((t) => ({ species: 'pin', x: t.x, y: heightAt(t.x, t.z), z: t.z, radius: 0.3, size: 1, high: 1, yaw: 0, hidden: false }));
  const fill = (species: Species, n: number, apart: number, seed: number, spot: (rand: () => number) => [number, number], fits: (x: number, z: number, h: number, r: number) => boolean) => {
    const rand = rng(seed), { trunk } = SHAPES[species];
    for (let i = 0, tries = 0; i < n && tries < n * 60; tries++) {
      const [x, z] = spot(rand), h = heightAt(x, z), chance = rand(), size = 0.78 + rand() * 0.5, yaw = rand() * 6.283, high = size * (0.88 + rand() * 0.3);
      if (!fits(x, z, h, chance) || slopeAt(x, z) > 0.62) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < (t.species === species ? apart : apart * 0.55))) continue;
      if (rocks.some((r) => Math.hypot(r.x - x, r.z - z) < r.radius + 0.4)) continue;
      out.push({ species, x, y: h, z, radius: trunk * size, size, high, yaw, hidden: false });
      i++;
    }
  };
  const anywhere = (rand: () => number): [number, number] => [(rand() - 0.5) * 128, (rand() - 0.5) * 128];
  fill('geant', 125, 4.7, 411, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.35 + r * 0.5);
  fill('arborescente', 160, 2.8, 412, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.15 + r * 0.5);
  // Les palmiers bordent la plage et les clairières, jamais devant l'endroit du réveil.
  fill('palmier', 20, 4, 413, (rand) => { const x = (rand() - 0.5) * 76; return [x, shoreZ(x) - 11 - rand() * 14]; }, (x, z, h) => h > 1.5 && h < 5 && beachMask(x, z) > 0.2 && Math.abs(x) > 5);
  // Après coup, pour que les autres restent à leur place.
  return out.filter((t) => t.species === 'pin' || !built.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1.5 + t.radius));
}

export class Forest {
  readonly group = new THREE.Group();
  readonly collider: THREE.Mesh[] = [];
  /** Arbres envoyés à la carte graphique, sur le total. */
  shown = 0;
  private readonly batches: Record<Species, Batch[]>;
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly order: number[];

  constructor(private readonly q: Quality, tex: Textures, readonly trunks: Trunk[], private readonly ground: (x: number, z: number) => number) {
    this.order = trunks.map((_, i) => i);
    const spot: N = attribute('spot', 'vec4'), form: N = attribute('form', 'vec4'), limb: N = attribute('limb', 'vec4');
    const c: N = cos(spot.w), s: N = sin(spot.w), spun = (p: N): N => vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)));
    const material = foliageMaterial(tex, form.z, spun(attribute('normal', 'vec3')));
    material.positionNode = Fn(() => {
      const p: N = spun((positionGeometry as N).mul(form.xyx)).toVar(), h: N = p.y.max(0).toVar();
      // L'arbre entier plie, ses feuilles frémissent, les lianes balancent.
      const phase: N = spot.x.mul(0.35).add(spot.z.mul(0.21)), gust: N = sin(time.mul(0.8).add(phase)).mul(0.5).add(sin(time.mul(1.9).add(phase.mul(2.3))).mul(0.2)).add(0.45);
      const lean: N = h.mul(h).mul(0.0019).mul(windForce).mul(gust).toVar();
      const shiver: N = sin(time.mul(2.3).add(phase.mul(5)).add(p.x.mul(1.9)).add(p.z.mul(1.3))).mul(0.055).mul(limb.x).mul(windForce).toVar();
      const jolt: N = sin(time.mul(31)).mul(struck.y).mul(form.w.sub(struck.x).abs().lessThan(0.5).select(1, 0)).mul(h).mul(0.014);
      return spot.xyz.add(p).add(vec3(lean.mul(0.6).add(shiver).add(jolt), shiver.mul(0.7).sub(lean.mul(0.1)), shiver.mul(0.6).sub(lean.mul(0.8))));
    })() as N;

    const make = (species: Species): Batch[] => [0, 1, 2].map((level) => {
      // Le mobile commence à la deuxième finesse.
      const base = SHAPES[species].build(q.treeDetail < 1 ? Math.min(2, level + 1) : level);
      const n = trunks.filter((t) => t.species === species).length, geometry = new THREE.InstancedBufferGeometry();
      geometry.instanceCount = 0;
      geometry.index = base.index;
      for (const [name, a] of Object.entries(base.attributes)) geometry.setAttribute(name, a);
      const buffer = () => new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const batch: Batch = { geometry, spot: buffer(), form: buffer(), mesh: new THREE.Mesh(geometry, material), n: 0, stamp: -1 };
      geometry.setAttribute('spot', batch.spot);
      geometry.setAttribute('form', batch.form);
      // Le tri se fait ici, arbre par arbre.
      batch.mesh.frustumCulled = false;
      batch.mesh.castShadow = level < 2;
      // Le lointain en dernier, derrière tout ce qui le masque déjà.
      batch.mesh.renderOrder = level === 2 ? 1 : 0;
      batch.mesh.receiveShadow = true;
      batch.mesh.layers.set(DETAIL);
      this.group.add(batch.mesh);
      return batch;
    });
    this.batches = { geant: make('geant'), arborescente: make('arborescente'), palmier: make('palmier') };

    for (const t of trunks) {
      if (t.species === 'pin') continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(t.radius * 0.8, t.radius, 3.4, 6), new THREE.MeshBasicMaterial());
      post.position.set(t.x, t.y + 1.4, t.z);
      post.updateMatrixWorld(true);
      this.collider.push(post);
    }
  }

  /** Choisit ce qui sera dessiné. Sans caméra : tout, de près, pour préparer les matériaux. */
  update(eye: THREE.Vector3, camera: THREE.Camera | null, dt: number): void {
    struck.value.y = struck.value.y < 0.004 ? 0 : struck.value.y * Math.exp(-dt * 3.4);
    const { trunks, q } = this;
    // La vue change peu d'un pas à l'autre : inutile d'examiner le relief à chaque image.
    const moved = this.last.distanceTo(eye) > 0.8;
    if (moved) for (const t of trunks) {
      if (t.species !== 'pin') t.hidden = hiddenByRelief(this.ground, eye, t.x, t.z, t.y + SHAPES[t.species].tall * t.high, SHAPES[t.species].wide * t.size * 0.8);
    }
    if (moved) {
      const away = trunks.map((t) => (t.x - eye.x) ** 2 + (t.z - eye.z) ** 2);
      this.order.sort((a, b) => away[a] - away[b]);
      this.last.copy(eye);
    }
    if (camera) this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const all = Object.values(this.batches).flat();
    for (const b of all) b.n = 0;
    const stamps = all.map(() => 7);
    this.shown = 0;
    // Du plus proche au plus lointain : ce que cache un feuillage n'est pas calculé pour rien.
    for (const id of this.order) {
      const t = trunks[id];
      if (t.species === 'pin') continue;
      const shape = SHAPES[t.species], d = Math.hypot(t.x - eye.x, t.z - eye.z), tall = shape.tall * t.high;
      if (camera && t.hidden && d > q.treeShade) continue;
      this.ball.center.set(t.x, t.y + tall * 0.55, t.z);
      this.ball.radius = Math.max(tall * 0.55, shape.wide * t.size) + 0.6;
      // Hors champ, un arbre proche garde son ombre, qui peut entrer dans l'image.
      if (camera && d > q.treeShade && !this.frustum.intersectsSphere(this.ball)) continue;
      const level = d < q.treeRange ? 0 : d < q.treeRange * 2.3 ? 1 : 2, k = all.indexOf(this.batches[t.species][level]);
      const { spot, form } = all[k], i = all[k].n++ * 4;
      (spot.array as Float32Array).set([t.x, t.y - 0.08, t.z, t.yaw], i);
      (form.array as Float32Array).set([t.size, t.high, (id * 0.618) % 1, id], i);
      stamps[k] = (stamps[k] * 31 + id) % 1000003;
      this.shown++;
    }
    all.forEach((b, k) => {
      b.geometry.instanceCount = b.n;
      b.mesh.visible = b.n > 0 || !camera;
      // Même choix qu'à l'image précédente : rien à renvoyer à la carte graphique.
      if (b.stamp === stamps[k]) return;
      b.stamp = stamps[k];
      b.spot.needsUpdate = b.form.needsUpdate = true;
    });
  }

  /** Arbre à portée de main devant `eye`, ou -1. */
  at(eye: THREE.Vector3, forward: THREE.Vector3): number {
    return this.trunks.findIndex((t) => {
      const x = t.x - eye.x, z = t.z - eye.z, d = Math.hypot(x, z);
      return d < 2 + t.radius && Math.abs(eye.y - 1.6 - t.y) < 2 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z)) > 0.75;
    });
  }

  /** Vrai si un tronc se dresse à moins de `reach` de ce point. */
  near(x: number, z: number, reach: number): boolean {
    return this.trunks.some((t) => Math.hypot(t.x - x, t.z - z) < reach + t.radius);
  }

  shake(id: number): void {
    if (this.trunks[id].species === 'pin') shakeTree(id);
    else struck.value.set(id, 1);
  }
}
