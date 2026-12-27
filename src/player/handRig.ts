import * as THREE from 'three/webgpu';

/** Taille de la main, un peu réduite : près de l'œil, sa vraie taille emplirait l'écran. */
const SIZE = 0.86;
/** Demi-épaisseur de la chair, de l'index à l'auriculaire, puis du pouce. */
const FLESH = [0.0088, 0.009, 0.0085, 0.0074, 0.0098].map((t) => t * SIZE);
/** Flexion au plus de chaque articulation, de la paume au bout. */
const LIMITS = [1.5, 1.8, 1.15];
/** Main détendue, prête à saisir. */
const LOOSE = [0.3, 0.42, 0.28];
const CHAINS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger', 'thumb'];
const THUMB = 4;

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Un doigt : ses articulations au repos (la dernière est le bout de la chair) et l'axe autour duquel il plie. */
interface Chain { joints: THREE.Vector3[]; axis: THREE.Vector3; bones: number[]; fan: number }
/** Angles d'un doigt. Pouce : rotation de sa base (x, y, z), puis ses deux phalanges. */
type Angles = number[];
export type Pose = Angles[];
/** Déplacement d'un os : il tourne autour de `from`, venu en `to`. */
interface Bone { turn: THREE.Quaternion; from: THREE.Vector3; to: THREE.Vector3 }

/** Distance la plus courte de `p` au segment `a`-`b`. */
function toSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / (x * x + y * y + z * z)));
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t, p.z - a.z - z * t);
}

/**
 * Main droite articulée (modèle « generic-hand » des profils WebXR), dans le repère du poing :
 * y suit le manche vers l'index, z va vers le poignet, x sort par le dos de la main.
 * Chaque pose est calculée une fois sur le processeur ; ensuite, ce n'est qu'un maillage ordinaire.
 */
export class HandRig {
  readonly geometry = new THREE.BufferGeometry();
  /** Articulation du poignet, et demi-axes de sa section. */
  readonly wrist: THREE.Vector3;
  readonly section = { x: 0.0172 * SIZE, y: 0.0265 * SIZE };
  /** Main détendue. */
  readonly open: Pose;
  private readonly chains: Chain[];
  private readonly rest: Float32Array;
  private readonly restNormal: Float32Array;
  private readonly joints: Uint8Array;
  private readonly weights: Float32Array;
  private readonly bones: Bone[];
  /** Surface de la paume, à l'endroit où passe un manche. */
  private readonly palm = v(0.0085, 0, -0.012);

  constructor(mesh: THREE.SkinnedMesh) {
    mesh.updateWorldMatrix(true, true);
    const names = mesh.skeleton.bones.map((b) => b.name), at = (n: string) => mesh.skeleton.bones[names.indexOf(n)].getWorldPosition(v());
    const knuckle = at('middle-finger-phalanx-proximal'), z = at('wrist').sub(knuckle).normalize();
    const y = at('index-finger-phalanx-proximal').sub(at('pinky-finger-phalanx-proximal'));
    y.addScaledVector(z, -y.dot(z)).normalize();
    const x = y.clone().cross(z), turn = new THREE.Matrix4().makeBasis(x, y, z).transpose();
    // Le manche passe juste sous les articulations des doigts ; la paume y est à 15 mm de l'os.
    const origin = knuckle.clone().addScaledVector(z, 0.012).addScaledVector(y, -0.007).addScaledVector(x, -0.0155);
    const local = (p: THREE.Vector3) => p.sub(origin).applyMatrix4(turn).multiplyScalar(SIZE).add(this.palm);
    this.wrist = local(at('wrist'));

    const refined = refine(mesh, local, turn);
    this.rest = refined.position;
    // Passé l'articulation, le modèle continue un peu : il s'amincit en rotule, cachée dans le bandage quand le poignet plie.
    for (let i = 0; i < this.rest.length; i += 3) {
      const past = Math.min(1, Math.max(0, (this.rest[i + 2] - this.wrist.z) / (0.019 * SIZE))), k = 1 - 0.6 * past * past;
      this.rest[i] = this.wrist.x + (this.rest[i] - this.wrist.x) * k;
      this.rest[i + 1] = this.wrist.y + (this.rest[i + 1] - this.wrist.y) * k;
    }
    this.restNormal = refined.normal;
    this.joints = refined.joints;
    this.weights = refined.weights;
    this.bones = names.map((n) => ({ turn: new THREE.Quaternion(), from: local(at(n)), to: local(at(n)) }));

    this.chains = CHAINS.map((name, f) => {
      const parts = (f === THUMB ? ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'] : ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']).map((p) => `${name}-${p}`);
      const joints = parts.map((n) => local(at(n))), bones = parts.map((n) => names.indexOf(n));
      const side = v(-1, 0, 0).applyQuaternion(mesh.skeleton.bones[bones[1]].getWorldQuaternion(new THREE.Quaternion())).applyMatrix4(turn);
      const last = joints[3].clone().sub(joints[2]).normalize(), axis = side.addScaledVector(last, -side.dot(last)).normalize();
      // L'os du bout s'arrête au milieu de la pulpe : on le prolonge jusqu'à la peau.
      let end = 0;
      const p = v();
      for (let i = 0; i < this.rest.length / 3; i++) if (this.joints[i * 4] === bones[3] || this.joints[i * 4] === bones[2]) end = Math.max(end, p.fromArray(this.rest, i * 3).sub(joints[2]).dot(last));
      joints[3].copy(joints[2]).addScaledVector(last, end);
      const d = joints[1].clone().sub(joints[0]);
      return { joints, axis, bones, fan: f === THUMB ? 0 : Math.atan2(d.y, -d.z) };
    });
    this.open = [...[0, 1, 2, 3].map((f) => LOOSE.map((a) => a * (1 + f * 0.12))), [0, 0.12, -0.1, 0.12, 0.2]];

    const count = this.rest.length / 3, g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(this.rest.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.restNormal.slice(), 3));
    g.setAttribute('rest', new THREE.BufferAttribute(this.rest, 3));
    g.setAttribute('limb', new THREE.BufferAttribute(this.describe(count), 4));
    g.setAttribute('grain', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => this.rest[(i >> 1) * 3 + (i & 1)] + this.rest[(i >> 1) * 3 + 2] * (i & 1 ? 1 : 0.8)), 2));
    g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
    g.setIndex(refined.index);
  }

  /** Centre d'un manche de rayon `r` calé contre la paume. */
  hollow(r: number): THREE.Vector3 {
    return v(this.palm.x - r, 0, this.palm.z - r * 0.35);
  }

  /** Repère de chaque point sur son doigt : côté, dos, place le long du doigt (0 à 3, négative dans la paume), et part du doigt (0 à 1). */
  private describe(count: number): Float32Array {
    const out = new Float32Array(count * 4), p = v(), q = v(), d = v();
    for (let i = 0; i < count; i++) {
      let best = -1, held = 0;
      this.chains.forEach((c, f) => {
        let w = 0;
        for (let k = 0; k < 4; k++) if (c.bones.includes(this.joints[i * 4 + k])) w += this.weights[i * 4 + k];
        if (w > held) [best, held] = [f, w];
      });
      p.fromArray(this.rest, i * 3);
      // Dans la paume, on se rapporte au doigt le plus proche : la teinte passe sans couture.
      if (best < 0) best = [0, 1, 2, 3].reduce((a, b) => (Math.abs(this.chains[b].joints[0].y - p.y) < Math.abs(this.chains[a].joints[0].y - p.y) ? b : a));
      const { joints, axis } = this.chains[best];
      let near = Infinity, along = 0;
      for (let s = 0; s < 3; s++) {
        d.copy(joints[s + 1]).sub(joints[s]);
        const t = Math.min(1, Math.max(s ? 0 : -2, q.copy(p).sub(joints[s]).dot(d) / d.lengthSq())), off = q.copy(joints[s]).addScaledVector(d, t).distanceTo(p);
        if (off < near) [near, along] = [off, s + t];
      }
      const s = Math.min(2, Math.max(0, Math.floor(along)));
      d.copy(joints[s + 1]).sub(joints[s]);
      q.copy(joints[s]).addScaledVector(d, along - s).sub(p).negate().divideScalar(FLESH[best]);
      out.set([q.dot(axis), q.dot(d.normalize().cross(axis)), along, Math.min(1, held)], i * 4);
    }
    return out;
  }

  /** Place les articulations d'un doigt plié de `a` ; `turns` reçoit l'orientation de chaque phalange. */
  private bend(f: number, a: Angles, turns?: THREE.Quaternion[]): THREE.Vector3[] {
    const { joints, axis, fan } = this.chains[f], out = [joints[0].clone()], q = new THREE.Quaternion(), step = new THREE.Quaternion();
    if (f === THUMB) q.setFromEuler(new THREE.Euler(a[0], a[1], a[2]));
    else {
      // Écartés main ouverte, les doigts se resserrent en se fermant.
      const shut = Math.min(1, (a[0] + a[1]) / 1.6);
      q.setFromAxisAngle(v(1, 0, 0), -fan * shut).multiply(step.setFromAxisAngle(axis, a[0]));
    }
    for (let s = 0; s < 3; s++) {
      if (s) q.multiply(step.setFromAxisAngle(axis, a[f === THUMB ? s + 2 : s]));
      turns?.push(q.clone());
      out.push(joints[s + 1].clone().sub(joints[s]).applyQuaternion(q).add(out[s]));
    }
    return out;
  }

  /**
   * Distance à l'objet tenu : un manche de rayon `r`, ou une nappe qui part de la paume dans la direction `sheet`.
   * Les doigts passent derrière la nappe et le pouce devant : ils la pincent au lieu de la traverser.
   */
  private gauge(r: number, sheet: THREE.Vector3 | null): (p: THREE.Vector3) => number {
    const c = this.hollow(r);
    if (!sheet) return (p) => Math.hypot(p.x - c.x, p.z - c.z) - r;
    const n = v(0, 1, 0).cross(sheet).normalize();
    return (p) => Math.abs((p.x - c.x) * n.x + (p.z - c.z) * n.z) - r;
  }

  /** Referme la main sur ce qu'elle tient : chaque phalange plie jusqu'à toucher, puis la suivante. */
  close(r: number, sheet: THREE.Vector3 | null = null): Pose {
    const gauge = this.gauge(r, sheet), pose: Pose = [], held: { points: THREE.Vector3[]; flesh: number }[] = [], p = v();
    for (let f = 0; f < 4; f++) {
      const a = [0, 0, 0], flesh = FLESH[f];
      for (let j = 0; j < 3; j++) {
        const clear = () => {
          const points = this.bend(f, a);
          // La dernière phalange compte entière : sa pulpe s'écrase à peine sur l'objet.
          for (let s = j; s < 3; s++) for (let k = 1; k <= 5; k++) {
            p.copy(points[s]).lerp(points[s + 1], k / 5 - (s === 2 ? 0.12 : 0));
            if (s === j && gauge(p) < flesh * 0.93) return false;
            if (s === 2 && p.z > this.palm.z - 0.012 && p.x > this.palm.x - flesh * 0.85) return false;
          }
          return true;
        };
        while (a[j] < LIMITS[j] && clear()) a[j] += 0.03;
      }
      pose.push(a);
      held.push({ points: this.bend(f, a), flesh });
    }
    pose.push(this.oppose(r, sheet, held));
    return pose;
  }

  /** Le pouce cherche sa place : la pulpe sur l'objet ou sur les doigts, sans rien traverser. */
  private oppose(r: number, sheet: THREE.Vector3 | null, held: { points: THREE.Vector3[]; flesh: number }[]): Angles {
    const flesh = FLESH[THUMB], p = v(), c = this.hollow(r), gauge = this.gauge(r, sheet), goal = v(c.x - (r + flesh) * 0.96, 0.011, c.z - (r + flesh) * 0.1);
    if (sheet) goal.copy(c).addScaledVector(sheet, 0.035).add(v(sheet.z, 0, -sheet.x).normalize().multiplyScalar(r + flesh)).setY(0.012);
    // Sur un manche fin, les doigts sont déjà passés devant : le pouce se couche sur eux.
    else if (r < 0.0125) for (const o of held.slice(0, 2)) for (const q of o.points) if (Math.abs(q.z - goal.z) < 0.016) goal.x = Math.min(goal.x, q.x - o.flesh - flesh);
    const low = [-0.9, -0.5, -1.1, -0.1, -0.1], high = [0.7, 1.1, 0.7, 0.9, 1.15];
    const cost = (a: Angles) => {
      const points = this.bend(THUMB, a);
      let sum = points[3].distanceToSquared(goal) * 0.35;
      for (let s = 0; s < 3; s++) for (let k = 1; k <= 4; k++) {
        p.copy(points[s]).lerp(points[s + 1], k / 4 - (s === 2 ? 0.1 : 0));
        let gap = gauge(p) - flesh * 0.95;
        if (gap < 0) sum += gap * gap * 12;
        if (s) for (const o of held) for (let i = 0; i < 3; i++) {
          const off = toSegment(p, o.points[i], o.points[i + 1]) - o.flesh - flesh * 0.95;
          if (off < 0) sum += off * off * 7;
          gap = Math.min(gap, off);
        }
        // La pulpe cherche le contact, sur l'objet ou sur un doigt.
        if (s === 2 && k > 1 && gap > 0) sum += gap * gap * 0.5;
      }
      // À coût égal, la pose la moins forcée ; les phalanges plient ensemble.
      return sum + a.reduce((t, x, i) => t + x * x * (i < 3 ? 4e-6 : 7e-6), 0) + (a[3] - a[4]) ** 2 * 1e-5;
    };
    let best: Angles = [], least = Infinity;
    // Plusieurs départs : un seul resterait parfois coincé derrière un doigt.
    for (const start of [[0.05, 0.5, -0.3, 0.3, 0.4], [-0.4, 0.8, 0.2, 0.2, 0.3], [0.3, 0.3, -0.7, 0.5, 0.6], [-0.2, 0.2, 0.4, 0.5, 0.7]]) {
      let pose = start, sum = cost(pose);
      for (let step = 0.32; step > 0.01; step *= 0.62) for (let pass = 0; pass < 3; pass++) for (let i = 0; i < 5; i++) for (const s of [-step, step]) {
        const a = pose.slice();
        a[i] = Math.min(high[i], Math.max(low[i], a[i] + s));
        const k = cost(a);
        if (k < sum) [pose, sum] = [a, k];
      }
      if (sum < least) [best, least] = [pose, sum];
    }
    return best;
  }

  /** Ombre au creux de la main et entre les doigts, relevée pour la pose fermée autour d'un manche de rayon `r`. */
  shadow(pose: Pose, r: number, sheet: THREE.Vector3 | null = null): void {
    const gauge = this.gauge(r, sheet), list = pose.map((a, f) => this.bend(f, a)), shade = this.geometry.attributes.shade as THREE.BufferAttribute;
    const limb = this.geometry.attributes.limb.array, digit = (i: number) => limb[i * 4 + 3] > 0.5, from = this.write(pose), p = v(), n = v(), m = v();
    for (let i = 0; i < shade.count; i++) {
      p.fromArray(from.position, i * 3);
      n.fromArray(from.normal, i * 3);
      // On regarde à quelques millimètres devant la peau : ce qui s'y trouve la prive de lumière.
      p.addScaledVector(n, 0.006);
      let open = 1;
      const hide = (gap: number, reach: number) => { open *= Math.min(1, Math.max(0.25, 0.3 + (0.7 * (gap + 0.003)) / reach)); };
      hide(gauge(p), 0.012);
      list.forEach((points, f) => {
        let gap = Infinity;
        for (let s = 0; s < 3; s++) {
          // Son propre doigt ne l'ombre pas.
          if (digit(i) && toSegment(m.copy(p).addScaledVector(n, -0.006), points[s], points[s + 1]) < FLESH[f] * 1.12) return;
          gap = Math.min(gap, toSegment(p, points[s], points[s + 1]) - FLESH[f]);
        }
        if (digit(i) || gap > 0) hide(gap, 0.01);
      });
      shade.setX(i, open);
    }
    shade.needsUpdate = true;
  }

  /** Entre deux poses ; `k` de 0 à 1. L'auriculaire part le premier, le pouce ferme le poing. */
  static between(a: Pose, b: Pose, k: number): Pose {
    return a.map((angles, f) => {
      const late = f === THUMB ? 0.24 : (3 - f) * 0.07, t = Math.min(1, Math.max(0, (k - late) / (1 - 0.24))), s = t * t * (3 - 2 * t);
      return angles.map((x, i) => x + (b[f][i] - x) * s);
    });
  }

  /** Donne cette pose au maillage. */
  pose(pose: Pose): void {
    this.write(pose);
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true;
  }

  private write(pose: Pose): { position: Float32Array; normal: Float32Array } {
    pose.forEach((a, f) => {
      const turns: THREE.Quaternion[] = [], points = this.bend(f, a, turns), { bones, joints } = this.chains[f];
      bones.forEach((b, s) => {
        const k = Math.min(2, s), bone = this.bones[b];
        bone.turn.copy(turns[k]);
        bone.from.copy(joints[k]);
        bone.to.copy(points[k]);
      });
    });
    const position = this.geometry.attributes.position.array as Float32Array, normal = this.geometry.attributes.normal.array as Float32Array;
    const p = v(), sum = v(), n = v(), tilt = v();
    for (let i = 0; i < position.length / 3; i++) {
      sum.set(0, 0, 0);
      tilt.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = this.weights[i * 4 + k];
        if (!w) continue;
        const bone = this.bones[this.joints[i * 4 + k]];
        sum.addScaledVector(p.fromArray(this.rest, i * 3).sub(bone.from).applyQuaternion(bone.turn).add(bone.to), w);
        tilt.addScaledVector(n.fromArray(this.restNormal, i * 3).applyQuaternion(bone.turn), w);
      }
      sum.toArray(position, i * 3);
      tilt.normalize().toArray(normal, i * 3);
    }
    return { position, normal };
  }
}

/** Recoud le maillage et partage chaque triangle en quatre, bombé selon ses normales : les doigts n'ont plus de facettes. */
function refine(mesh: THREE.SkinnedMesh, local: (p: THREE.Vector3) => THREE.Vector3, turn: THREE.Matrix4) {
  const g = mesh.geometry, index = g.getIndex()!, seen = new Map<string, number>(), to: number[] = [];
  const P: THREE.Vector3[] = [], N: THREE.Vector3[] = [], S: Map<number, number>[] = [], source = v();
  for (let i = 0; i < g.attributes.position.count; i++) {
    source.fromBufferAttribute(g.attributes.position, i);
    const key = source.toArray().map((x) => Math.round(x * 1e5)).join();
    const normal = v().fromBufferAttribute(g.attributes.normal, i).transformDirection(mesh.matrixWorld).applyMatrix4(turn);
    if (!seen.has(key)) {
      seen.set(key, P.length);
      mesh.applyBoneTransform(i, source);
      P.push(local(source.clone().applyMatrix4(mesh.matrixWorld)));
      N.push(v());
      const skin = new Map<number, number>();
      for (let k = 0; k < 4; k++) {
        const w = g.attributes.skinWeight.getComponent(i, k), b = g.attributes.skinIndex.getComponent(i, k);
        if (w > 0) skin.set(b, (skin.get(b) ?? 0) + w);
      }
      S.push(skin);
    }
    to[i] = seen.get(key)!;
    N[to[i]].add(normal);
  }
  N.forEach((n) => n.normalize());
  const middles = new Map<string, number>(), out: number[] = [];
  const middle = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`, known = middles.get(key);
    if (known !== undefined) return known;
    const m = P[a].clone().add(P[b]).multiplyScalar(0.5), lift = (i: number) => N[i].clone().multiplyScalar(-m.clone().sub(P[i]).dot(N[i]));
    m.addScaledVector(lift(a).add(lift(b)), 0.36);
    const skin = new Map<number, number>();
    for (const i of [a, b]) for (const [bone, w] of S[i]) skin.set(bone, (skin.get(bone) ?? 0) + w / 2);
    P.push(m);
    N.push(N[a].clone().add(N[b]).normalize());
    S.push(skin);
    middles.set(key, P.length - 1);
    return P.length - 1;
  };
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => to[index.getX(i + k)]);
    if (a === b || b === c || c === a) continue;
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    out.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const position = new Float32Array(P.length * 3), normal = new Float32Array(P.length * 3), joints = new Uint8Array(P.length * 4), weights = new Float32Array(P.length * 4);
  P.forEach((p, i) => {
    p.toArray(position, i * 3);
    N[i].toArray(normal, i * 3);
    const top = [...S[i]].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((t, [, w]) => t + w, 0);
    top.forEach(([b, w], k) => { joints[i * 4 + k] = b; weights[i * 4 + k] = w / all; });
  });
  return { position, normal, joints, weights, index: out };
}
