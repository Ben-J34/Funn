import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Good } from '../survival/barter';
import { lot, type Happening } from '../survival/events';
import type { Items } from './items';
import { woodMaterial } from './materials';
import { heightAt, shoreZ } from './terrain';
import type { Textures } from './textures';
import { seaAt } from './tide';

/** La natte de passage : trois choses posées sur la plage ; au large, une pirogue, et quelqu'un sous une couverture, qui regarde. */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Coque creusée dans un tronc, le long de x : une tranche en U, plus étroite et plus haute aux bouts. */
function hull(): THREE.BufferGeometry {
  const L = 28, K = 14, at: number[] = [], index: number[] = [];
  for (const skin of [0, 1]) for (let i = 0; i <= L; i++) for (let k = 0; k <= K; k++) {
    const t = (i / L) * 2 - 1, a = (k / K - 0.5) * 3.0, wide = 0.34 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 3.2)) + 0.012, thin = 1 - 0.13 * skin;
    at.push(t * 2.5, 0.36 + 0.3 * Math.abs(t) ** 3 - Math.cos(a) * (0.42 - 0.12 * t * t) * thin, Math.sin(a) * wide * thin);
  }
  const row = K + 1, sheet = (L + 1) * row;
  for (const s of [0, 1]) for (let i = 0; i < L; i++) for (let k = 0; k < K; k++) {
    const a = s * sheet + i * row + k, b = a + row;
    index.push(...(s ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]));
  }
  // Le bord joint les deux peaux.
  for (let i = 0; i < L; i++) for (const k of [0, K]) {
    const a = i * row + k, b = a + row;
    index.push(...(k ? [a, a + sheet, b, b, a + sheet, b + sheet] : [a, b, a + sheet, b, b + sheet, a + sheet]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap((_, i) => (i % 3 ? [] : [at[i] * 0.4, at[i + 2]])), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number) => new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 6, r, 7);
const CANOE = mergeGeometries([hull(), ...[-0.9, 0.9].map((x) => pole(v(x, 0.42, -0.3), v(x, 0.34, 1.5), 0.028)), new THREE.CapsuleGeometry(0.09, 2.6, 4, 9).rotateZ(Math.PI / 2).translate(0, 0.16, 1.5)]);
/** Assis, la couverture sur la tête : on ne voit pas de visage, et c'est voulu. */
const SITTER = (() => {
  const line = [[0.36, 0], [0.34, 0.12], [0.27, 0.3], [0.235, 0.46], [0.2, 0.55], [0.125, 0.63], [0.135, 0.72], [0.12, 0.82], [0.06, 0.875], [0, 0.885]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(line).getPoints(26), 22), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), fold = 1 + (0.07 * Math.sin(a * 7 + y * 3) + 0.04 * Math.sin(a * 13)) * Math.max(0, 1 - y / 0.75);
    p.setXYZ(i, x * fold * 0.86 + y * y * 0.07, y, z * fold);
  }
  g.computeVertexNormals();
  return g.translate(-0.35, 0.18, 0);
})();
const MAT = (() => {
  const g = new THREE.BoxGeometry(1.9, 0.022, 1.05, 24, 1, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.012 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 3) * Math.sin(p.getZ(i) * 5 + 1) + 0.02);
  g.computeVertexNormals();
  return g;
})();
/** Bandes tissées et franges : on voit de loin que quelqu'un l'a faite. */
const BANDS = (() => {
  const parts: THREE.BufferGeometry[] = [], wave = (x: number, z: number) => 0.012 * Math.sin(x * 7 + z * 3) * Math.sin(z * 5 + 1) + 0.034;
  const strip = (x: number, w: number, l: number, z = 0) => {
    const g = new THREE.PlaneGeometry(w, l, 1, 14).rotateX(-Math.PI / 2).translate(x, 0, z), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, wave(p.getX(i), p.getZ(i)));
    parts.push(g);
  };
  for (const s of [-1, 1]) {
    strip(s * 0.86, 0.05, 1.04);
    strip(s * 0.77, 0.02, 1.04);
    strip(s * 0.3, 0.018, 1.04);
    for (let i = 0; i < 24; i++) parts.push(new THREE.BoxGeometry(0.11, 0.008, 0.012).rotateY(0.16 * Math.sin(i * 5.3)).translate(s * 1.0, 0.018, -0.5 + i * 0.0435));
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
})();
/** Au plus près où la pirogue laisse venir, en mètres. */
const SHY = 13;
const STRAW = { tint: new THREE.Vector3(1.12, 1.0, 0.76), glow: new THREE.Vector3() }, WOOL = { tint: new THREE.Vector3(0.62, 0.36, 0.3), glow: new THREE.Vector3() };

export class Stall {
  private readonly mat = new THREE.Group();
  private readonly canoe = new THREE.Group();
  private readonly shelf: THREE.Object3D[] = [];
  private from: Happening | null = null;
  private at = { x: 0, z: 0 };
  private berth = { x: 0, z: 0 };
  private back = 0;
  goods: (Good | null)[] = [];

  constructor(tex: Textures, private readonly items: Items) {
    const cloth = items.looks.toile.mat, make = (g: THREE.BufferGeometry, m: THREE.Material, kin?: typeof STRAW) => {
      const o = new THREE.Mesh(g, m);
      if (kin) o.userData.kin = kin;
      o.castShadow = o.receiveShadow = true;
      return o;
    };
    this.mat.add(make(MAT, cloth, STRAW), make(BANDS, cloth, WOOL));
    this.canoe.add(make(CANOE, woodMaterial(tex, 0x4a3524, 0.5)), make(SITTER, cloth, WOOL));
  }
  get shy(): THREE.Object3D[] {
    return [this.mat, this.canoe];
  }
  /** Emprise de la natte, pour l'ombre de contact et le ménage alentour. */
  get place(): { x: number; z: number } | null {
    return this.mat.visible ? this.at : null;
  }

  /** `spread` : où dérouler la natte ; sans place, personne ne vient. */
  open(h: Happening, spread: [number, number], goods: (Good | null)[]): void {
    this.from = h;
    this.at = { x: spread[0], z: spread[1] };
    let z = shoreZ(spread[0]);
    for (let i = 0; i < 200 && heightAt(spread[0], z) > -1.25; i++) z += 0.25;
    this.berth = { x: spread[0] + (lot(h, 81) - 0.5) * 10, z: Math.max(z + 5, spread[1] + 17) };
    this.goods = goods;
    const y = heightAt(...spread), e = 0.5, n = NORMAL.set(heightAt(spread[0] - e, spread[1]) - heightAt(spread[0] + e, spread[1]), 2 * e, heightAt(spread[0], spread[1] - e) - heightAt(spread[0], spread[1] + e)).normalize();
    this.mat.position.set(spread[0], y, spread[1]);
    this.mat.quaternion.setFromUnitVectors(UP, n).multiply(TURN.setFromAxisAngle(UP, (lot(h, 82) - 0.5) * 0.7));
    this.mat.remove(...this.shelf.splice(0));
    for (const [i, g] of goods.entries()) {
      const o = g ? this.items.mesh(g.matter) : new THREE.Group();
      if (g) {
        const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
        o.scale.multiplyScalar(Math.min(1.5, 0.58 / Math.max(size.x, size.z, 0.01)));
        o.traverse((c) => (c.castShadow = true));
      }
      o.position.set((i - 1) * 0.6, 0.035, 0);
      o.rotation.y = lot(h, 84 + i) * 1.2 - 0.6;
      this.shelf.push(o);
      this.mat.add(o);
    }
  }
  get current(): Happening | null {
    return this.from;
  }

  /** Ce qui a changé de mains quitte la natte. */
  take(i: number): void {
    this.goods[i] = null;
    this.shelf[i].visible = false;
  }

  update(dt: number, clock: number, days: number, eye: THREE.Vector3, forward: THREE.Vector3): void {
    const h = this.from;
    if (!h) {
      this.mat.visible = this.canoe.visible = false;
      return;
    }
    // La natte apparaît et disparaît quand on ne la regarde pas ; passé un moment, tant pis.
    const x = this.at.x - eye.x, z = this.at.z - eye.z, d = Math.hypot(x, z), seen = d < 40 && (x * forward.x + z * forward.z) / (d || 1) > 0.35, gone = days > h.to;
    if (this.mat.visible === gone && !seen) this.mat.visible = !gone;
    if (!gone && days > h.from) this.mat.visible = true;
    // La pirogue vient du large, et y retourne ; elle recule si l'on nage vers elle.
    const come = Math.min(1, Math.max(0, (days - h.omen) / (h.from - h.omen))), leave = Math.max(0, (days - h.to) / 0.05), near = Math.hypot(this.berth.x - eye.x, this.berth.z + this.back - eye.z);
    this.back = Math.max(0, this.back + dt * (near < SHY ? 1.8 : -0.4));
    const off = 46 * (1 - come) ** 1.4 + 60 * leave ** 1.3 + this.back, px = this.berth.x + 0.35 * off, pz = this.berth.z + off, sea = seaAt(px, pz), t = clock;
    this.canoe.visible = leave < 1.2;
    this.canoe.position.set(px, sea + 0.13 * Math.sin(t * 0.85 + 1) - 0.12, pz);
    this.canoe.rotation.set(0.07 * Math.sin(t * 0.8), 0.5 + 0.12 * Math.sin(t * 0.13) + Math.min(1, leave * 6) * 1.4, 0.05 * Math.sin(t * 0.67 + 2));
    if (leave >= 1.2 && !this.mat.visible) this.from = null;
  }

  /** Ce que l'on regarde sur la natte. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): number {
    if (!this.mat.visible || !this.from || Math.hypot(this.at.x - eye.x, this.at.z - eye.z) > 2.7) return -1;
    let best = -1, top = 0.86;
    for (const [i, o] of this.shelf.entries()) {
      if (!this.goods[i]) continue;
      const to = o.getWorldPosition(SPOT).sub(eye).normalize().dot(forward);
      if (to > top) [best, top] = [i, to];
    }
    return best;
  }
}
const UP = v(0, 1, 0), NORMAL = v(0, 1, 0), SPOT = v(0, 0, 0), TURN = new THREE.Quaternion();
