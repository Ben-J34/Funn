import * as THREE from 'three/webgpu';
import { CAST } from '../core/renderer';
import { hiddenByRelief } from './sight';
import type { Casting } from './sunshade';

/**
 * Un ouvrage est dessiné pièce après pièce : une cabane, c'est vingt maillages, autant d'ordres pour son ombre, et cinquante mille
 * triangles. Une fois bâti, tout ce qui partage une matière est fondu ; de loin, les mêmes points portent bien moins de triangles ;
 * et une seule silhouette simplifiée fait son ombre.
 */
type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier;
let tool: Simplifier | null = null;
/** Chargé avant l'entrée en jeu ; sans lui, les ouvrages gardent toute leur finesse. */
export const packing: Promise<void> = import('meshoptimizer/simplifier').then(async ({ MeshoptSimplifier: s }) => {
  await s.ready;
  tool = s;
}).catch(() => {});

/** Distance, depuis le bord de l'ouvrage, où l'on passe à la forme légère ; marge pour ne pas hésiter entre les deux. */
export const LIGHT = { at: 13, slack: 1.5 };
/** Part de triangles visée de loin, et écart permis, en mètres : moins d'un point d'écran à cette distance. */
const SHARE = 0.18, OFF = 0.026;
/** En dessous de cette part de la distance, une chose ne fait plus un point ou deux : on ne la dessine pas. */
const SPECK = 0.005;
/** Rien à gagner à simplifier moins que cela. */
const FEW = 600;

const plain = (o: THREE.Object3D): o is THREE.Mesh => {
  const m = o as THREE.Mesh;
  return m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && m.visible && m.renderOrder === 0 && Object.keys(m.userData).every((k) => k === 'own' || k === 'kin');
};

const spot = new THREE.Vector3();
interface Bit { mesh: THREE.Mesh; at: THREE.Matrix4 }

/** Réunit des morceaux de même matière dans le repère de l'ouvrage. Tous ont les mêmes attributs, quel que soit leur format d'origine. */
function melt(bits: Bit[], names: string[]): THREE.BufferGeometry {
  const total = bits.reduce((n, b) => n + b.mesh.geometry.attributes.position.count, 0), out = new THREE.BufferGeometry(), index: number[] = [];
  const point = new THREE.Vector3(), turn = new THREE.Matrix3();
  for (const name of names) {
    const { itemSize: size } = bits[0].mesh.geometry.attributes[name], all = new Float32Array(total * size);
    let base = 0;
    for (const { mesh: { geometry: g }, at } of bits) {
      const a = g.attributes[name];
      if (name === 'normal') turn.getNormalMatrix(at);
      for (let i = 0; i < a.count; i++, base++) {
        if (name === 'position' || name === 'normal') {
          point.fromBufferAttribute(a as THREE.BufferAttribute, i);
          if (name === 'position') point.applyMatrix4(at);
          else point.applyMatrix3(turn).normalize();
          point.toArray(all, base * size);
        } else for (let k = 0; k < size; k++) all[base * size + k] = a.getComponent(i, k);
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  let from = 0;
  for (const { mesh: { geometry: g }, at } of bits) {
    const n = g.index ? g.index.count : g.attributes.position.count, flip = at.determinant() < 0;
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = g.index ? [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)] : [i, i + 1, i + 2];
      index.push(from + a, from + (flip ? c : b), from + (flip ? b : c));
    }
    from += g.attributes.position.count;
  }
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** Les mêmes points, moins de triangles. */
function coarse(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = g.index!.array as Uint32Array;
  if (!tool || index.length < FEW * 3) return g;
  const low = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) low.setAttribute(k, a);
  low.setIndex(new THREE.BufferAttribute(tool.simplify(index, g.attributes.position.array as Float32Array, 3, Math.floor((index.length * SHARE) / 3) * 3, OFF, ['ErrorAbsolute', 'Prune'])[0], 1));
  low.boundingSphere = g.boundingSphere;
  return low;
}

/** Silhouette d'un seul tenant, sans les points devenus inutiles. */
function silhouette(all: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], normal: number[] = [], index: number[] = [];
  for (const g of all) {
    const p = g.attributes.position, n = g.attributes.normal, known = new Map<number, number>();
    for (const i of g.index!.array) {
      let k = known.get(i);
      if (k === undefined) {
        known.set(i, (k = pos.length / 3));
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        normal.push(n.getX(i), n.getY(i), n.getZ(i));
      }
      index.push(k);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  out.computeBoundingSphere();
  return out;
}

/** L'image d'un ouvrage, fondue. `moving` : ce qui tourne ou pivote reste à part. */
export class Pack {
  private readonly near: { mesh: THREE.Mesh; full: THREE.BufferGeometry; low: THREE.BufferGeometry }[] = [];
  /** Ce qui n'a pas pu être fondu, flammes exceptées : elles ont leur propre vie. */
  private readonly others: THREE.Mesh[] = [];
  private shade: THREE.Mesh | null = null;
  private light = false;
  private hidden = false;
  /** Forme légère et ombre prêtes ? */
  ready = false;
  /** Tout l'ouvrage, dans son repère. */
  readonly ball = new THREE.Sphere();

  constructor(readonly group: THREE.Group, moving: readonly THREE.Object3D[] = []) {
    const heaps = new Map<string, Bit[]>(), kins = new Map<unknown, number>();
    const walk = (o: THREE.Object3D, at: THREE.Matrix4) => {
      for (const c of [...o.children]) {
        if (moving.includes(c)) {
          c.traverse((m) => (m as THREE.Mesh).isMesh && m.castShadow && this.others.push(m as THREE.Mesh));
          continue;
        }
        if (c.matrixAutoUpdate) c.updateMatrix();
        const here = at.clone().multiply(c.matrix);
        if (plain(c) && !c.children.length) {
          const g = c.geometry, kin = c.userData.kin as unknown;
          if (kin && !kins.has(kin)) kins.set(kin, kins.size + 1);
          const key = `${(c.material as THREE.Material).uuid} ${kins.get(kin) ?? 0} ${Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize)}`, heap = heaps.get(key);
          if (heap) heap.push({ mesh: c, at: here });
          else heaps.set(key, [{ mesh: c, at: here }]);
        } else {
          if ((c as THREE.Mesh).isMesh && c.castShadow) this.others.push(c as THREE.Mesh);
          walk(c, here);
        }
      }
    };
    walk(group, new THREE.Matrix4());
    for (const bits of heaps.values()) {
      const [{ mesh: first }] = bits, full = melt(bits, Object.keys(first.geometry.attributes).sort());
      const mesh = new THREE.Mesh(full, first.material);
      mesh.userData.own = true;
      if (first.userData.kin) mesh.userData.kin = first.userData.kin;
      mesh.castShadow = mesh.receiveShadow = true;
      for (const { mesh: m } of bits) {
        m.removeFromParent();
        if (m.userData.own) m.geometry.dispose();
      }
      this.near.push({ mesh, full, low: full });
    }
    this.sweep(group, moving);
    for (const { mesh } of this.near) group.add(mesh);
    const box = new THREE.Box3();
    for (const { full } of this.near) box.union(full.boundingBox!);
    if (box.isEmpty()) box.setFromObject(group);
    box.getBoundingSphere(this.ball);
    group.updateWorldMatrix(true, true);
  }

  /** Retire les groupes vidés. */
  private sweep(o: THREE.Object3D, moving: readonly THREE.Object3D[]): void {
    for (const c of [...o.children]) {
      if (moving.includes(c)) continue;
      this.sweep(c, moving);
      if ((c as THREE.Group).isGroup && !c.children.length) c.removeFromParent();
    }
  }

  get size(): number {
    return this.near.length;
  }

  /** Prépare la forme légère et l'ombre d'un seul tenant ; à faire un ouvrage à la fois. */
  lighten(): void {
    if (this.ready || !tool) return;
    this.ready = true;
    for (const n of this.near) n.low = coarse(n.full);
    const solid = this.near.filter(({ mesh }) => !(mesh.material as THREE.Material).transparent);
    if (!solid.length) return;
    this.shade = new THREE.Mesh(silhouette(solid.map((n) => n.low)), solid[0].mesh.material);
    this.shade.castShadow = true;
    this.shade.layers.set(CAST);
    this.shade.userData.own = true;
    this.group.add(this.shade);
    for (const { mesh } of solid) mesh.castShadow = false;
    this.shade.updateMatrixWorld(true);
  }

  /** `far` : distance de l'œil au bord de l'ouvrage. `lost` : une colline le cache. */
  show(far: number, lost: boolean, casting: Casting | null): void {
    const light = far > LIGHT.at + (this.light ? -LIGHT.slack : LIGHT.slack);
    if (light !== this.light && this.ready) {
      this.light = light;
      for (const n of this.near) n.mesh.geometry = light ? n.low : n.full;
    }
    for (const { mesh, full } of this.near) mesh.visible = !lost && full.boundingSphere!.radius > far * SPECK;
    if (lost !== this.hidden) {
      this.hidden = lost;
      for (const m of this.others) m.visible = !lost;
    }
    if (this.shade && casting) {
      const { x, y, z } = spot.copy(this.ball.center).applyMatrix4(this.group.matrixWorld);
      this.shade.visible = casting.reaches(x, y, z, this.ball.radius);
    }
  }

  dispose(): void {
    for (const { full, low } of this.near) {
      full.dispose();
      if (low !== full) low.dispose();
    }
    this.shade?.geometry.dispose();
  }
}

/** Tous les ouvrages fondus d'une île. */
export class Packs {
  private readonly all = new Map<THREE.Group, { pack: Pack; lost: boolean }>();
  /** Bâtis ou refaits depuis la dernière image : encore en pièces, et ce qui y bouge. */
  private readonly loose = new Map<THREE.Group, readonly THREE.Object3D[]>();
  private readonly stood = new THREE.Vector3(Infinity, 0, 0);

  /** `moving` : ce qui tourne ou pivote reste à part. Rien n'est fait avant la prochaine image : un ouvrage peut être refait dix fois d'ici là. */
  add(group: THREE.Group, moving: readonly THREE.Object3D[] = []): void {
    this.loose.set(group, moving);
  }
  drop(group: THREE.Group): void {
    this.all.get(group)?.pack.dispose();
    this.all.delete(group);
    this.loose.delete(group);
  }

  /**
   * À chaque image : ce qui vient d'être bâti est fondu, le lointain allégé, ce qu'une colline cache n'est pas dessiné. La forme légère se
   * prépare un ouvrage à la fois, une fois l'image où il est né passée ; tous d'un coup si `every`, avant l'entrée en jeu.
   */
  show(eye: THREE.Vector3, relief: (x: number, z: number) => number, casting: Casting | null, every = false): void {
    const fresh = this.loose.size > 0, moved = fresh || this.stood.distanceToSquared(eye) > 1;
    for (const [group, moving] of this.loose) this.all.set(group, { pack: new Pack(group, moving), lost: false });
    this.loose.clear();
    if (moved) this.stood.copy(eye);
    let spare = every ? Infinity : fresh ? 0 : 1;
    for (const p of this.all.values()) {
      const { pack } = p, { radius } = pack.ball, { x, y, z } = spot.copy(pack.ball.center).applyMatrix4(pack.group.matrixWorld), far = Math.max(0, Math.hypot(x - eye.x, z - eye.z) - radius);
      if (!pack.ready && spare > 0) {
        pack.lighten();
        spare--;
      }
      if (moved) p.lost = far > 10 && hiddenByRelief(relief, eye, x, z, y + radius, radius);
      pack.show(far, p.lost, casting);
    }
  }
}
