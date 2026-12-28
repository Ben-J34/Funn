import * as THREE from 'three/webgpu';
import { attribute, float, mix, select, step, texture, uv, vec3, vec4 } from 'three/tsl';
import { filtered, gain, throughLight, toView } from './materials';
import type { Textures } from './textures';
import type { N } from './tsl';
import { leafing, leafy } from './year';

/** Cases de l'atlas des feuillages (`tools/feuillage.py`) : colonne et rangée, à partir du bas. L'attache est en bas, au milieu. */
export const LEAF = { bouquet: [0, 2], fronde: [1, 2], palme: [0, 1], feuille: [1, 1], houppe: [0, 0], cime: [1, 0] } as const;
type Cell = keyof typeof LEAF;

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

interface Frond {
  at: THREE.Vector3; dir: THREE.Vector3; long: number; wide: number; cell: Cell;
  steps: number;
  /** Ce que la pointe a tourné vers le bas, en radians. */
  droop?: number;
  /** Pli en gouttière le long de la nervure, part de la demi-largeur. */
  fold?: number;
  /** Ombre propre au pied et à la pointe, 0 à 1. */
  shade?: [number, number];
  flex?: [number, number];
  /** Teinte : 0 vert, 1 roussi. */
  dry?: number;
  roll?: number;
  /** Centre du bouquet dont la lame fait partie : l'ombrage tourne autour de lui, et la cime prend du volume. */
  heart?: THREE.Vector3;
}

/**
 * Atelier des plantes : tubes d'écorce et lames de feuillage dans une seule géométrie.
 * `limb` : souplesse au vent, ombre propre, feuille (1) ou écorce (0), teinte sèche.
 */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly tex: number[] = [];
  private readonly limb: number[] = [];
  private readonly index: number[] = [];

  /** `heart` : centre du houppier. Les normales en partent, l'ombrage tourne autour de la plante entière. */
  constructor(private readonly heart = v(0, -0.4, 0)) {}

  private put(p: THREE.Vector3, n: THREE.Vector3, u: number, w: number, limb: [number, number, number, number]): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.tex.push(u, w);
    this.limb.push(...limb);
    return this.pos.length / 3 - 1;
  }

  /** Tronc, branche ou liane ; `dry` à 2 donne une canne verte. `radius(t)` et `flex(t)` le long du chemin. */
  tube(path: THREE.Vector3[], radius: (t: number) => number, sides: number, dry: number, flex: (t: number) => number = () => 0, shade = 1): this {
    const first = this.pos.length / 3, n = path.length - 1, side = v(), up = v(), dir = v();
    let along = 0;
    path.forEach((p, i) => {
      dir.copy(path[Math.min(n, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
      side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize();
      up.crossVectors(side, dir);
      if (i) along += p.distanceTo(path[i - 1]);
      const r = radius(i / n);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        this.put(p.clone().addScaledVector(out, r), out, (k / sides) * Math.max(1, Math.round(radius(0) * 5)), along * 0.6, [flex(i / n), shade, 0, dry]);
      }
    });
    for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
      const a = first + i * (sides + 1) + k, b = a + sides + 1;
      this.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return this;
  }

  /** Feuille, fronde ou bouquet : une lame qui se courbe sous son poids. */
  frond({ at, dir, long, wide, cell, steps, droop = 0, fold = 0, shade = [0.5, 1], flex = [0, 1], dry = 0, roll = 0, heart = this.heart }: Frond): this {
    const p = at.clone(), d = dir.clone().normalize(), first = this.pos.length / 3, [cx, cy] = LEAF[cell];
    const flat = v(d.z, 0, -d.x);
    if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
    const across = flat.normalize().applyAxisAngle(d, roll), rows = fold ? 3 : 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, face = v().crossVectors(d, across).normalize();
      if (face.y < 0) face.negate();
      for (let k = 0; k < rows; k++) {
        const s = rows === 2 ? k * 2 - 1 : k - 1, q = p.clone().addScaledVector(across, (s * wide) / 2);
        if (fold) q.addScaledVector(face, -Math.abs(s) * fold * wide * 0.5);
        const n = q.clone().sub(heart).normalize().multiplyScalar(0.8).addScaledVector(face, 0.7).add(v(0, 0.25, 0)).addScaledVector(across, s * fold * 0.6).normalize();
        this.put(q, n, (cx + 0.5 + s * 0.492) / 2, (cy + 0.006 + t * 0.988) / 3, [flex[0] + (flex[1] - flex[0]) * t * t, shade[0] + (shade[1] - shade[0]) * t, 1, dry]);
      }
      if (i === steps) break;
      p.addScaledVector(d, long / steps);
      if (d.y > -0.97) d.applyAxisAngle(across, (d.x * across.z - d.z * across.x > 0 ? -1 : 1) * (droop / steps) * (0.5 + t));
    }
    for (let i = 0; i < steps; i++) for (let k = 0; k < rows - 1; k++) {
      const a = first + i * rows + k, b = a + rows;
      this.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.tex, 2));
    g.setAttribute('limb', new THREE.Float32BufferAttribute(this.limb, 4));
    g.setIndex(this.index);
    return g;
  }
}

/** Matière commune aux plantes de la jungle. `tint` : 0 à 1, propre à chaque pied ; `normal` : normale en espace monde. */
export function foliageMaterial(tex: Textures, tint: N, normal: N): THREE.MeshPhysicalNodeMaterial {
  // Presque sans reflet : à contre-jour, un éclat rasant blanchirait des houppiers entiers.
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true, specularIntensity: 0.12 });
  const limb: N = attribute('limb', 'vec4'), leaf: N = limb.z;
  // Une finesse de moins que la normale : de loin, les découpes restent nettes.
  const blade: N = (texture(tex.leaves, uv()) as N).bias(-0.12).toVar();
  const rind: N = gain((texture(tex.photo.ecorce.c, uv()) as N).rgb);
  const green: N = blade.rgb.mul(mix(vec3(0.6, 0.86, 0.42), vec3(1.12, 1.24, 0.56), tint));
  // Palmes, frondes et larges feuilles restent vertes ; bouquets et cimes tournent, puis s'éclaircissent.
  const cell: N = uv(), falls: N = select(cell.y.lessThan(1 / 3).or(cell.y.greaterThan(2 / 3).and(cell.x.lessThan(0.5))), float(1), float(0)), { turned, bare } = leafing(tint, falls);
  const rust: N = vec3(blade.g).mul(vec3(0.95, 0.62, 0.34));
  const tone: N = mix(mix(mix(vec3(0.17, 0.142, 0.108), vec3(0.27, 0.25, 0.215), limb.w), vec3(0.2, 0.23, 0.07), step(1.5, limb.w)).mul(rind), mix(leafy(green, tint, turned), rust, limb.w), leaf).mul(limb.y).toVar();
  m.colorNode = vec4(tone, mix(float(1), blade.a.mul(float(1).sub(bare)), leaf));
  m.normalNode = toView((normal as N).toVertexStage().normalize());
  m.roughness = 0.9;
  m.emissiveNode = tone.mul(filtered).mul(leaf.mul(0.45).add(0.55)).add(throughLight(tone.mul(mix(vec3(0.8, 1, 0.28), vec3(1, 0.8, 0.3), turned)), limb.y.mul(leaf).mul(0.26)));
  return m;
}
