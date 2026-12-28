import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, int, mix, positionWorld, saturation, select, smoothstep, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { carved, filtered, gain, soaked, throughLight, toView } from './materials';
import { BARKS, type Textures } from './textures';
import { paintedBark, paintedFoliage } from './painted';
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
  /** Bombée au lieu d'être pliée : deux bandes de plus, pour ce qu'on voit de tout près. */
  arch?: boolean;
  /** Ombre propre au pied et à la pointe, 0 à 1. */
  shade?: [number, number];
  flex?: [number, number];
  /** Teinte : 0 vert, 1 roussi. */
  dry?: number;
  roll?: number;
  /** Dernière finesse où la lame existe (0 : de près seulement), et ce qu'elle gagne en taille quand ses voisines s'effacent, 0 à 0,99. */
  rank?: number;
  grow?: number;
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
  private readonly root: number[] = [];
  private readonly index: number[] = [];
  private readonly wood: number[] = [];

  /** `heart` : centre du houppier. Les normales en partent, l'ombrage tourne autour de la plante entière. */
  constructor(private readonly heart = v(0, -0.4, 0)) {}

  private put(p: THREE.Vector3, n: THREE.Vector3, u: number, w: number, limb: [number, number, number, number], root: THREE.Vector3, rank: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.root.push(root.x, root.y, root.z, rank);
    this.nor.push(n.x, n.y, n.z);
    this.tex.push(u, w);
    this.limb.push(...limb);
    return this.pos.length / 3 - 1;
  }

  /** Tronc, branche ou liane ; `dry` à 2 donne une canne verte. `radius(t, angle)` et `flex(t)` le long du chemin. */
  tube(path: THREE.Vector3[], radius: (t: number, a: number) => number, sides: number, dry: number, flex: (t: number) => number = () => 0, shade = 1, rank = 2): this {
    const first = this.pos.length / 3, n = path.length - 1, side = v(), up = v(), dir = v();
    let along = 0;
    path.forEach((p, i) => {
      dir.copy(path[Math.min(n, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
      // D'un anneau à l'autre, le même côté : sinon le tube se tord sur lui-même là où il se redresse.
      if (i) side.addScaledVector(dir, -side.dot(dir)).normalize();
      else side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize();
      up.crossVectors(side, dir);
      if (i) along += p.distanceTo(path[i - 1]);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const r = radius(i / n, a), bulge = (radius(i / n, a + 0.05) - radius(i / n, a - 0.05)) / 0.1 / r;
        // La normale suit les côtes du tronc, pas seulement son rond.
        const n0 = bulge ? out.clone().addScaledVector(side, Math.sin(a) * bulge).addScaledVector(up, -Math.cos(a) * bulge).normalize() : out;
        this.put(p.clone().addScaledVector(out, r), n0, (k / sides) * Math.max(1, Math.round(radius(0, 0) * 5)), along * 0.6, [flex(i / n), shade, 0, dry], path[0], rank);
      }
    });
    for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
      const a = first + i * (sides + 1) + k, b = a + sides + 1;
      // Tournés vers l'extérieur : l'écorce n'est dessinée que d'un côté.
      this.wood.push(a, b, a + 1, a + 1, b, b + 1);
    }
    // Un gros bout ne reste pas ouvert : on verrait qu'il est creux.
    const end = radius(1, 0);
    if (end > 0.05) {
      const ring = first + n * (sides + 1), tip = this.pos.length / 3;
      this.put(path[n].clone().addScaledVector(dir, end * 0.5), dir, 0.5, along * 0.6 + end * 2, [flex(1), shade, 0, dry], path[0], rank);
      for (let k = 0; k < sides; k++) this.wood.push(tip, ring + k + 1, ring + k);
    }
    return this;
  }

  /** Feuille, fronde ou bouquet : une lame qui se courbe sous son poids. */
  frond({ at, dir, long, wide, cell, steps, droop = 0, fold = 0, arch = false, shade = [0.5, 1], flex = [0, 1], dry = 0, roll = 0, rank = 2, grow = 0, heart = this.heart }: Frond): this {
    const root = grow ? at.clone().addScaledVector(dir.clone().normalize(), long * 0.45) : at, fine = Math.ceil(12 / steps), p = at.clone(), d = dir.clone().normalize(), first = this.pos.length / 3, [cx, cy] = LEAF[cell];
    const flat = v(d.z, 0, -d.x);
    if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
    const across = flat.normalize().applyAxisAngle(d, roll), rows = fold ? (arch ? 5 : 3) : 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, face = v().crossVectors(d, across).normalize();
      if (face.y < 0) face.negate();
      for (let k = 0; k < rows; k++) {
        const s = (k * 2) / (rows - 1) - 1, bow = arch ? s * s : Math.abs(s), q = p.clone().addScaledVector(across, (s * wide) / 2);
        if (fold) q.addScaledVector(face, -bow * fold * wide * 0.5);
        const n = q.clone().sub(heart).normalize().multiplyScalar(0.8).addScaledVector(face, 0.7).add(v(0, 0.25, 0)).addScaledVector(across, s * fold * (arch ? 1.3 : 0.6)).normalize();
        this.put(q, n, (cx + 0.5 + s * 0.492) / 2, (cy + 0.006 + t * 0.988) / 3, [flex[0] + (flex[1] - flex[0]) * t * t, shade[0] + (shade[1] - shade[0]) * t, 1, dry], root, rank + grow);
      }
      if (i === steps) break;
      // La courbe est suivie plus finement que les points : à toute finesse, la pointe tombe au même endroit.
      for (let j = 0; j < fine; j++) {
        p.addScaledVector(d, long / steps / fine);
        if (d.y > -0.97) d.applyAxisAngle(across, (d.x * across.z - d.z * across.x > 0 ? -1 : 1) * ((droop * 0.8) / steps / fine) * (0.5 + t + j / fine / steps));
      }
    }
    for (let i = 0; i < steps; i++) for (let k = 0; k < rows - 1; k++) {
      const a = first + i * rows + k, b = a + rows;
      this.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return this;
  }

  /** Toute la plante, ou séparément son bois et ses feuilles : mêmes points, triangles à part. */
  build(part?: 'bois' | 'feuilles'): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.tex, 2));
    g.setAttribute('limb', new THREE.Float32BufferAttribute(this.limb, 4));
    if (part) g.setAttribute('root', new THREE.Float32BufferAttribute(this.root, 4));
    g.setIndex(part === 'bois' ? this.wood : part ? this.index : [...this.wood, ...this.index]);
    return g;
  }
}

/**
 * Couleur découpée par sa transparence. Pour porter une ombre, Three ne lit que l'alpha de `colorNode`, mais calcule alors toute la couleur
 * avec : photos, teintes et saison, pour chaque feuille. On lui donne le découpage seul (`cut`, écrit à part).
 */
export function shaped(tone: N, alpha: N, cut: N): N {
  return Object.defineProperty(vec4(tone, alpha) as N, 'a', { value: cut });
}

/** Matière commune aux plantes de la jungle. `tint` : 0 à 1, propre à chaque pied ; `normal` : normale en espace monde. */
export function foliageMaterial(tex: Textures, tint: N, normal: N): THREE.MeshPhysicalNodeMaterial {
  if (tex.paint) return paintedFoliage(tex, tint, normal, shaped);
  // Presque sans reflet : à contre-jour, un éclat rasant blanchirait des houppiers entiers.
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true });
  const limb: N = attribute('limb', 'vec4'), leaf: N = limb.z;
  // Une finesse de moins que la normale : de loin, les découpes restent nettes.
  const blade: N = (texture(tex.leaves, uv()) as N).bias(-0.12).toVar();
  // Un vert retenu : trop vif, le sous-bois a l'air peint.
  const green: N = saturation(blade.rgb, float(0.78)).mul(mix(vec3(0.62, 0.8, 0.46), vec3(1.12, 1.16, 0.62), tint));
  // Palmes, frondes et larges feuilles restent vertes ; bouquets et cimes tournent, puis s'éclaircissent.
  const cell: N = uv(), falls: N = select(cell.y.lessThan(1 / 3).or(cell.y.greaterThan(2 / 3).and(cell.x.lessThan(0.5))), float(1), float(0)), { turned, bare } = leafing(tint, falls);
  const rust: N = vec3(blade.g).mul(vec3(0.95, 0.62, 0.34));
  const plain: N = mix(mix(mix(vec3(0.17, 0.142, 0.108), vec3(0.27, 0.25, 0.215), limb.w), vec3(0.2, 0.23, 0.07), step(1.5, limb.w)), mix(leafy(green, tint, turned), rust, limb.w), leaf).mul(limb.y);
  // Chaque feuille de la photo a son creux, son bombé, et passe dans l'ombre de celles qui la couvrent ; par-dessous, le jour la traverse.
  const relief: N = (texture(tex.leafRelief, uv()) as N).toVar(), near: N = smoothstep(14, 3, positionWorld.distance(cameraPosition)).toVar();
  const { normal: turnedLeaf, open, under, facing } = carved((normal as N).toVertexStage().normalize().toVar(), relief, uv(), leaf.mul(near.mul(0.35).add(0.75)));
  const depth: N = mix(float(1), smoothstep(0.12, 1, open).mul(0.86).add(0.32), leaf).toVar();
  const tone: N = plain.mul(depth).mul(mix(vec3(1), vec3(0.92, 0.88, 0.55), under.mul(leaf))).toVar();
  m.colorNode = shaped(tone, mix(float(1), blade.a.mul(float(1).sub(bare)), leaf), mix(float(1), (texture(tex.leaves, uv()) as N).a.mul(float(1).sub(bare.toVertexStage())), leaf));
  m.normalNode = toView(turnedLeaf);
  // De près, le vernis des feuilles accroche le jour et montre leur galbe ; de loin, il ne ferait que pointiller, et de biais il les blanchirait.
  m.roughnessNode = float(0.9).sub(near.mul(leaf).mul(facing).mul(0.34));
  m.specularIntensityNode = near.mul(leaf).mul(open).mul(facing).mul(0.2).add(0.1);
  m.emissiveNode = tone.mul(filtered).mul(leaf.mul(0.45).add(0.55)).add(throughLight(tone.mul(mix(vec3(0.8, 1, 0.28), vec3(1, 0.8, 0.3), turned)), limb.y.mul(leaf).mul(0.26)));
  return m;
}

/**
 * Écorce des arbres de la jungle : opaque, elle cache vite ce qui est derrière elle. Trois vraies écorces selon `limb.w` : rugueuse et sombre
 * (fougères, lianes, racines), claire et craquelée (grands arbres), annelée (palmiers) ; à 2, une canne verte et lisse.
 * `high` : hauteur au-dessus du pied, en mètres.
 */
export function barkMaterial(tex: Textures, tint: N, normal: N, high: N): THREE.MeshStandardNodeMaterial {
  if (tex.paint) return paintedBark(tex, tint, normal, high);
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const limb: N = attribute('limb', 'vec4'), kind: N = limb.w, cane: N = step(1.5, kind).toVar(), palm: N = step(0.8, kind).mul(cane.oneMinus()).toVar(), pale: N = step(0.3, kind).mul(palm.oneMinus()).mul(cane.oneMinus()).toVar();
  const layer: N = int(select(palm.greaterThan(0.5), float(BARKS.indexOf('stipe')), select(pale.greaterThan(0.5), float(BARKS.indexOf('hetre')), float(0))));
  // Chaque arbre commence sa photo ailleurs : deux voisins n'ont pas la même tache au même endroit.
  const at: N = (uv() as N).mul(vec2(1, select(pale.greaterThan(0.5), float(0.75), float(1)))).add(vec2(tint.mul(5.3).fract(), tint.mul(3.1).fract())).toVar();
  const shot: N = gain((texture(tex.bark, at) as N).depth(layer).rgb).toVar(), p: N = positionWorld;
  const patch: N = (texture(tex.noise, vec2(at.x.mul(0.31), at.y.mul(0.17)).add(tint.mul(7))) as N).r.toVar();
  const rind: N = tex.rich ? (texture(tex.rind, at) as N).depth(layer).toVar() : vec3(0.5, 0.5, 0.6);
  const n: N = (normal as N).toVertexStage().normalize().toVar();
  const base: N = mix(mix(mix(vec3(0.15, 0.115, 0.083), mix(vec3(0.255, 0.24, 0.21), vec3(0.3, 0.262, 0.215), tint), pale), vec3(0.235, 0.215, 0.185), palm), vec3(0.2, 0.23, 0.07), cane);
  // Par plaques, l'écorce d'un vieil arbre est tombée : dessous, un bois roux et fibreux.
  const old: N = pale.mul(step(0.62, fract(tint.mul(5.7)))).toVar(), torn: N = smoothstep(0.585, 0.61, patch.add(shot.g.sub(1).mul(0.035))).mul(old).toVar();
  const fibre: N = (texture(tex.noise, vec2(at.x.mul(2.3), at.y.mul(0.16))) as N).a;
  const wood: N = mix(vec3(0.13, 0.062, 0.032), vec3(0.33, 0.17, 0.085), fibre);
  // La mousse prend au pied, du côté abrité et sur le dessus des branches ; la terre tache le bas.
  const side: N = n.x.mul(0.5).add(n.z.mul(-0.85)), foot: N = smoothstep(2.6, 0, high).toVar();
  const moss: N = smoothstep(0.5, 0.78, patch.mul(0.55).add(side.mul(0.2)).add(foot.mul(0.32)).add(n.y.max(0).mul(0.35)).add(rind.z.sub(0.5).mul(0.24))).mul(cane.oneMinus()).mul(palm.mul(-0.75).add(1)).toVar();
  const green: N = mix(vec3(0.035, 0.05, 0.012), vec3(0.1, 0.125, 0.03), (texture(tex.noise, p.xz.add(p.y).mul(1.9)) as N).g);
  const cavity: N = smoothstep(0.1, 0.6, rind.z).mul(0.55).add(0.45);
  const tone: N = mix(mix(base.mul(shot).mul(cavity), wood, torn), green, moss.mul(0.8)).mul(mix(float(1), float(0.62), smoothstep(0.45, 0, high))).mul(limb.y).mul(patch.mul(0.5).add(0.76)).toVar();
  m.colorNode = tone.mul(soaked.mul(-0.35).add(1));
  m.roughnessNode = mix(float(0.95), float(0.55), soaked.mul(0.7).max(cane.mul(0.6)));
  if (tex.rich) {
    // `u` tourne autour du tronc, `v` monte : le relief photographié s'oriente là-dessus.
    const round: N = n.cross(vec3(0.02, 1, 0.01)).normalize().toVar(), rise: N = round.cross(n), bump: N = rind.xy.sub(0.5).mul(mix(float(2.6), float(1.2), torn.max(moss)));
    m.normalNode = toView(n.add(round.mul(bump.x)).add(rise.mul(bump.y)).normalize());
  } else m.normalNode = toView(n);
  m.emissiveNode = tone.mul(filtered).mul(0.55);
  return m;
}
