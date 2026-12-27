import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mix, positionGeometry, smoothstep, step, texture, uv, vec3 } from 'three/tsl';
import type { Matter } from '../craft/matter';
import { ROD, type Items } from '../world/items';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';
import type { Gait } from './gait';

export type Motion = 'frapper' | 'piquer' | 'lancer' | 'ligne' | 'ferrer' | 'manger' | 'prendre' | 'poser';

/** Étape d'un geste : instant (0 à 1), rotation de l'épaule (haut-bas, côté), avancée (x, y, z), cassure du poignet. */
type Key = [t: number, lift: number, turn: number, x: number, y: number, z: number, wrist: number];
interface Move { seconds: number; hit: number; keys: Key[] }

/** Chaque geste s'arme, porte, puis revient. `hit` : l'instant où il fait effet. */
const MOVES: Record<Motion, Move> = {
  frapper: { seconds: 0.72, hit: 0.46, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.62, -0.12, 0.05, 0.03, 0.06, 0.55], [0.46, -0.06, 0.24, -0.09, 0.03, -0.2, -0.85], [0.56, -0.02, 0.2, -0.07, 0.03, -0.16, -0.7], [1, 0, 0, 0, 0, 0, 0]] },
  piquer: { seconds: 0.6, hit: 0.42, keys: [[0, 0, 0, 0, 0, 0, 0], [0.27, 0.06, -0.05, 0.03, 0.02, 0.17, 0.05], [0.42, 0.02, 0.1, -0.08, 0.05, -0.36, -0.06], [0.55, 0.02, 0.1, -0.07, 0.04, -0.32, -0.04], [1, 0, 0, 0, 0, 0, 0]] },
  lancer: { seconds: 0.68, hit: 0.44, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.8, -0.2, 0.08, 0.04, 0.12, 0.5], [0.44, -0.12, 0.2, -0.12, 0.05, -0.26, -0.5], [0.62, -0.5, 0.25, -0.12, -0.08, -0.16, -0.5], [1, 0, 0, 0, 0, 0, 0]] },
  ligne: { seconds: 0.95, hit: 0.5, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.45, -0.15, 0.04, 0.05, 0.1, 0.55], [0.5, -0.12, 0.08, -0.05, 0.02, -0.14, -0.5], [0.66, 0.05, 0.03, -0.02, 0, -0.05, 0.08], [1, 0, 0, 0, 0, 0, 0]] },
  ferrer: { seconds: 0.7, hit: 0, keys: [[0, 0, 0, 0, 0, 0, 0], [0.2, 0.42, -0.1, 0.02, 0.06, 0.1, 0.5], [0.45, 0.34, -0.08, 0.02, 0.05, 0.08, 0.4], [1, 0, 0, 0, 0, 0, 0]] },
  manger: { seconds: 0.95, hit: 0.55, keys: [[0, 0, 0, 0, 0, 0, 0], [0.45, 0.1, 0.1, -0.2, 0.12, 0.2, 0.7], [0.55, 0.1, 0.1, -0.2, 0.1, 0.22, 0.85], [0.66, 0.1, 0.1, -0.2, 0.12, 0.2, 0.7], [1, 0, 0, 0, 0, 0, 0]] },
  prendre: { seconds: 0.48, hit: 0, keys: [[0, 0, 0, 0, 0, 0, 0], [0.38, -0.22, 0.2, -0.12, -0.05, -0.2, -0.4], [1, 0, 0, 0, 0, 0, 0]] },
  poser: { seconds: 0.75, hit: 0.45, keys: [[0, 0, 0, 0, 0, 0, 0], [0.45, -0.32, 0.18, -0.14, -0.06, -0.24, -0.3], [0.58, -0.3, 0.18, -0.14, -0.05, -0.22, -0.3], [1, 0, 0, 0, 0, 0, 0]] },
};

const TURN = new THREE.Quaternion(), ELBOW = new THREE.Vector3();

const ease = (t: number) => t * t * (3 - 2 * t);

/** Pose à l'instant `t` (0 à 1) d'un geste. */
export function poseAt(m: Motion, t: number): number[] {
  const { keys } = MOVES[m];
  const i = Math.max(1, keys.findIndex((k) => k[0] >= t)), a = keys[i - 1], b = keys[i];
  const k = ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  return a.slice(1).map((v, j) => v + (b[j + 1] - v) * k);
}

type Vec = [number, number, number];
/**
 * Comment un objet se tient : point du manche dans la paume, directions de son axe et de son tranchant,
 * et côté où se trouve le coude. Le poing s'aligne sur l'axe : le poignet casse d'autant moins que le coude en est loin.
 */
interface Grip { at: number; along: Vec; edge: Vec; elbow: Vec; scale: number }
const TOOL: Grip = { at: -0.23, along: [-0.3, 0.84, -0.44], edge: [-0.8, 0.05, -0.6], elbow: [0.19, -0.33, 1], scale: 0.62 };
const GRIPS: Partial<Record<NonNullable<Matter['plan']>, Grip>> = {
  hache: TOOL,
  masse: TOOL,
  torche: { ...TOOL, at: -0.2, along: [-0.12, 0.95, -0.28] },
  couteau: { ...TOOL, at: -0.03, along: [-0.42, 0.82, -0.38], edge: [-0.55, -0.55, -0.63], scale: 0.72 },
  lance: { at: -0.2, along: [-0.22, 0.24, -0.95], edge: [0, 1, 0], elbow: [0.32, -0.9, 0.42], scale: 0.62 },
  canne: { at: -ROD / 2 + 0.2, along: [-0.16, 0.6, -0.78], edge: [0, 0.79, 0.61], elbow: [0.8, -0.55, 0.35], scale: 0.62 },
};

/** Articulation du poignet, dans le repère du poing. */
const JOINT = new THREE.Vector3(0.026, -0.002, 0.036);
/** Direction de l'avant-bras tel qu'il est modelé, du poignet vers le coude. */
const LIMB = new THREE.Vector3(0.044, -0.078, 0.234).normalize();
/** Rayons que les doigts savent entourer. */
const [SLIM, BROAD] = [0.008, 0.036];
/** Le manche traverse la paume un peu de biais. */
const SKEW = 0.16;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Centre d'un manche de rayon `r` calé contre la paume, dans le repère du poing. */
const hollow = (r: number) => v(0.0085 - r, 0, -0.012 - r * 0.6);

/** Membre arrondi le long d'une courbe. */
function limb(points: THREE.Vector3[], r0: number, r1: number, sides = 9): THREE.BufferGeometry[] {
  const n = 14, curve = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(curve, n, 1, sides), p = g.attributes.position;
  const c = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (sides + 1)) / n, r = r0 + (r1 - r0) * t;
    curve.getPointAt(t, c);
    q.fromBufferAttribute(p, i).sub(c).multiplyScalar(r).add(c);
    p.setXYZ(i, q.x, q.y, q.z);
  }
  return [g, new THREE.SphereGeometry(r1, sides, 7).translate(...points[points.length - 1].toArray()), new THREE.SphereGeometry(r0, sides, 7).translate(...points[0].toArray())];
}

/** Main droite refermée sur un manche vertical (axe y) de rayon `r`. Même nombre de points quel que soit `r`. */
function fist(r: number): THREE.BufferGeometry {
  const c = hollow(r), around = (R: number, a: number, y: number) => v(c.x + R * Math.cos(a), y, c.z - R * Math.sin(a));
  const parts: THREE.BufferGeometry[] = [
    // Dos de la main et talon de la paume.
    new THREE.SphereGeometry(1, 16, 12).scale(0.0175, 0.043, 0.046).rotateY(0.18).translate(0.027, 0, 0.008),
    new THREE.SphereGeometry(1, 12, 9).scale(0.016, 0.02, 0.026).translate(0.017, 0.013, 0.02),
    // Poignet, pour rejoindre l'avant-bras sans cassure.
    ...limb([v(0.027, -0.002, 0.012), v(0.027, -0.002, 0.026), JOINT], 0.021, 0.0245, 12),
  ];
  /** Ongle au bout d'un doigt, à l'angle `a`. */
  const nail = (R: number, a: number, y: number, wide: number) => {
    const at = around(R, a, y), g = new THREE.SphereGeometry(1, 8, 6).scale(0.0016, wide, wide * 1.25).rotateY(a).translate(at.x, at.y, at.z), t = g.attributes.uv;
    for (let i = 0; i < t.count; i++) t.setX(i, 2);
    return g;
  };
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.0205, thick = [0.0094, 0.0099, 0.0094, 0.0082][i], long = [0.094, 0.102, 0.097, 0.08][i];
    // Première phalange droite, puis le doigt épouse le manche sur ce qui lui reste de longueur.
    const knuckle = v(0.031, y, -0.022), R = r + thick * 0.93, from = 0.75, start = around(R, from, y), first = knuckle.distanceTo(start);
    const to = Math.min(3.9 - i * 0.08, from + (long - first) / R);
    const bend = knuckle.clone().lerp(start, 0.55).add(v(0.006, 0.0005, -0.006));
    parts.push(...limb([knuckle, bend, ...[0, 0.28, 0.52, 0.76, 1].map((k) => around(R, from + (to - from) * k, y - 0.002 * k))], thick * 1.1, thick * 0.84), nail(R + thick * 0.78, to - 0.004 / R, y - 0.002, thick * 0.6));
  }
  // Le pouce ferme de l'autre côté, posé sur l'index quand le manche est mince.
  const R = r + 0.0105 + Math.max(0, 0.026 - r) * 0.55, reach = Math.min(1.75, 0.046 / R);
  parts.push(...limb([v(0.024, 0.01, 0.034), around(R + 0.004, -0.85, 0.032), around(R, -0.85 - reach * 0.55, 0.04), around(R, -0.85 - reach, 0.039)], 0.0135, 0.0092), nail(R + 0.0076, -0.85 - reach + 0.004 / R, 0.041, 0.0062));
  return mergeGeometries(parts);
}

/** Avant-bras et manche de chemise, le poignet à l'origine. */
function armGeometry(): { arm: THREE.BufferGeometry; sleeve: THREE.BufferGeometry } {
  const arm = mergeGeometries(limb([v(0.026, -0.002, 0.036), v(0.034, -0.012, 0.075), v(0.052, -0.04, 0.16), v(0.07, -0.08, 0.27)], 0.0235, 0.036, 12)).translate(-JOINT.x, -JOINT.y, -JOINT.z);
  const sleeve = limb([v(0.052, -0.041, 0.165), v(0.066, -0.07, 0.24), v(0.09, -0.13, 0.42)], 0.043, 0.058, 16)[0];
  // Bord de manche déchiré.
  const p = sleeve.attributes.position;
  for (let i = 0; i < 17; i++) p.setZ(i, p.getZ(i) + 0.016 * Math.sin(i * 2.9) + 0.01 * Math.sin(i * 5.3));
  sleeve.computeVertexNormals();
  sleeve.translate(-JOINT.x, -JOINT.y, -JOINT.z);
  return { arm, sleeve };
}

/** Points d'un objet, dans son propre repère. */
function cloud(object: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    const p = (o as THREE.Mesh).geometry?.attributes.position;
    for (let i = 0; p && i < p.count; i++) out.push(v(0, 0, 0).fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  return out;
}

/** Section d'un objet là où la main se pose : son milieu et son rayon, sans se laisser tromper par une brindille. */
function section(points: THREE.Vector3[], axis: number, at: number): { middle: THREE.Vector3; radius: number } {
  const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
  const near = [...points].sort((p, q) => Math.abs(p.getComponent(axis) - at) - Math.abs(q.getComponent(axis) - at)).slice(0, Math.max(24, points.length * 0.08));
  const pick = (list: number[], k: number) => list.sort((p, q) => p - q)[Math.floor((list.length - 1) * k)];
  const mid = (i: number) => {
    const list = near.map((p) => p.getComponent(i));
    return (pick(list, 0.08) + pick(list, 0.92)) / 2;
  };
  const middle = v(0, 0, 0).setComponent(axis, at).setComponent(b, mid(b)).setComponent(c, mid(c));
  const radius = pick(near.map((p) => Math.hypot(p.getComponent(b) - middle.getComponent(b), p.getComponent(c) - middle.getComponent(c))), 0.6);
  return { middle, radius };
}

/** Pose du poing et de l'objet : tout ce qui change d'une prise à l'autre. */
interface Hold { fist: THREE.Quaternion; elbow: THREE.Vector3; radius: number }

/** Oriente le poing pour que l'axe `along` le traverse, le poignet tourné vers le coude. */
function turnFist(along: THREE.Vector3, elbow: THREE.Vector3): THREE.Quaternion {
  const back = elbow.clone().addScaledVector(along, -elbow.dot(along)).normalize();
  const up = along.clone().multiplyScalar(Math.cos(SKEW)).addScaledVector(back, Math.sin(SKEW)).normalize();
  const z = back.addScaledVector(up, -back.dot(up)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(z), up, z));
}

/** Cale `object` dans la main, à l'échelle et dans le sens où on le tiendrait. */
function grasp(object: THREE.Object3D, { plan, content }: Matter): Hold {
  object.position.set(0, 0, 0);
  object.quaternion.identity();
  object.scale.setScalar(1);
  // Touffe de feuilles : elle n'a pas de bord, on la tient par le cœur.
  const sprig = !plan && Object.keys(content).every((id) => id === 'algue' || id === 'fougere');
  const points = cloud(object), known = plan && GRIPS[plan], grip = known || TOOL;
  const along = v(...grip.along).normalize(), elbow = v(...grip.elbow).normalize();
  const axes: THREE.Vector3[] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];
  let [long, mid] = [0, 1], at = grip.at, scale = grip.scale, edge = v(...grip.edge), rim: number | null = null;
  if (!known) {
    const box = new THREE.Box3().setFromPoints(points), size = box.getSize(v(0, 0, 0)).toArray(), center = box.getCenter(v(0, 0, 0)).toArray();
    const rank = [0, 1, 2].sort((a, b) => size[b] - size[a]), thin = rank[2];
    [long, mid] = rank;
    at = center[long];
    // Sans manche : le plus mince se serre entre la paume et les doigts, le reste dépasse.
    edge = elbow.clone().negate();
    if (size[long] > size[mid] * 2.4) {
      at -= size[long] * 0.12;
      scale = Math.min(0.62, 0.6 / size[long]);
    } else if (size[mid] > 0.3 && size[thin] < size[mid] * 0.4 && !sprig) {
      // Grand et plat : par le bord.
      scale = Math.min(0.46, 0.3 / size[mid]);
      edge = v(-0.65, 0.3, -0.7);
      rim = box.min.getComponent(mid) + 0.02 / scale;
    } else scale = Math.min(0.85, (sprig ? 0.26 : 0.105) / size[mid]);
  }
  const { middle, radius } = section(points, long, at);
  if (rim !== null) middle.setComponent(mid, rim);
  const x = axes[long], z = x.clone().cross(axes[mid]), Z = along.clone().cross(edge).normalize();
  const own = new THREE.Matrix4().makeBasis(x, axes[mid], z), held = new THREE.Matrix4().makeBasis(along, Z.clone().cross(along), Z);
  object.quaternion.setFromRotationMatrix(held.multiply(own.transpose()));
  object.scale.setScalar(scale);
  object.position.copy(middle).multiplyScalar(-scale).applyQuaternion(object.quaternion);
  return { fist: turnFist(along, elbow), elbow, radius: rim !== null || sprig ? 0.012 : Math.min(BROAD, Math.max(SLIM, radius * scale)) };
}

/** La main droite du naufragé, et ce qu'elle tient : elle respire, marche, traîne derrière le regard et agit. */
export class Hand {
  /** À attacher à la caméra ; son pivot est l'épaule. */
  readonly group = new THREE.Group();
  /** Ce que la paume tient. */
  readonly palm = new THREE.Group();
  private readonly wrist = new THREE.Group();
  private readonly forearm = new THREE.Group();
  private move: { motion: Motion; t: number; hit: (() => void) | null } | null = null;
  /** 0 : main baissée hors champ ; 1 : en place. */
  private raised = 0;
  private next: { object: THREE.Object3D | null; matter: Matter | null } | null = null;
  private readonly aim = new THREE.Vector2();
  private readonly lag = new THREE.Vector2();
  private empty = true;
  /** Doigts et paume, à part du poignet : ils s'orientent selon ce qu'ils tiennent. */
  private readonly fingers: THREE.Mesh;
  private grip: Hold = { fist: turnFist(v(...TOOL.along).normalize(), v(...TOOL.elbow).normalize()), elbow: v(...TOOL.elbow).normalize(), radius: 0.014 };
  private readonly open = fist(BROAD);
  private closed = this.open;
  /** Doigts refermés, de 0 à 1. */
  private curl = 0;
  /** Flamme qui reste verticale. */
  private standing: THREE.Object3D | null = null;

  /** Largeur de l'image sur sa hauteur : à l'étroit, la main s'éloigne pour ne pas masquer le monde. */
  aspect = 1.6;

  constructor(tex: Textures, private readonly touch: boolean) {
    const { arm, sleeve } = armGeometry(), skin = this.open.clone();
    const flesh = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 });
    const g: N = positionGeometry, mottle: N = texture(tex.noise, g.xy.add(g.z.mul(0.8)).mul(3.5)), nail: N = step(1.5, (uv() as N).x);
    // Peau salie de sel et de sable, d'un seul tenant du bras aux doigts ; ongles plus pâles, un peu luisants.
    const skinTone: N = mix(vec3(0.35, 0.185, 0.12), vec3(0.45, 0.255, 0.175), mottle.g).mul(mix(vec3(1), vec3(0.78, 0.73, 0.68), smoothstep(0.5, 0.75, mottle.r)));
    flesh.colorNode = mix(skinTone, vec3(0.5, 0.33, 0.26), nail);
    flesh.roughnessNode = mix(0.62, 0.38, nail);
    const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
    cloth.colorNode = mix(vec3(0.055, 0.065, 0.075), vec3(0.15, 0.165, 0.17), (texture(tex.noise, (uv() as N).mul(4)) as N).g);
    this.fingers = new THREE.Mesh(skin, flesh);
    this.fingers.quaternion.copy(this.grip.fist);
    for (const mesh of [this.fingers, new THREE.Mesh(arm, flesh), new THREE.Mesh(sleeve, cloth)]) {
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      (mesh === this.fingers ? this.wrist : this.forearm).add(mesh);
    }
    this.wrist.add(this.palm);
    this.group.add(this.wrist, this.forearm);
  }

  get busy(): boolean {
    return this.move !== null;
  }

  /** Change d'objet : la main descend, l'échange, puis remonte. */
  hold(matter: Matter | null, items: Items): THREE.Object3D | null {
    // Déjà vide : elle finit son geste avant de redescendre.
    if (!matter && this.empty && !this.next) return null;
    const object = matter ? items.mesh(matter) : null;
    object?.traverse((c) => (c.castShadow = false));
    this.next = { object, matter };
    if (this.raised <= 0.02) this.swap();
    return object;
  }

  private swap(): void {
    const { object, matter } = this.next!;
    this.next = null;
    this.empty = !matter;
    this.palm.clear();
    if (!object || !matter) return;
    this.grip = grasp(object, matter);
    this.closed = fist(this.grip.radius);
    this.curl = 0;
    this.fingers.quaternion.copy(this.grip.fist);
    this.palm.position.copy(hollow(this.grip.radius)).applyQuaternion(this.grip.fist);
    this.palm.add(object);
  }

  /** Fixe `child` sur l'objet pris, mais dressé quelle que soit l'inclinaison du manche. */
  upright(child: THREE.Object3D, object: THREE.Object3D): void {
    object.add(child);
    this.standing = child;
  }

  /** Ce qu'elle tenait vient de la quitter. */
  release(): void {
    this.palm.clear();
    this.next = null;
    this.empty = true;
  }

  /** Ouvre ou referme les doigts : la main s'ouvre pour saisir et pour lâcher. */
  private flex(dt: number): void {
    const reaching = this.move?.motion === 'prendre' && this.move.t < 0.36, want = reaching && this.empty ? 0 : this.raised > 0.35 ? 1 : 0;
    if (this.curl === want) return;
    this.curl = want > this.curl ? Math.min(want, this.curl + dt * 6) : Math.max(want, this.curl - dt * 9);
    const k = ease(this.curl), g = this.fingers.geometry;
    for (const name of ['position', 'normal']) {
      const a = this.open.attributes[name].array, b = this.closed.attributes[name].array, out = g.attributes[name].array;
      for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * k;
      g.attributes[name].needsUpdate = true;
    }
  }

  /** Joue un geste ; `hit` est appelé au moment du contact. */
  play(motion: Motion, hit: (() => void) | null = null): void {
    this.move = { motion, t: 0, hit };
    this.fire();
  }

  private fire(): void {
    const m = this.move;
    if (!m?.hit || m.t < MOVES[m.motion].hit) return;
    const hit = m.hit;
    m.hit = null;
    hit();
  }

  update(dt: number, now: number, gait: Gait, forward: THREE.Vector3): void {
    if (this.move) {
      this.move.t += dt / MOVES[this.move.motion].seconds;
      this.fire();
      if (this.move && this.move.t >= 1) this.move = null;
    }
    // Mains vides, au repos : hors champ, on ne se promène pas les bras tendus.
    const wanted = this.next ? 0 : this.empty && !this.move ? 0 : 1;
    this.raised += Math.sign(wanted - this.raised) * Math.min(Math.abs(wanted - this.raised), dt * (this.next ? 7 : 4.5));
    if (this.next && this.raised <= 0.02) this.swap();

    // La main suit le regard avec un temps de retard.
    const yaw = Math.atan2(forward.x, forward.z), pitch = Math.asin(Math.max(-1, Math.min(1, forward.y)));
    const turn = Math.atan2(Math.sin(yaw - this.aim.x), Math.cos(yaw - this.aim.x));
    this.lag.x = Math.max(-0.12, Math.min(0.12, (this.lag.x + turn * 0.5) * Math.exp(-dt * 9)));
    this.lag.y = Math.max(-0.1, Math.min(0.1, (this.lag.y + (pitch - this.aim.y) * 0.5) * Math.exp(-dt * 9)));
    this.aim.set(yaw, pitch);

    const [lift, side, x, y, z, bend] = this.move ? poseAt(this.move.motion, Math.min(1, this.move.t)) : [0, 0, 0, 0, 0, 0];
    const down = 1 - ease(this.raised), hurry = Math.max(0, gait.amount - 1);
    const breath = Math.sin(now * 1.5), narrow = Math.max(0, Math.min(0.6, 1.1 - this.aspect));
    this.group.position.set(0.05, -0.12, 0.02);
    this.group.rotation.set(lift - down * 0.9 - hurry * 0.12 + this.lag.y * 0.6, side + this.lag.x * 0.8, 0);
    // Au tactile, les boutons occupent le coin droit : la main se tient plus au centre.
    this.wrist.position.set(
      (this.touch ? 0.1 : 0.2) + x + gait.sway * 0.011 * (1 + hurry),
      -0.1 - narrow * 0.26 + y + breath * 0.0035 - Math.abs(gait.sway) * 0.011 + gait.dip * 0.35 - down * 0.12,
      -0.47 - narrow * 0.65 + z + gait.sway * 0.008,
    );
    this.wrist.rotation.set(bend + breath * 0.006, gait.sway * 0.02, -0.06 + gait.sway * 0.03);
    this.flex(dt);
    // Le coude suit à moitié : l'avant-bras s'oriente vers lui au lieu de rester raide.
    const joint = this.forearm.position.copy(JOINT).applyQuaternion(this.grip.fist).applyEuler(this.wrist.rotation);
    const pull = ELBOW.set(x, y, z).multiplyScalar(-0.45).addScaledVector(this.grip.elbow, 0.36).normalize();
    this.forearm.quaternion.setFromUnitVectors(LIMB, pull);
    joint.add(this.wrist.position);
    if (this.standing?.parent) this.standing.quaternion.copy(this.standing.parent.getWorldQuaternion(TURN).invert());
  }
}
