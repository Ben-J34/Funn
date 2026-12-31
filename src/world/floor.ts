import * as THREE from 'three/webgpu';
import { CAST } from '../core/renderer';

/**
 * Le sol, découpé en tuiles : celles que l'on voit, chacune à sa finesse. Elles partagent les mêmes points, et la liste de leurs triangles
 * est recopiée à la suite quand elle change : un seul ordre de dessin pour tout le sol, un autre pour l'ombre qu'il porte.
 */

/** Plus bas, l'eau cache entièrement le fond : inutile de le dessiner. */
const ABYSS = -7.5;
/** Jupe sous les bords d'une tuile : cache les jours entre deux finesses voisines. */
const SKIRT = 1.2;
export const STRIDES = [1, 2, 4];
/** Demi-largeur de pas dans les bandes de finesse, pour ne pas hésiter entre deux. */
const HYSTERESIS = 2;

/** Triangles d'une tuile de `n` mailles, un sommet sur `stride`, avec sa jupe. */
function tileIndex(n: number, stride: number): Uint32Array {
  const out: number[] = [], at = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j < n; j += stride) {
    for (let i = 0; i < n; i += stride) {
      const a = at(i, j), b = at(i, j + stride), c = at(i + stride, j + stride), d = at(i + stride, j);
      out.push(a, b, d, b, c, d);
    }
  }
  const base = (n + 1) ** 2, edge = (side: number, k: number) => base + side * (n + 1) + k;
  for (let k = 0; k < n; k += stride) {
    const l = k + stride;
    const strips: [number, number, number, number][] = [
      [at(k, 0), at(l, 0), edge(0, k), edge(0, l)], [at(l, n), at(k, n), edge(1, l), edge(1, k)],
      [at(0, l), at(0, k), edge(2, l), edge(2, k)], [at(n, k), at(n, l), edge(3, k), edge(3, l)],
    ];
    for (const [a, b, c, d] of strips) out.push(a, b, c, b, d, c);
  }
  return new Uint32Array(out);
}

interface Tile { x: number; z: number; /** Altitude du point le plus haut. */ top: number; ball: THREE.Sphere; /** Premier de ses points. */ from: number; level: number; shown: boolean; reach: number }
interface Sheet { mesh: THREE.Mesh; index: THREE.BufferAttribute; stamp: number; list: Tile[] }

export class Floor {
  readonly tiles: Tile[] = [];
  readonly meshes: THREE.Mesh[];
  private readonly sheets: Sheet[];
  private readonly orders: Uint32Array[];
  readonly radius: number;

  /** `heights` et `normals` : relevé de l'île, `segments` mailles de côté ; `range` : distance où une tuile s'allège. */
  constructor(points: Float32Array, normals: Float32Array, segments: number, across: number, size: number, material: THREE.Material, private readonly range: number) {
    const n = segments / across, side = n + 1, wide = size / across, count = side * side + 4 * side, pos = new Float32Array(across * across * count * 3), nor = new Float32Array(pos.length);
    this.radius = wide * 0.71;
    this.orders = STRIDES.map((s) => tileIndex(n, s));
    let w = 0;
    for (let tz = 0; tz < across; tz++) for (let tx = 0; tx < across; tx++) {
      const from = w, box = new THREE.Box3(), point = new THREE.Vector3();
      const put = (i: number, j: number, drop: number) => {
        const k = ((tz * n + j) * (segments + 1) + tx * n + i) * 3;
        point.set(points[k], points[k + 1] - drop, points[k + 2]).toArray(pos, w);
        nor.set([normals[k], normals[k + 1], normals[k + 2]], w);
        if (!drop) box.expandByPoint(point);
        w += 3;
      };
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) put(i, j, 0);
      for (let k = 0; k < side; k++) put(k, 0, SKIRT);
      for (let k = 0; k < side; k++) put(k, n, SKIRT);
      for (let k = 0; k < side; k++) put(0, k, SKIRT);
      for (let k = 0; k < side; k++) put(n, k, SKIRT);
      if (box.max.y < ABYSS) {
        w = from;
        continue;
      }
      this.tiles.push({ x: (tx + 0.5) * wide - size / 2, z: (tz + 0.5) * wide - size / 2, top: box.max.y, ball: box.getBoundingSphere(new THREE.Sphere()), from: from / 3, level: 0, shown: true, reach: 0 });
    }
    const p = new THREE.BufferAttribute(pos.slice(0, w), 3), q = new THREE.BufferAttribute(nor.slice(0, w), 3);
    this.sheets = [false, true].map((cast) => {
      const geometry = new THREE.BufferGeometry(), index = new THREE.BufferAttribute(new Uint32Array(this.tiles.length * this.orders[0].length), 1).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
      geometry.setAttribute('position', p);
      geometry.setAttribute('normal', q);
      geometry.setIndex(index);
      geometry.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(geometry, material);
      // Le tri se fait avant, tuile par tuile.
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = !cast;
      mesh.castShadow = cast;
      // Le sol coûte cher par point : dessiné après les troncs, les pierres et les herbes, il n'est calculé que là où il se voit.
      if (cast) mesh.layers.set(CAST);
      else mesh.renderOrder = 1;
      return { mesh, index, stamp: -1, list: [] };
    });
    this.meshes = this.sheets.map((s) => s.mesh);
  }

  /** Finesse d'une tuile, d'où l'on est ; `hidden` : une colline la cache. */
  place(t: Tile, eye: { x: number; z: number }, hidden: boolean): void {
    t.reach = Math.max(0, Math.hypot(t.x - eye.x, t.z - eye.z) - this.radius);
    const wanted = (margin: number) => (t.reach < this.range + margin ? 0 : t.reach < this.range * 2 + margin ? 1 : 2), up = wanted(-HYSTERESIS), down = wanted(HYSTERESIS);
    t.level = t.level < down ? down : t.level > up ? up : t.level;
    t.shown = !hidden;
  }

  /** `seen` : dans le champ ? `casts` : son ombre y tombe-t-elle ? Sans l'un ou l'autre, tout passe. */
  gather(seen: ((ball: THREE.Sphere) => boolean) | null, casts: ((ball: THREE.Sphere) => boolean) | null): void {
    const [main, shade] = this.sheets;
    for (const s of this.sheets) s.list.length = 0;
    for (const t of this.tiles) {
      if (!t.shown) continue;
      if (!seen || seen(t.ball)) main.list.push(t);
      if (!casts || casts(t.ball)) shade.list.push(t);
    }
    for (const s of this.sheets) {
      let stamp = 7;
      for (const t of s.list) stamp = (stamp * 31 + t.from * 3 + t.level + 1) % 9007199;
      if (stamp === s.stamp) continue;
      s.stamp = stamp;
      // Du plus proche au plus lointain : ce qui est derrière une crête n'est pas calculé pour rien.
      s.list.sort((a, b) => a.reach - b.reach);
      const to = s.index.array as Uint32Array;
      let n = 0;
      for (const t of s.list) for (const i of this.orders[t.level]) to[n++] = i + t.from;
      s.index.clearUpdateRanges();
      if (n) s.index.addUpdateRange(0, n);
      s.index.needsUpdate = true;
      s.mesh.geometry.setDrawRange(0, n);
      s.mesh.visible = n > 0;
    }
  }
}
