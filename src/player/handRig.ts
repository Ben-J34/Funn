import * as THREE from 'three/webgpu';

/** Taille de la main, un peu réduite : près de l'œil, sa vraie taille emplirait l'écran. */
const SIZE = 0.86;
/** Flexion au plus de chaque articulation, de la paume au bout, comptée depuis un doigt tendu. */
const LIMITS = [1.55, 1.85, 1.2];
/** De combien la paume se creuse du côté de l'auriculaire. */
const ARCH = 0.2;
/** Part de la chair qui reste entre l'os et l'objet serré ; le reste s'écrase contre lui. */
const PRESS = 0.74;
/** De combien la paume cède sous le manche. */
const SINK = 0.0045;
/** Place laissée aux plis d'une nappe pincée. */
const FOLD = 0.02;
/** Main détendue, prête à saisir. */
const LOOSE = [0.3, 0.42, 0.28];
const CHAINS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger', 'thumb'];
const THUMB = 4;
/** Le manche traverse la paume de biais : de la base de l'index vers le talon de la main. */
export const SKEW = 0.3;
/** Direction du manche dans le repère du poing. */
const WAY = new THREE.Vector3(0.13, Math.cos(SKEW), -Math.sin(SKEW)).normalize();

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Un doigt : ses articulations au repos (la dernière est le bout de la chair) et l'axe autour duquel il plie. */
interface Chain { joints: THREE.Vector3[]; axis: THREE.Vector3; bones: number[]; fan: number; /** Demi-épaisseur de la chair, au milieu du doigt et sous chaque phalange. */ flesh: number; pads: number[]; /** Flexion déjà prise au repos. */ held: number[] }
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
 * Bras droit articulé, façonné par `tools/bras.py`, dans le repère du poing :
 * y va de l'auriculaire à l'index, z vers le poignet, x sort par le dos de la main.
 * Chaque pose est calculée une fois sur le processeur ; ensuite, ce n'est qu'un maillage ordinaire.
 */
export class HandRig {
  readonly geometry = new THREE.BufferGeometry();
  /** Articulation du poignet, et direction du coude au repos. */
  readonly wrist: THREE.Vector3;
  readonly fore: THREE.Vector3;
  /** Main détendue. */
  readonly open: Pose;
  private readonly chains: Chain[];
  private readonly rest: Float32Array;
  private readonly restNormal: Float32Array;
  private readonly joints: Uint8Array;
  private readonly weights: Float32Array;
  private readonly bones: Bone[];
  /** Points que les doigts entraînent ; les autres ne bougent jamais sur le processeur. */
  private readonly moving: number[] = [];
  /** Peau de la paume, contre laquelle le manche s'appuie, et sa place pour chaque rayon déjà demandé. */
  private readonly hide: number[] = [];
  private readonly hollows = new Map<number, THREE.Vector3>();
  /** Surface de la paume, à l'endroit où passe un manche. */
  private readonly palm = v(0.0125, 0, -0.012);

  constructor(mesh: THREE.SkinnedMesh) {
    mesh.updateWorldMatrix(true, true);
    const names = mesh.skeleton.bones.map((b) => b.name), at = (n: string) => mesh.skeleton.bones[names.indexOf(n)].getWorldPosition(v());
    const knuckle = at('middle-finger-phalanx-proximal'), z = at('wrist').sub(knuckle).normalize();
    const y = at('index-finger-phalanx-proximal').sub(at('pinky-finger-phalanx-proximal'));
    y.addScaledVector(z, -y.dot(z)).normalize();
    const x = y.clone().cross(z), turn = new THREE.Matrix4().makeBasis(x, y, z).transpose();
    const g0 = mesh.geometry.attributes, count = g0.position.count, raw = (i: number) => mesh.applyBoneTransform(i, v().fromBufferAttribute(g0.position as THREE.BufferAttribute, i)).applyMatrix4(mesh.matrixWorld), away = (p: THREE.Vector3) => p.sub(knuckle).applyMatrix4(turn);
    // Le manche passe juste sous les articulations des doigts : la chair de la paume, à cet endroit, dit où.
    const under = Array.from({ length: count }, (_, i) => away(raw(i))).filter((p) => Math.abs(p.y + 0.007) < 0.012 && Math.abs(p.z + 0.002) < 0.008 && p.x < 0).map((p) => p.x).sort((a, b) => a - b);
    const origin = knuckle.clone().addScaledVector(z, -0.002).addScaledVector(y, -0.007).addScaledVector(x, under[under.length >> 1]);
    const local = (p: THREE.Vector3) => p.sub(origin).applyMatrix4(turn).multiplyScalar(SIZE).add(this.palm);
    this.wrist = local(at('wrist'));
    // Une main qui tient se creuse : l'annulaire et l'auriculaire avancent vers le pouce, avec leur part de paume.
    const heel = this.wrist.z - 0.012, deep = (y: number) => { const t = Math.min(1, Math.max(0, (0.002 - y) / 0.036)); return ARCH * t * t * (3 - 2 * t); };
    const cupped = new Map(names.map((n) => { const f = CHAINS.findIndex((c) => n.startsWith(c)); return [n, f < 0 || f === THUMB ? 0 : deep(local(at(`${CHAINS[f]}-phalanx-proximal`)).y)]; }));
    const roll = (p: THREE.Vector3, a: number, from = heel) => { const x = p.x - 0.028, z = p.z - from; return p.set(0.028 + x * Math.cos(a) + z * Math.sin(a), p.y, from - x * Math.sin(a) + z * Math.cos(a)); };
    const spot = (n: string) => roll(local(at(n)), cupped.get(n)!);
    this.fore = local(at('elbow')).sub(this.wrist).normalize();

    this.rest = new Float32Array(count * 3);
    this.restNormal = new Float32Array(count * 3);
    this.joints = new Uint8Array(count * 4);
    this.weights = new Float32Array(count * 4);
    const bend = new Float32Array(count), n = v(), far = v();
    for (let i = 0; i < count; i++) {
      const p = local(raw(i));
      n.fromBufferAttribute(g0.normal as THREE.BufferAttribute, i).transformDirection(mesh.matrixWorld).applyMatrix4(turn);
      let moves = p.z < this.wrist.z - 0.03, cup = 0, digital = false;
      if (p.z < heel) for (let k = 0; k < 4; k++) {
        const w = g0.skinWeight.getComponent(i, k), name = names[g0.skinIndex.getComponent(i, k)];
        cup += w * (/thumb/.test(name) ? 0 : /finger/.test(name) ? cupped.get(name)! : deep(p.y));
      }
      roll(p, cup).toArray(this.rest, i * 3);
      roll(far.copy(n).add(v(0.028, 0, 0)), cup, 0).sub(v(0.028, 0, 0)).normalize().toArray(this.restNormal, i * 3);
      for (let k = 0; k < 4; k++) {
        const w = g0.skinWeight.getComponent(i, k), b = g0.skinIndex.getComponent(i, k);
        [this.joints[i * 4 + k], this.weights[i * 4 + k]] = [b, w];
        moves ||= w > 0 && /thumb|finger/.test(names[b]);
        digital ||= w > 0.4 && /thumb|finger/.test(names[b]);
      }
      if (moves) this.moving.push(i);
      if (this.rest[i * 3] < 0.02 && this.rest[i * 3 + 2] > -0.012 && this.rest[i * 3 + 2] < heel - 0.02 && Math.abs(this.rest[i * 3 + 1] + 0.012) < 0.03 && !digital) this.hide.push(i);
      // L'avant-bras suit le coude ; le poignet plie sur quelques centimètres.
      const t = Math.min(1, Math.max(0, (p.sub(this.wrist).dot(this.fore) / SIZE + 0.035) / 0.085));
      bend[i] = t * t * (3 - 2 * t);
    }
    this.bones = names.map((n) => ({ turn: new THREE.Quaternion(), from: spot(n), to: spot(n) }));

    this.chains = CHAINS.map((name, f) => {
      const parts = (f === THUMB ? ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'] : ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']).map((p) => `${name}-${p}`);
      const joints = parts.map(spot), bones = parts.map((n) => names.indexOf(n));
      const last = joints[3].clone().sub(joints[2]).normalize(), axis = spot(`${name}-axis`).sub(joints[2]).normalize();
      // L'os du bout s'arrête au milieu de la pulpe : on le prolonge jusqu'à la peau.
      let end = 0;
      const p = v();
      for (let i = 0; i < this.rest.length / 3; i++) if (this.joints[i * 4] === bones[3] || this.joints[i * 4] === bones[2]) end = Math.max(end, p.fromArray(this.rest, i * 3).sub(joints[2]).dot(last));
      joints[3].copy(joints[2]).addScaledVector(last, end);
      const d = joints[1].clone().sub(joints[0]);
      // Épaisseur de la chair côté paume, phalange par phalange : la pulpe est plus épaisse que le dos.
      const thick: number[][] = [[], [], []], along = v();
      for (let i = 0; i < this.rest.length / 3; i++) {
        const s = bones.indexOf(this.joints[i * 4]);
        if (s < 0 || s > 2) continue;
        along.copy(joints[s + 1]).sub(joints[s]);
        p.fromArray(this.rest, i * 3).sub(joints[s]);
        const t = p.dot(along) / along.lengthSq(), off = p.addScaledVector(along, -t), deep = -off.dot(along.normalize().cross(axis));
        if (t > (s ? 0.05 : 0.45) && t < 0.95 && deep > off.length() * 0.75) thick[s].push(off.length());
      }
      const flesh = thick.map((t) => t.sort((a, b) => a - b)[Math.floor(t.length * 0.6)] ?? 0.008);
      // Un doigt au repos est déjà un peu plié.
      const way = [0, 1, 2].map((s) => joints[s + 1].clone().sub(joints[s]).normalize()), turned = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(a.clone().cross(b).dot(axis), a.dot(b));
      return { joints, axis, bones, fan: f === THUMB ? 0 : Math.atan2(d.y, -d.z), flesh: flesh[1], pads: flesh, held: [Math.asin(-way[0].x), turned(way[0], way[1]), turned(way[1], way[2])] };
    });
    this.open = [...[0, 1, 2, 3].map((f) => LOOSE.map((a, j) => a * (1 + f * 0.12) - this.chains[f].held[j])), [0, 0.12, -0.1, 0.12, 0.2]];

    const g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(this.rest.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.restNormal.slice(), 3));
    g.setAttribute('rest', new THREE.BufferAttribute(this.rest, 3));
    g.setAttribute('limb', new THREE.BufferAttribute(this.describe(count), 4));
    g.setAttribute('grain', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => this.rest[(i >> 1) * 3 + (i & 1)] + this.rest[(i >> 1) * 3 + 2] * (i & 1 ? 1 : 0.8)), 2));
    g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => g0.uv.getComponent(i >> 1, i & 1)), 2));
    g.setAttribute('bend', new THREE.BufferAttribute(bend, 1));
    g.setIndex(Array.from(mesh.geometry.getIndex()!.array));
  }

  /**
   * Point d'un manche de rayon `r` calé au creux de la main. Il est assez loin derrière les articulations
   * pour que les doigts en fassent le tour : plus près, ils resteraient droits et la paume à plat.
   */
  hollow(r: number): THREE.Vector3 {
    let c = this.hollows.get(r);
    if (c) return c.clone();
    const { joints, pads } = this.chains[1], a = 1.42 - 0.6 * Math.min(1, Math.max(0, (r - 0.008) / 0.028)), p = v();
    c = v(this.palm.x - r);
    // La profondeur dépend de la distance à la paume, et l'inverse : quelques tours suffisent.
    for (let turn = 0; turn < 4; turn++) {
      c.z = joints[0].z + (r + pads[0] * PRESS - (joints[0].x - c.x) * Math.cos(a)) / Math.sin(a);
      let x = Infinity;
      for (const i of this.hide) {
        p.fromArray(this.rest, i * 3);
        const t = p.y / WAY.y, off = p.z - c.z - WAY.z * t, room = (r - SINK) ** 2 - off * off;
        if (room > 0) x = Math.min(x, p.x - WAY.x * t - Math.sqrt(room));
      }
      if (x < Infinity) c.x = x;
    }
    this.hollows.set(r, c);
    return c.clone();
  }

  /** Distance d'un point à un manche de rayon `r` tenu en main. */
  gap(p: THREE.Vector3, r: number): number {
    return this.gauge(r, null)(p);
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
      q.copy(joints[s]).addScaledVector(d, along - s).sub(p).negate().divideScalar(this.chains[best].flesh);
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
      const shut = Math.min(1, (a[0] + a[1]) / 1.1);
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
  private gauge(r: number, sheet: THREE.Vector3 | null, c = this.hollow(r)): (p: THREE.Vector3) => number {
    const d = v();
    if (!sheet) return (p) => d.copy(p).sub(c).addScaledVector(WAY, -d.dot(WAY)).length() - r;
    const n = WAY.clone().cross(sheet).normalize();
    return (p) => Math.abs(d.copy(p).sub(c).dot(n)) - r;
  }

  /** Referme la main sur ce qu'elle tient : chaque phalange plie jusqu'à toucher, puis la suivante. */
  close(r: number, sheet: THREE.Vector3 | null = null): Pose {
    // Une étoffe ondule : les doigts lui laissent de la place.
    const gauge = this.gauge(sheet ? r + FOLD : r, sheet, this.hollow(r)), pose: Pose = [], held: { points: THREE.Vector3[]; flesh: number }[] = [], p = v();
    for (let f = 0; f < 4; f++) {
      const { flesh, pads, held: rest } = this.chains[f], a = rest.map((h) => -h);
      for (let j = 0; j < 3; j++) {
        const clear = () => {
          const points = this.bend(f, a);
          // La dernière phalange compte entière : sa pulpe s'écrase à peine sur l'objet.
          for (let s = j; s < 3; s++) for (let k = 1; k <= 5; k++) {
            p.copy(points[s]).lerp(points[s + 1], k / 5 - (s === 2 ? 0.12 : 0));
            // Près de l'articulation, la phalange est déjà contre l'objet : c'est son bout qui dit quand s'arrêter.
            if (s === j && gauge(p) < pads[s] * (j && k < 3 ? 0.45 : PRESS)) return false;
            // Le bout du doigt vient se poser sur la paume, il n'y entre pas.
            if (s === 2 && p.z > this.chains[f].joints[0].z && p.x > this.palm.x - flesh * 0.8) return false;
          }
          return true;
        };
        while (a[j] < LIMITS[j] - rest[j] && clear()) a[j] += 0.03;
      }
      // L'auriculaire suit l'annulaire : seul, il s'arrêterait au premier contact et resterait tendu.
      if (f === 3 && !sheet) for (let t = 1; t > 0; t -= 0.1) {
        const b = a.map((x, j) => x + Math.max(0, pose[2][j] * 0.85 - x) * t), points = this.bend(f, b);
        let room = true;
        for (let s = 0; s < 3; s++) for (let k = 1; k <= 5; k++) room &&= gauge(p.copy(points[s]).lerp(points[s + 1], k / 5)) > pads[s] * 0.2;
        if (room) { a.splice(0, 3, ...b); break; }
      }
      pose.push(a);
      held.push({ points: this.bend(f, a), flesh });
    }
    pose.push(this.oppose(r, sheet, held));
    return pose;
  }

  /** Le pouce cherche sa place : la pulpe sur l'objet ou sur les doigts, sans rien traverser. */
  private oppose(r: number, sheet: THREE.Vector3 | null, held: { points: THREE.Vector3[]; flesh: number }[]): Angles {
    const flesh = this.chains[THUMB].flesh * 0.74, p = v(), c = this.hollow(r), gauge = this.gauge(r, sheet), goal = v(c.x - (r + flesh) * 0.96, 0.011, c.z - (r + flesh) * 0.1);
    if (sheet) goal.copy(c).addScaledVector(sheet, 0.035).add(v(sheet.z, 0, -sheet.x).normalize().multiplyScalar(r + flesh)).setY(0.012);
    // Sur un manche fin, les doigts sont déjà passés devant : le pouce se couche sur eux.
    else if (r < 0.0125) for (const o of held.slice(0, 2)) for (const q of o.points) if (Math.abs(q.z - goal.z) < 0.016) goal.x = Math.min(goal.x, q.x - o.flesh - flesh);
    const low = [-1.2, -1.3, -1.3, -0.25, -0.3], high = [1.2, 1.4, 1.3, 0.8, 1];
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
      return sum + a.reduce((t, x, i) => t + x * x * (i < 3 ? 4e-6 : 7e-6), 0) + ((a[3] - 0.45) ** 2 + (a[4] - 0.75) ** 2) * 3e-5;
    };
    let best: Angles = [], least = Infinity;
    // Plusieurs départs : un seul resterait parfois coincé derrière un doigt.
    for (const start of [[0.05, 0.5, -0.3, 0.3, 0.4], [-0.4, 0.8, 0.2, 0.2, 0.3], [0.3, 0.3, -0.7, 0.5, 0.6], [-0.2, 0.2, 0.4, 0.5, 0.7], [0.4, -0.7, 0.6, 0.1, 0.2], [-0.5, 1, -0.8, 0, 0.1]]) {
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
      if (this.rest[i * 3 + 2] > this.wrist.z) continue;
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
          if (digit(i) && toSegment(m.copy(p).addScaledVector(n, -0.006), points[s], points[s + 1]) < this.chains[f].flesh * 1.12) return;
          gap = Math.min(gap, toSegment(p, points[s], points[s + 1]) - this.chains[f].flesh);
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

  /** Donne cette pose au maillage. `held` : le manche ou la nappe contre quoi la chair s'écrase. */
  pose(pose: Pose, held?: { radius: number; sheet?: THREE.Vector3 }): void {
    this.write(pose);
    if (held) this.press(held.radius, held.sheet ?? null);
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true;
  }

  /** Repousse à la surface de l'objet la peau qui y entrerait : la pulpe s'aplatit, la paume épouse le manche. */
  private press(r: number, sheet: THREE.Vector3 | null): void {
    const position = this.geometry.attributes.position.array as Float32Array, c = this.hollow(r), p = v(), away = v();
    const n = sheet && WAY.clone().cross(sheet).normalize();
    for (const i of this.moving) {
      away.copy(p.fromArray(position, i * 3)).sub(c);
      if (n) away.copy(n).multiplyScalar(away.dot(n));
      else away.addScaledVector(WAY, -away.dot(WAY));
      const far = away.length(), into = r - far;
      if (into > 0 && into < r * 0.9) p.addScaledVector(away, into / far).toArray(position, i * 3);
    }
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
    for (const i of this.moving) {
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
