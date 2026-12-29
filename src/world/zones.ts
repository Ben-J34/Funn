import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Fn, attribute, cos, cross, float, fract, mix, normalLocal, positionGeometry, sin, smoothstep, vec3 } from 'three/tsl';
import { lean } from '../core/lean';
import type { Quality } from '../core/quality';
import { fbm, rng, smoothstep as ease } from '../core/noise';
import { DETAIL, leafShade } from '../core/renderer';
import { KIND, trodden, unpackSpot, walker, type Crop } from './crop';
import { ink, manner } from './drawn';
import { Herd } from './herd';
import { Sculpt, foliageMaterial } from './foliage';
import { grassy } from './year';
import { HERB, bladeCrop, herbCrop, litterCrop } from './herbs';
import { filtered, throughLight, toView, windSway } from './materials';
import { isle } from './isle';
import { through } from './painted';
import { hiddenByRelief } from './sight';
import { WORLD_SIZE, beachMask, heightAt, jungle } from './terrain';
import type { Textures } from './textures';
import type { Casting } from './sunshade';
import type { N } from './tsl';

/**
 * L'île découpée en zones : seules celles que l'on voit sont dessinées, et la végétation d'une zone
 * n'est semée qu'à l'approche du joueur. Même zone, même graine : on retrouve chaque touffe à sa place.
 */

const TILES = Math.round(WORLD_SIZE / 30);
/** Plus bas, l'eau cache entièrement le fond : inutile de le dessiner. */
const ABYSS = -7.5;
/** Jupe sous les bords d'une tuile : cache les jours entre deux finesses voisines. */
const SKIRT = 1.2;
const STRIDES = [1, 2, 4];

const CELL = 10;
const CELLS = 2 * Math.ceil((isle.reach + 6) / 10);
/** Images pour refaire le tour des zones après un pas, et essais de semis par image. */
const ROUND = 6, SOWN = 260;
/** Demi-largeur de pas dans les bandes de finesse, pour ne pas hésiter entre deux. */
const HYSTERESIS = 2;

/** Relevé du sol : interpolation du maillage dessiné, bien moins chère que `heightAt`. */
export class Ground {
  constructor(readonly heights: Float32Array, readonly segments: number) {}

  at(x: number, z: number): number {
    const n = this.segments, u = (x / WORLD_SIZE + 0.5) * n, v = (z / WORLD_SIZE + 0.5) * n;
    const i = Math.max(0, Math.min(n - 1, Math.floor(u))), j = Math.max(0, Math.min(n - 1, Math.floor(v)));
    const fx = u - i, fz = v - j, h = this.heights, k = j * (n + 1) + i;
    // Même diagonale que les triangles : l'herbe touche le sol qu'on voit.
    return fx + fz < 1
      ? h[k] + (h[k + 1] - h[k]) * fx + (h[k + n + 1] - h[k]) * fz
      : h[k + n + 2] + (h[k + n + 1] - h[k + n + 2]) * (1 - fx) + (h[k + 1] - h[k + n + 2]) * (1 - fz);
  }

  slope(x: number, z: number): number {
    const e = 0.6;
    return Math.hypot(this.at(x + e, z) - this.at(x - e, z), this.at(x, z + e) - this.at(x, z - e)) / (2 * e);
  }
}

/** Sol entier d'un seul tenant : sert aux collisions, et de source aux tuiles dessinées. */
export function groundMesh(ground: Ground): THREE.Mesh {
  const { segments, heights } = ground;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heights[i]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** Triangles d'une tuile de `n` mailles, un sommet sur `stride`, avec sa jupe. */
function tileIndex(n: number, stride: number): THREE.BufferAttribute {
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
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}

/** Objet du décor qui change de finesse avec la distance. */
interface Staged { mesh: THREE.Mesh; levels: THREE.BufferGeometry[]; x: number; z: number; radius: number; range: number; level: number; /** Altitude du point le plus haut. */ top: number; /** Au-delà, il n'est plus dessiné. */ reach?: number; /** Ce qui le dessine avec ses semblables, à chaque finesse. */ herds?: Herd[]; /** À montrer, d'où l'on est. */ shown?: boolean; bundle?: Bundle; /** Assez proche pour porter une ombre ; absent : il en porte toujours. */ casts?: boolean }
/** Rochers d'un même secteur : de loin, un seul maillage les remplace tous. */
interface Bundle { mesh: THREE.Mesh; x: number; z: number; radius: number; top: number; far: boolean; all: Staged[] }
const SECTOR = 48;

function tiles(full: THREE.Mesh, segments: number, material: THREE.Material, range: number): Staged[] {
  const n = segments / TILES, side = n + 1, size = WORLD_SIZE / TILES;
  const indices = STRIDES.map((s) => tileIndex(n, s));
  const src = full.geometry.attributes.position.array as Float32Array, srcN = full.geometry.attributes.normal.array as Float32Array;
  const out: Staged[] = [];
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const count = side * side + 4 * side, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
      let top = -Infinity, w = 0;
      const put = (i: number, j: number, drop: number) => {
        const k = ((tz * n + j) * (segments + 1) + tx * n + i) * 3;
        pos.set([src[k], src[k + 1] - drop, src[k + 2]], w);
        nor.set([srcN[k], srcN[k + 1], srcN[k + 2]], w);
        top = Math.max(top, src[k + 1]);
        w += 3;
      };
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) put(i, j, 0);
      for (let k = 0; k < side; k++) put(k, 0, SKIRT);
      for (let k = 0; k < side; k++) put(k, n, SKIRT);
      for (let k = 0; k < side; k++) put(0, k, SKIRT);
      for (let k = 0; k < side; k++) put(n, k, SKIRT);
      if (top < ABYSS) continue;
      const p = new THREE.BufferAttribute(pos, 3), q = new THREE.BufferAttribute(nor, 3);
      const levels = indices.map((index) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', p);
        g.setAttribute('normal', q);
        g.setIndex(index);
        return g;
      });
      levels[0].computeBoundingSphere();
      for (const g of levels) g.boundingSphere = levels[0].boundingSphere;
      const mesh = new THREE.Mesh(levels[0], material);
      mesh.receiveShadow = mesh.castShadow = true;
      out.push({ mesh, levels, x: (tx + 0.5) * size - WORLD_SIZE / 2, z: (tz + 0.5) * size - WORLD_SIZE / 2, radius: size * 0.71, range, level: 0, top });
    }
  }
  return out;
}

/** Un carré semé. `spots` : place, puis taille et rang de chaque touffe ; `reach` : distance au joueur ; `count` : ce qu'il en reste à cette distance. */
interface Patch { crop: Crop; field: Field; x: number; z: number; total: number; count: number; ball: THREE.Sphere; /** Altitude du sommet des plantes. */ top: number; seed: number; sown: boolean; reach: number; /** À montrer, d'où l'on est. */ shown: boolean; /** Assez proche pour que son ombre se voie. */ near: boolean; spots: Float32Array | null; /** Touffes d'avant les constructions. */ full?: Float32Array; /** Semis en cours. */ work?: { rand: () => number; i: number; spots: number[]; low: number; high: number } }

/** Marge autour du champ : on tourne un peu la tête sans rien avoir à renvoyer à la carte graphique. */
const AHEAD = 3;

/**
 * Tout ce qui se sème d'une même plante, en un seul ordre de dessin : les carrés visibles sont recopiés à la suite dans un même tableau,
 * du plus proche au plus lointain, et seulement quand leur liste change. Une plante qui porte une ombre en a un second, pour les carrés proches.
 */
class Field {
  readonly patches: Patch[] = [];
  private readonly sets: { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; spot: THREE.InstancedBufferAttribute; stamp: number; list: Patch[] }[];
  /** Un carré a changé : la liste est la même, pas son contenu. */
  dirty = true;

  constructor(readonly crop: Crop, group: THREE.Group) {
    this.sets = (crop.shadow ? [false, true] : [false]).map((cast) => {
      const geometry = new THREE.InstancedBufferGeometry(), mesh = new THREE.Mesh(geometry, crop.material), spot = room(256);
      geometry.index = crop.geometry.index;
      for (const [name, a] of Object.entries(crop.geometry.attributes)) geometry.setAttribute(name, a);
      geometry.setAttribute('spot', spot);
      geometry.instanceCount = 0;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = cast;
      mesh.layers.set(DETAIL);
      group.add(mesh);
      return { mesh, geometry, spot, stamp: -1, list: [] };
    });
  }

  /** `seen` : vrai pour un carré dans le champ. Sans caméra, tout passe, même vide : les matières se préparent. */
  gather(seen: ((ball: THREE.Sphere) => boolean) | null, casting?: Casting): void {
    for (const s of this.sets) s.list.length = 0;
    for (const p of this.patches) {
      if (!p.shown || !p.count) continue;
      const casts = this.sets.length > 1 && p.near && (!casting || casting.reaches(p.ball.center.x, p.ball.center.y, p.ball.center.z, p.ball.radius));
      if (casts) this.sets[1].list.push(p);
      else if (!seen || seen(p.ball)) this.sets[0].list.push(p);
    }
    for (const s of this.sets) {
      let n = 0, stamp = 7;
      for (const p of s.list) {
        n += p.count;
        stamp = (stamp * 31 + p.seed + p.count) % 1000003;
      }
      s.mesh.visible = n > 0 || !seen;
      s.geometry.instanceCount = n;
      if (stamp === s.stamp && !this.dirty) continue;
      s.stamp = stamp;
      if (s.spot.count < n) {
        s.geometry.dispose();
        s.geometry.setAttribute('spot', (s.spot = room(Math.ceil(n * 1.4))));
      }
      let at = 0;
      for (const p of s.list) {
        s.spot.array.set(p.spots!.subarray(0, p.count * 4), at);
        at += p.count * 4;
      }
      s.spot.clearUpdateRanges();
      if (at) s.spot.addUpdateRange(0, at);
      s.spot.needsUpdate = true;
    }
    this.dirty = false;
  }
}
const room = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;

/** Sol dégagé par une construction. */
export interface Bare { x: number; z: number; radius: number }

/** Buissons bas et drus au pied des falaises et sur les replats : verts, ou bruyère aux pointes fanées. */
function shrubCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const rand = rng(51), pos: number[] = [], nor: number[] = [], tint: number[] = [], index: number[] = [];
  const STEMS = q.smallShadows ? 17 : 10, LEAVES = q.smallShadows ? 20 : 11;
  const quad = (at: THREE.Vector3, along: THREE.Vector3, across: THREE.Vector3, long: number, wide: number, tone: number) => {
    const base = pos.length / 3;
    for (const [l, w] of [[0, 0.35], [0, -0.35], [0.55, 1], [0.55, -1], [1, 0.1], [1, -0.1]]) {
      const p = at.clone().addScaledVector(along, long * l).addScaledVector(across, wide * w);
      pos.push(p.x, p.y, p.z);
      // Volume d'ensemble : chaque feuille est éclairée comme la boule qu'elle compose.
      const n = p.clone().sub(new THREE.Vector3(0, 0.12, 0)).normalize();
      nor.push(n.x, n.y, n.z);
      tint.push(tone, l);
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
  };
  for (let s = 0; s < STEMS; s++) {
    const a = s * 2.4 + rand(), lean = 0.25 + rand() * 0.75, len = 0.42 + rand() * 0.24;
    const dir = new THREE.Vector3(Math.cos(a) * lean, 1.05 - lean * 0.45, Math.sin(a) * lean).normalize(), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    quad(new THREE.Vector3(), dir, side, len, 0.006, 0);
    for (let i = 0; i < LEAVES; i++) {
      const t = 0.25 + (0.75 * (i + rand())) / LEAVES, turn = i * 2.4 + rand();
      const out = side.clone().multiplyScalar(Math.cos(turn)).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sin(turn)));
      const along = dir.clone().multiplyScalar(0.8).add(out).normalize();
      quad(dir.clone().multiplyScalar(len * t), along, new THREE.Vector3().crossVectors(along, dir).normalize(), 0.045 + rand() * 0.035, 0.008 + rand() * 0.007, 0.25 + 0.75 * t);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('leafTone', new THREE.Float32BufferAttribute(tint, 2));
  geometry.setIndex(index);

  const range = q.detailRange * 1.25, material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9, specularIntensity: 0.15 });
  const spot: N = attribute('spot', 'vec4'), leaf: N = attribute('leafTone', 'vec2');
  const kind: N = smoothstep(0.52, 0.6, fract(spot.x.mul(3.7).add(spot.z.mul(1.9)))).toVertexStage();
  const tipped: N = smoothstep(0.72, 1, leaf.x);
  const green: N = mix(vec3(0.04, 0.05, 0.02), vec3(0.13, 0.16, 0.062), leaf.x), heath: N = mix(vec3(0.05, 0.045, 0.022), mix(vec3(0.12, 0.115, 0.055), vec3(0.24, 0.13, 0.16), tipped), leaf.x);
  const plain: N = tex.paint ? mix(ink('#177a50'), mix(ink('#8ccc48'), ink('#b9d84c'), kind), leaf.x).mul(leaf.y.mul(0.2).add(0.88)) : mix(green, heath, kind).mul(leaf.y.mul(0.35).add(0.75));
  const tone: N = mix(plain, grassy(plain, fract(spot.x.mul(5.1).add(spot.z.mul(2.3))).toVertexStage(), leaf.x), 0.7).toVar();
  material.colorNode = tone;
  const spun = (v: N, turn: N): N => vec3(v.x.mul(cos(turn)).add(v.z.mul(sin(turn))), v.y, v.z.mul(cos(turn)).sub(v.x.mul(sin(turn))));
  const turnOf: N = fract(spot.x.mul(12.9).add(spot.z.mul(78.2))).mul(6.283);
  material.normalNode = toView((spun(attribute('normal', 'vec3'), turnOf).add(vec3(0, 0.35, 0)) as N).toVertexStage().normalize());
  if (tex.paint) manner(material, 'feuille');
  material.emissiveNode = tex.paint ? through(tone, leaf.x.mul(0.4)) : throughLight(tone, leaf.x).mul(0.6).add(tone.mul(filtered));
  material.positionNode = Fn(() => {
    const { at, size, turn, thin } = unpackSpot(range);
    const local: N = spun(positionGeometry, turn).mul(vec3(thin.mul(0.25).add(0.75), 1, thin.mul(0.25).add(0.75))).mul(size).toVar();
    const lever: N = (positionGeometry as N).y.div(0.6).max(0).toVar();
    local.addAssign(windSway(lever.mul(lever), 0.05, turn, at));
    return at.add(local);
  })() as N;
  return {
    geometry, material, tries: Math.round(q.shrubs * CELL * CELL), range, shadow: q.smallShadows, sink: 0.04,
    sow(x, z, r) {
      const h = ground.at(x, z);
      if (h < 2 || h > 15 || ground.slope(x, z) > 0.75) return 0;
      if (jungle(x, z, h) > 0.35) return 0;
      const grove = fbm(x * 0.09, z * 0.09, 63, 3);
      return grove < 0.02 + r() * 0.2 ? 0 : 0.75 + r() * 1.05;
    },
  };
}

/** Sous-bois de la jungle : rosettes de fougères, touffes de grandes feuilles, jeunes arbres aux rameaux étagés. */
type Under = 'fougere' | 'feuille' | 'pousse';
/** Part de chacun, taille (la plus petite, puis ce que le hasard ajoute), et pente la plus forte. */
const UNDER: Record<Under, { share: number; size: [number, number]; steep: number; seed: number }> = {
  fougere: { share: 1, size: [0.55, 0.85], steep: 1.15, seed: 66 },
  feuille: { share: 0.3, size: [0.55, 0.85], steep: 0.7, seed: 77 },
  pousse: { share: 0.42, size: [0.55, 1.25], steep: 0.85, seed: 88 },
};

function undergrowth(q: Quality, ground: Ground, tex: Textures, plant: Under): Crop {
  const { share, size: [least, more], steep, seed } = UNDER[plant], broad = plant === 'feuille', young = plant === 'pousse';
  const rand = rng(seed), s = new Sculpt(new THREE.Vector3(0, young ? 0.2 : -0.25, 0)), rich = q.smallShadows, many = broad ? (rich ? 9 : 6) : young ? (rich ? 13 : 8) : rich ? 11 : 7;
  // Une tige grêle, un peu tordue, et des rameaux presque à plat, de plus en plus courts vers le haut.
  const stem = (t: number) => new THREE.Vector3(0.07 * Math.sin(t * 3.1), 1.25 * t, 0.05 * Math.sin(t * 4.3));
  if (young) s.tube(Array.from({ length: rich ? 5 : 3 }, (_, i) => stem(i / (rich ? 4 : 2))), (t) => 0.011 - 0.008 * t, 3, 0.4, (t) => t * t * 0.35, 0.7);
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996, inner = i / many, out = (up: number) => new THREE.Vector3(Math.cos(a), up, Math.sin(a));
    if (young) {
      const t = 0.24 + 0.76 * ((i + 0.5) / many), long = (0.52 - 0.27 * t) * (0.85 + rand() * 0.35);
      s.frond({ at: stem(t), dir: out(0.18 + 0.75 * t * t + rand() * 0.2), long, wide: long * 0.92, cell: 'bouquet', steps: 2, droop: 0.55, fold: 0.22, shade: [0.5 + 0.2 * t, 0.8 + 0.2 * t], flex: [t * t * 0.35, 0.3 + t * 0.5], roll: (rand() - 0.5) * 0.5 });
    } else if (broad) {
      // Le limbe pend au bout d'une longue tige.
      const tall = 0.3 + 0.42 * inner + rand() * 0.14, tip = out(0).multiplyScalar(0.3 - 0.12 * inner).setY(tall);
      s.tube([new THREE.Vector3(), tip.clone().multiply(new THREE.Vector3(0.45, 0.6, 0.45)), tip], () => 0.009, 3, 0.35, (t) => t * 0.2, 0.55);
      s.frond({ at: tip, dir: out(0.55), long: 0.5 + rand() * 0.16, wide: 0.36 + rand() * 0.08, cell: 'feuille', steps: rich ? 5 : 3, droop: 1.35, fold: 0.34, arch: rich, shade: [0.6, 1], flex: [0.2, 0.7] });
    } else {
      s.frond({ at: out(0).multiplyScalar(0.03), dir: out(0.65 + 1.1 * inner), long: 0.95 + rand() * 0.25, wide: 0.5, cell: 'fronde', steps: rich ? 5 : 3, droop: 1.5, fold: 0.38, arch: rich, roll: (rand() - 0.5) * 0.5, shade: [0.32, 1], flex: [0, 0.6], dry: i === 0 ? 0.8 : 0 });
    }
  }
  const range = q.detailRange * 1.1, spot: N = attribute('spot', 'vec4'), turnOf: N = fract(spot.x.mul(12.9).add(spot.z.mul(78.2))).mul(6.283);
  const spun = (v: N, turn: N): N => vec3(v.x.mul(cos(turn)).add(v.z.mul(sin(turn))), v.y, v.z.mul(cos(turn)).sub(v.x.mul(sin(turn))));
  const material = foliageMaterial(tex, fract(spot.x.mul(3.7).add(spot.z.mul(1.9))), spun(attribute('normal', 'vec3'), turnOf));
  material.contextNode = leafShade(q);
  material.positionNode = Fn(() => {
    const { at, size, turn, thin } = unpackSpot(range), wide: N = thin.mul(0.3).add(0.7);
    // L'une se dresse, l'autre s'étale : deux pieds voisins n'ont pas la même allure.
    const poise: N = young ? float(0.5) : fract(spot.x.mul(9.7).add(spot.z.mul(4.3))), flat: N = wide.mul(poise.mul(-0.42).add(1.18));
    const local: N = spun(positionGeometry, turn).mul(vec3(flat, poise.mul(0.75).add(0.7), flat)).mul(size).toVar(), lever: N = (attribute('limb', 'vec4') as N).x;
    local.addAssign(windSway(lever, 0.05, turn, at));
    // Les tiges s'écartent devant le marcheur.
    const off: N = at.add(local).sub(walker), d: N = off.xz.length().max(0.05).toVar();
    const press: N = smoothstep(0.7, 0.1, d).mul(smoothstep(1.4, 0.5, off.y.abs())).mul(local.y.max(0).min(0.6)).toVar();
    local.addAssign(vec3(off.x.div(d).mul(press).mul(0.5), press.mul(-0.5), off.z.div(d).mul(press).mul(0.5)));
    local.y.mulAssign(trodden(at, 0.95).mul(-0.62).add(1));
    return at.add(local);
  })() as N;
  return {
    geometry: s.build(), material, tries: Math.round(q.ferns * share * CELL * CELL), range, shadow: q.smallShadows, sink: 0.03,
    sow(x, z, r) {
      const h = ground.at(x, z), dense = jungle(x, z, h);
      if (dense < 0.1 || ground.slope(x, z) > steep) return 0;
      // Chacune par taches : elles se mêlent sans se confondre.
      const patch = fbm(x * 0.12, z * (young ? 0.15 : 0.12), young ? 91 : 88, 2) * (broad ? -1 : 1) + 0.28;
      return r() > dense * (patch * 1.9) ? 0 : least + r() * more;
    },
  };
}

/** Galets : rares sur le sable fin, serrés en cordon vers le haut de la plage. */
function pebbleCrop(q: Quality, ground: Ground, geometry: THREE.BufferGeometry, material: THREE.MeshStandardNodeMaterial): Crop {
  material.positionNode = Fn(() => {
    const { at, size, turn } = unpackSpot(q.detailRange * 0.7);
    const axis: N = vec3(sin(turn.mul(3)), cos(turn.mul(5)), sin(turn.mul(7)).add(0.2)).normalize().toVar();
    const c: N = cos(turn), s: N = sin(turn);
    const spin = (v: N): N => v.mul(c).add(cross(axis, v).mul(s)).add(axis.mul(axis.dot(v)).mul(float(1).sub(c)));
    (normalLocal as N).assign(spin(normalLocal));
    return at.add(spin((positionGeometry as N).mul(vec3(1.3, 0.75, 1))).mul(size));
  })() as N;
  return {
    geometry, material, tries: Math.round(q.pebbles * CELL * CELL), range: q.detailRange * 0.7, shadow: q.smallShadows, sink: -0.2,
    sow(x, z, r) {
      const h = ground.at(x, z);
      // Dans les terres, des cailloux affleurent par plaques là où l'herbe manque.
      if (beachMask(x, z) < 0.35) return h < 0.8 || jungle(x, z, h) > 0.3 || ground.slope(x, z) > 0.9 || fbm(x * 0.12, z * 0.12, 96, 3) < 0.1 + r() * 0.3 ? 0 : 0.02 + r() ** 4 * 0.12;
      if (h < -0.6 || h > 2.6 || r() > 0.25 + 0.75 * ease(-0.2, 1.7, h)) return 0;
      return fbm(x * 0.16, z * 0.16, 21, 3) < r() * 0.5 - 0.05 ? 0 : 0.018 + r() ** 5 * 0.13;
    },
  };
}

export class Zones {
  readonly group = new THREE.Group();
  private readonly staged: Staged[];
  private readonly fields: Field[];
  private readonly patches: Patch[] = [];
  /** Blocs de même forme, réunis. */
  private readonly herds = new Map<THREE.BufferGeometry, Herd>();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private bare: readonly Bare[] = [];

  private readonly bundles: Bundle[] = [];
  /** Distance où un secteur de rochers ne forme plus qu'un maillage. */
  private away = Infinity;

  constructor(q: Quality, private readonly ground: Ground, full: THREE.Mesh, soil: THREE.Material, pebble: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardNodeMaterial }, tex: Textures) {
    // Le sol a peu de triangles : on ne l'allège que là où une crête qui bouge ne se voit plus.
    this.staged = tiles(full, ground.segments, soil, q.lodRange * 2.6);
    for (const s of this.staged) {
      // Le sol coûte cher par point : dessiné après les troncs, les pierres et les herbes, il n'est calculé que là où il se voit.
      s.mesh.renderOrder = 1;
      this.group.add(s.mesh);
    }
    const herbs = herbCrop(q, ground, tex);
    if (tex.paint) {
      // Le gazon est fait de vrais brins (`bladeCrop`) : ces images ne portent plus que le reste.
      const { sow } = herbs;
      herbs.sow = (x, z, r) => { const code = sow(x, z, r), kind = Math.floor(code / KIND); return kind === HERB.gazon || kind === HERB.folle || kind === HERB.jonc ? 0 : code; };
    }
    const crops = [shrubCrop(q, ground, tex), pebbleCrop(q, ground, pebble.geometry, pebble.material), undergrowth(q, ground, tex, 'fougere'), undergrowth(q, ground, tex, 'feuille'), undergrowth(q, ground, tex, 'pousse'), herbs, litterCrop(q, ground, tex), ...(tex.paint ? [bladeCrop(q, ground, tex)] : [])];
    this.fields = crops.map((crop) => new Field(crop, this.group));
    for (let j = 0; j < CELLS; j++) {
      for (let i = 0; i < CELLS; i++) {
        const x = (i - CELLS / 2 + 0.5) * CELL, z = (j - CELLS / 2 + 0.5) * CELL;
        // Zone entièrement noyée : rien à y semer.
        if (![[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([a, b]) => heightAt(x + a * CELL * 0.5, z + b * CELL * 0.5) > -1)) continue;
        crops.forEach((crop, k) => this.patches.push({ crop, field: this.fields[k], x, z, total: 0, count: 0, ball: new THREE.Sphere(), top: 0, sown: false, reach: 1e9, shown: false, near: false, spots: null, seed: 7919 * (j * CELLS + i) + k * 104729 + 3 }));
      }
    }
  }

  /** Confie un rocher isolé : il s'allège avec la distance, d'autant plus tard qu'il est gros. */
  addStaged(mesh: THREE.Mesh, levels: THREE.BufferGeometry[], radius: number, range: number, reach?: number): void {
    mesh.matrixAutoUpdate = false;
    this.staged.push({ mesh, levels, x: mesh.position.x, z: mesh.position.z, radius, range, level: 0, top: mesh.position.y + radius * 1.3, reach });
    this.group.add(mesh);
  }

  /** Rochers : chacun change de finesse, et ceux de même forme se dessinent d'un seul appel ; au loin, tous ceux d'un secteur aussi. */
  addBoulders(boulders: readonly { mesh: THREE.Mesh; levels: THREE.BufferGeometry[]; size: number }[], lodRange: number): void {
    const sectors = new Map<string, Staged[]>();
    for (const { mesh, levels, size } of boulders) {
      this.addStaged(mesh, levels, size, lodRange * Math.min(1.4, 0.35 + size / 3));
      const key = `${Math.floor(mesh.position.x / SECTOR)},${Math.floor(mesh.position.z / SECTOR)}`, s = this.staged[this.staged.length - 1];
      sectors.set(key, [...(sectors.get(key) ?? []), s]);
      mesh.visible = false;
      s.herds = levels.map((g) => {
        if (!this.herds.has(g)) {
          const herd = new Herd(g, mesh.material as THREE.Material);
          this.group.add(...herd.meshes);
          this.herds.set(g, herd);
        }
        return this.herds.get(g)!;
      });
    }
    this.away = lodRange * 1.9;
    for (const list of sectors.values()) {
      if (list.length < 2) continue;
      const geometry = mergeGeometries(list.map((s) => s.levels[s.levels.length - 1].clone().applyMatrix4(s.mesh.matrixWorld)));
      geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere!, mesh = new THREE.Mesh(geometry, list[0].mesh.material);
      mesh.receiveShadow = true;
      mesh.visible = false;
      const bundle = { mesh, x: center.x, z: center.z, radius, top: Math.max(...list.map((s) => s.top)), far: false, all: list };
      for (const s of list) s.bundle = bundle;
      this.bundles.push(bundle);
      this.group.add(mesh);
    }
  }

  /** Derrière une colline ? Jamais pour ce qui est assez proche pour porter une ombre visible. */
  private hidden(eye: THREE.Vector3, x: number, z: number, top: number, radius: number, near: number): boolean {
    return Math.hypot(x - eye.x, z - eye.z) > near + radius && hiddenByRelief((a, b) => this.ground.at(a, b), eye, x, z, top, radius);
  }

  /** Où en est le tour des zones : un sixième à chaque image. */
  private round = 0;
  private queue: Patch[] = [];

  /** Suit le joueur. `budget` : essais de semis au plus pendant cette image. Sans caméra : tout ce qui est autour, d'un coup, et `budget` zones semées. */
  update(eye: THREE.Vector3, budget = SOWN, casting?: Casting, camera?: THREE.Camera): void {
    // Rien de neuf tant qu'on n'a pas bougé d'un pas, sauf s'il reste des zones à semer.
    if (!this.round && Math.hypot(eye.x - this.last.x, eye.z - this.last.z) + Math.abs(eye.y - this.last.y) > 1) {
      this.last.copy(eye);
      this.round = ROUND;
      this.queue.length = 0;
    }
    const turned = this.round > 0;
    if (turned) {
      // Tout revoir d'un coup ferait trébucher l'image à chaque pas : chacune en prend une part.
      const step = camera ? ROUND : 1, at = camera ? this.round - 1 : 0;
      for (let i = at; i < this.bundles.length; i += step) this.weigh(this.bundles[i], eye);
      for (let i = at; i < this.staged.length; i += step) if (!this.staged[i].bundle) this.place(this.staged[i], eye);
      for (let i = at; i < this.patches.length; i += step) this.survey(this.patches[i], eye);
      this.round = camera ? at : 0;
    }
    if (camera) this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const seen = camera ? ({ center, radius }: THREE.Sphere) => {
      this.ball.center.copy(center);
      this.ball.radius = radius + AHEAD;
      return this.frustum.intersectsSphere(this.ball);
    } : null;
    // L'ombre suit le regard : on revoit à chaque image ce qui en porte une.
    for (const h of this.herds.values()) h.clear();
    for (const s of this.staged) {
      if (!s.shown || s.casts === undefined) continue;
      const casts = s.casts && (!casting || casting.reaches(s.x, s.top - s.radius * 1.3, s.z, s.radius * 1.5));
      if (!s.herds) s.mesh.castShadow = casts;
      else {
        this.ball.center.set(s.x, s.mesh.position.y, s.z);
        this.ball.radius = s.radius * 1.9;
        s.mesh.castShadow = casts;
        s.mesh.visible = !s.herds[s.level].put(s.mesh.matrixWorld, !camera || this.frustum.intersectsSphere(this.ball), casts);
      }
    }
    for (const h of this.herds.values()) h.settle(!!camera);
    for (const f of this.fields) {
      if (turned && !this.round) f.patches.sort((a, b) => a.reach - b.reach);
      f.gather(seen, casting);
    }
    if (this.round || !this.queue.length) return;
    if (turned) this.queue.sort((a, b) => b.reach - a.reach);
    if (!camera) for (; budget > 0 && this.queue.length; budget--) this.sow(this.queue.pop()!, Infinity);
    else while (budget > 0 && this.queue.length) {
      const p = this.queue[this.queue.length - 1];
      budget -= this.sow(p, budget);
      if (p.sown) this.queue.pop();
    }
    for (const f of this.fields) if (f.dirty) f.patches.sort((a, b) => a.reach - b.reach);
  }

  private weigh(b: Bundle, eye: THREE.Vector3): void {
    b.far = Math.hypot(b.x - eye.x, b.z - eye.z) - b.radius > this.away;
    b.mesh.visible = b.far && !this.hidden(eye, b.x, b.z, b.top, b.radius, 40);
    for (const s of b.all) this.place(s, eye);
  }

  private place(s: Staged, eye: THREE.Vector3): void {
    if (s.bundle?.far) {
      s.mesh.visible = s.shown = false;
      return;
    }
    this.stage(s, eye);
    s.shown = !(s.reach && Math.hypot(s.x - eye.x, s.z - eye.z) > s.reach) && !this.hidden(eye, s.x, s.z, s.top, s.radius, 40);
    if (!s.herds) s.mesh.visible = s.shown;
    // L'ombre d'un bloc lointain se perd dans celle de la colline ; les tuiles, elles, la portent toujours.
    if (s.levels[0].index !== null && s.radius < 8) s.casts = Math.hypot(s.x - eye.x, s.z - eye.z) < 26 + s.radius * 5;
  }

  private survey(p: Patch, eye: THREE.Vector3): void {
    const d = (p.reach = Math.hypot(Math.max(0, Math.abs(p.x - eye.x) - CELL / 2), Math.max(0, Math.abs(p.z - eye.z) - CELL / 2)));
    if (!p.sown) {
      if (d < p.crop.range + CELL) this.queue.push(p);
      return;
    }
    if (!p.total) return;
    p.shown = d < p.crop.range && !this.hidden(eye, p.x, p.z, p.top, CELL * 0.71, 18);
    p.near = p.crop.shadow && d < 14;
    // Même courbe que le shader : les touffes effacées ne coûtent plus rien.
    const share = 1 - ease(0.16, 1, d / p.crop.range);
    p.count = Math.ceil(p.total * Math.min(1, share + 0.03) * lean.sparse);
  }

  /** Dégage l'herbe et les galets sous les constructions ; ce qui n'est plus dans la liste repousse. */
  setBare(bare: readonly Bare[]): void {
    const touched = [...this.bare, ...bare];
    this.bare = bare;
    for (const p of this.patches) {
      if (touched.some((b) => Math.abs(b.x - p.x) < CELL / 2 + b.radius && Math.abs(b.z - p.z) < CELL / 2 + b.radius)) this.weed(p);
    }
  }

  private weed(p: Patch): void {
    if (!p.spots) return;
    // Ceux du carré seulement : tout le bois mort de l'île y passerait, touffe après touffe.
    const bare = this.bare.filter((b) => Math.abs(b.x - p.x) < CELL / 2 + b.radius && Math.abs(b.z - p.z) < CELL / 2 + b.radius);
    if (!bare.length && !p.full) return;
    const to = p.spots, from = (p.full ??= to.slice());
    for (let i = 0; i < from.length; i += 4) {
      const hidden = bare.some((b) => Math.hypot(b.x - from[i], b.z - from[i + 2]) < b.radius);
      // La taille est la partie entière : on ne garde que le rang.
      to[i + 3] = hidden ? from[i + 3] % 1 : from[i + 3];
    }
    p.field.dirty = true;
  }

  private stage(s: Staged, eye: THREE.Vector3): void {
    const d = Math.max(0, Math.hypot(s.x - eye.x, s.z - eye.z) - s.radius);
    const wanted = (margin: number) => (d < s.range + margin ? 0 : d < s.range * 2 + margin ? 1 : 2);
    const level = s.level < wanted(-HYSTERESIS) ? wanted(-HYSTERESIS) : s.level > wanted(HYSTERESIS) ? wanted(HYSTERESIS) : s.level;
    if (level === s.level) return;
    s.level = level;
    s.mesh.geometry = s.levels[level];
  }

  /** Sème une zone, `most` essais au plus ; rend ceux qu'il a fallu. Elle se montre une fois finie. */
  private sow(p: Patch, most: number): number {
    const w = (p.work ??= { rand: rng(p.seed), i: 0, spots: [], low: Infinity, high: -Infinity }), { rand, spots } = w, from = w.i, to = Math.min(p.crop.tries, from + most);
    for (; w.i < to; w.i++) {
      const x = p.x + (rand() - 0.5) * CELL, z = p.z + (rand() - 0.5) * CELL, size = p.crop.sow(x, z, rand);
      if (!size) continue;
      const y = this.ground.at(x, z) - p.crop.sink * (size % KIND);
      w.low = Math.min(w.low, y);
      w.high = Math.max(w.high, y);
      spots.push(x, y, z, Math.round(size * 1000));
    }
    if (w.i < p.crop.tries) return w.i - from;
    p.sown = true;
    p.work = undefined;
    const n = spots.length / 4;
    if (n) {
      for (let i = 0; i < n; i++) spots[i * 4 + 3] += (i / n) * 0.98;
      p.spots = new Float32Array(spots);
      p.total = n;
      p.top = w.high + 1.2;
      p.ball.set(new THREE.Vector3(p.x, (w.low + w.high) / 2, p.z), Math.hypot(CELL * 0.71, (w.high - w.low) / 2) + 1.2);
      p.field.patches.push(p);
      p.field.dirty = true;
      this.weed(p);
      this.survey(p, this.last);
    }
    return w.i - from + 1;
  }
}
