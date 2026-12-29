import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Matter } from '../craft/matter';
import { ROD, type Items } from '../world/items';
import type { Models } from '../world/models';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';
import type { Gait } from './gait';
import { HandRig, SKEW, type Pose } from './handRig';
import { skinMaterial } from './skin';

export type Motion = 'frapper' | 'piquer' | 'lancer' | 'darder' | 'ligne' | 'ferrer' | 'manger' | 'prendre' | 'poser' | 'ramer' | 'saluer' | 'affuter';

/** Étape d'un geste : instant (0 à 1), rotation de l'épaule (haut-bas, côté), avancée (x, y, z), cassure du poignet. */
type Key = [t: number, lift: number, turn: number, x: number, y: number, z: number, wrist: number];
interface Move { seconds: number; hit: number; keys: Key[] }

/** Chaque geste s'arme, porte, puis revient. `hit` : l'instant où il fait effet. */
export const MOVES: Record<Motion, Move> = {
  frapper: { seconds: 0.72, hit: 0.46, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.62, -0.12, 0.05, 0.03, 0.06, 0.55], [0.46, -0.06, 0.24, -0.09, 0.03, -0.2, -0.85], [0.56, -0.02, 0.2, -0.07, 0.03, -0.16, -0.7], [1, 0, 0, 0, 0, 0, 0]] },
  piquer: { seconds: 0.6, hit: 0.42, keys: [[0, 0, 0, 0, 0, 0, 0], [0.27, 0.06, -0.05, 0.03, 0.02, 0.17, 0.05], [0.42, 0.02, 0.1, -0.08, 0.02, -0.2, -0.04], [0.55, 0.02, 0.1, -0.07, 0.015, -0.17, -0.03], [1, 0, 0, 0, 0, 0, 0]] },
  lancer: { seconds: 0.68, hit: 0.44, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.8, -0.2, 0.08, 0.04, 0.12, 0.5], [0.44, -0.12, 0.2, -0.12, 0.05, -0.26, -0.5], [0.62, -0.5, 0.25, -0.12, -0.08, -0.16, -0.5], [1, 0, 0, 0, 0, 0, 0]] },
  // La lance reste pointée devant : le poignet défait ce que l'épaule lève.
  darder: { seconds: 0.7, hit: 0.46, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.3, -0.1, 0.06, 0.1, 0.2, -0.24], [0.46, 0.06, 0.12, -0.08, 0.06, -0.18, -0.06], [0.64, -0.3, 0.2, -0.1, -0.08, -0.12, -0.1], [1, 0, 0, 0, 0, 0, 0]] },
  ligne: { seconds: 0.95, hit: 0.5, keys: [[0, 0, 0, 0, 0, 0, 0], [0.32, 0.45, -0.15, 0.04, 0.05, 0.1, 0.55], [0.5, -0.12, 0.08, -0.05, 0.02, -0.14, -0.5], [0.66, 0.05, 0.03, -0.02, 0, -0.05, 0.08], [1, 0, 0, 0, 0, 0, 0]] },
  ferrer: { seconds: 0.7, hit: 0, keys: [[0, 0, 0, 0, 0, 0, 0], [0.2, 0.42, -0.1, 0.02, 0.06, 0.1, 0.5], [0.45, 0.34, -0.08, 0.02, 0.05, 0.08, 0.4], [1, 0, 0, 0, 0, 0, 0]] },
  manger: { seconds: 0.95, hit: 0.55, keys: [[0, 0, 0, 0, 0, 0, 0], [0.45, 0.1, 0.1, -0.2, 0.12, 0.2, 0.7], [0.55, 0.1, 0.1, -0.2, 0.1, 0.22, 0.85], [0.66, 0.1, 0.1, -0.2, 0.12, 0.2, 0.7], [1, 0, 0, 0, 0, 0, 0]] },
  prendre: { seconds: 0.48, hit: 0, keys: [[0, 0, 0, 0, 0, 0, 0], [0.38, -0.22, 0.2, -0.12, -0.05, -0.2, -0.4], [1, 0, 0, 0, 0, 0, 0]] },
  ramer: { seconds: 1.5, hit: 0.42, keys: [[0, 0, 0, 0, 0, 0, 0], [0.28, 0.1, 0.16, -0.03, 0.04, -0.12, 0.12], [0.42, -0.02, 0.12, -0.02, -0.03, -0.12, -0.12], [0.76, -0.03, -0.2, 0.03, -0.03, 0, -0.14], [0.87, 0.07, -0.16, 0.03, 0.03, 0, 0.06], [1, 0, 0, 0, 0, 0, 0]] },
  saluer: { seconds: 1.7, hit: 0.35, keys: [[0, -0.35, 0, 0, -0.12, 0, -0.5], [0.26, 0.04, 0, -0.02, 0.03, -0.06, 0.05], [0.4, 0.05, 0.07, -0.02, 0.035, -0.06, 0.08], [0.55, 0.05, -0.05, -0.02, 0.035, -0.06, 0.08], [0.72, 0.04, 0.02, -0.02, 0.03, -0.06, 0.05], [1, -0.35, 0, 0, -0.12, 0, -0.5]] },
  // Deux allers-retours, la lame couchée contre la pierre.
  affuter: { seconds: 1.3, hit: 0.7, keys: [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.26, 0.2, -0.12, -0.05, -0.2, -0.3], [0.36, -0.3, 0.14, -0.05, -0.06, -0.24, -0.34], [0.52, -0.26, 0.2, -0.13, -0.05, -0.2, -0.3], [0.7, -0.3, 0.14, -0.05, -0.06, -0.24, -0.34], [1, 0, 0, 0, 0, 0, 0]] },
  poser: { seconds: 0.75, hit: 0.45, keys: [[0, 0, 0, 0, 0, 0, 0], [0.45, -0.32, 0.18, -0.14, -0.06, -0.24, -0.3], [0.58, -0.3, 0.18, -0.14, -0.05, -0.22, -0.3], [1, 0, 0, 0, 0, 0, 0]] },
};

const TURN = new THREE.Quaternion(), SWING = new THREE.Quaternion(), ELBOW = new THREE.Vector3();

/** Cassure du poignet à ne jamais dépasser. */
const STIFF = 0.62;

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
interface Grip { at: number; along: Vec; edge: Vec; elbow: Vec; scale: number; /** Se tient par le haut, comme une anse. */ hung?: true }
const TOOL: Grip = { at: -0.23, along: [-0.45, 0.8, -0.3], edge: [-0.8, 0.05, -0.6], elbow: [0.05, -0.6, 0.8], scale: 0.62 };
export const GRIPS: Partial<Record<NonNullable<Matter['plan']>, Grip>> = {
  hache: TOOL,
  coupecoupe: { ...TOOL, at: -0.32 },
  masse: TOOL,
  cognee: TOOL,
  houe: TOOL,
  pic: TOOL,
  torche: { ...TOOL, at: -0.2, along: [-0.26, 0.93, -0.24] },
  couteau: { ...TOOL, at: -0.03, along: [-0.48, 0.78, -0.38], edge: [-0.55, -0.55, -0.63], scale: 0.72 },
  lance: { at: -0.2, along: [-0.22, 0.24, -0.95], edge: [0, 1, 0], elbow: [0.62, -0.5, 0.6], scale: 0.62 },
  rame: { at: -0.36, along: [-0.44, -0.3, -0.85], edge: [0.3, 0.85, -0.42], elbow: [0.25, -0.78, 0.55], scale: 0.62 },
  pelle: { ...TOOL, at: -0.12 },
  fanal: { ...TOOL, at: -0.18, along: [-0.24, 0.92, -0.26] },
  longuevue: { at: 0.06, along: [-0.3, 0.3, -0.9], edge: [0, 1, 0], elbow: [0.6, -0.5, 0.6], scale: 0.72 },
  panier: { at: 0, along: [-0.85, 0.05, -0.52], edge: [0, 1, 0], elbow: [0.35, -0.4, 0.85], scale: 0.5, hung: true },
  canne: { at: -ROD / 2 + 0.2, along: [-0.32, 0.76, -0.56], edge: [0, 0.6, 0.8], elbow: [0.1, -0.75, 0.55], scale: 0.62 },
};

/** Mains vides : prête à prendre, ou levée, paume vers l'autre et doigts en l'air. */
const BARE = { prendre: TOOL, saluer: { ...TOOL, along: [-0.95, 0.12, -0.12], elbow: [0.22, -0.95, 0.3] } satisfies Grip };

/** Rayons que les doigts savent entourer. */
const [SLIM, BROAD] = [0.008, 0.036];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Points de chaque pièce d'un objet, dans le repère de l'objet. */
function cloud(object: THREE.Object3D): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = [];
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    const p = (o as THREE.Mesh).geometry?.attributes.position;
    if (p) out.push(Array.from({ length: p.count }, (_, i) => v(0, 0, 0).fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)));
  });
  return out;
}

/** Section d'un objet là où la main se pose : son milieu et son rayon, sans se laisser tromper par une brindille. */
function section(parts: THREE.Vector3[][], axis: number, at: number): { middle: THREE.Vector3; radius: number } {
  const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
  // Seules comptent les pièces qui passent dans la main, pas la ligature d'à côté.
  const through = parts.filter((part) => part.some((p) => p.getComponent(axis) < at) && part.some((p) => p.getComponent(axis) > at));
  const points = (through.length ? through : parts).flat();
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
interface Hold { fist: THREE.Quaternion; elbow: THREE.Vector3; radius: number; sheet?: THREE.Vector3 }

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
  const parts = cloud(object), known = plan && GRIPS[plan], grip = known || TOOL;
  const along = v(...grip.along).normalize(), elbow = v(...grip.elbow).normalize();
  const axes: THREE.Vector3[] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];
  let [long, mid] = [0, 1], at = grip.at, scale = grip.scale, edge = v(...grip.edge), rim: number | null = null;
  if (!known) {
    const box = new THREE.Box3().setFromPoints(parts.flat()), size = box.getSize(v(0, 0, 0)).toArray(), center = box.getCenter(v(0, 0, 0)).toArray();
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
  const { middle, radius } = section(parts, long, at);
  if (known && known.hung) middle.set(0, Math.max(...parts.flat().map((p) => p.y)) - 0.013, 0);
  if (rim !== null) middle.setComponent(mid, rim);
  // Trop gros pour les doigts : on le tient un peu plus loin de l'œil.
  else if (!known && !sprig) scale = Math.min(scale, BROAD / radius);
  const x = axes[long], z = x.clone().cross(axes[mid]), Z = along.clone().cross(edge).normalize();
  const own = new THREE.Matrix4().makeBasis(x, axes[mid], z), held = new THREE.Matrix4().makeBasis(along, Z.clone().cross(along), Z);
  object.quaternion.setFromRotationMatrix(held.multiply(own.transpose()));
  object.scale.setScalar(scale);
  object.position.copy(middle).multiplyScalar(-scale).applyQuaternion(object.quaternion);
  const turned = turnFist(along, elbow);
  return { fist: turned, elbow, sheet: rim === null ? undefined : edge.normalize().applyQuaternion(turned.clone().invert()), radius: rim !== null ? 0.003 : known && known.hung ? 0.0095 : sprig ? 0.012 : Math.min(BROAD, Math.max(SLIM, radius * scale)) };
}

/** La main droite du naufragé, et ce qu'elle tient : elle respire, marche, traîne derrière le regard et agit. */
export class Hand {
  /** À attacher à la caméra ; son pivot est l'épaule. */
  readonly group = new THREE.Group();
  /** Ce que la paume tient. */
  readonly palm = new THREE.Group();
  private readonly wrist = new THREE.Group();
  /** Flexion du poignet, lue par le shader : axe et angle, dans le repère du poing. */
  private readonly bend = { axis: uniform(new THREE.Vector3(1, 0, 0)) as N, angle: uniform(0) as N };
  private move: { motion: Motion; t: number; hit: (() => void) | null } | null = null;
  /** 0 : main baissée hors champ ; 1 : en place. */
  private raised = 0;
  private next: { object: THREE.Object3D | null; matter: Matter | null } | null = null;
  private readonly aim = new THREE.Vector2();
  private readonly lag = new THREE.Vector2();
  private empty = true;
  /** La main, tournée selon la prise. */
  private readonly fingers = new THREE.Group();
  private grip: Hold = { fist: turnFist(v(...TOOL.along).normalize(), v(...TOOL.elbow).normalize()), elbow: v(...TOOL.elbow).normalize(), radius: 0.014 };
  /** Absente si son modèle n'a pas pu être chargé : l'objet se tient alors seul. */
  private readonly rig: HandRig | null;
  private closed: Pose = [];
  /** Doigts refermés, de 0 à 1. */
  private curl = 0;
  /** Flamme qui reste verticale. */
  private standing: THREE.Object3D | null = null;

  /** Effort que l'objet tenu demande, de 0 à 1 : le bras se lève et tremble. */
  strain = 0;

  /** Largeur de l'image sur sa hauteur : à l'étroit, la main s'éloigne pour ne pas masquer le monde. */
  aspect = 1.6;

  constructor(tex: Textures, { main, peau }: Models, private readonly touch: boolean) {
    this.rig = main && peau ? new HandRig(main) : null;
    this.wrist.add(this.fingers, this.palm);
    this.group.add(this.wrist);
    if (!this.rig) return;
    const mesh = new THREE.Mesh(this.rig.geometry, skinMaterial(tex, peau!, this.rig.wrist, this.bend));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.fingers.add(mesh);
    this.fingers.quaternion.copy(this.grip.fist);
    this.closed = this.rig.close(this.grip.radius);
    this.rig.pose(this.rig.open);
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
    if (!object || !matter) return this.bare(TOOL);
    this.grip = grasp(object, matter);
    this.fingers.quaternion.copy(this.grip.fist);
    this.curl = 0;
    if (this.rig) {
      this.closed = this.rig.close(this.grip.radius, this.grip.sheet);
      this.rig.shadow(this.closed, this.grip.radius, this.grip.sheet);
      this.rig.pose(this.rig.open);
      this.palm.position.copy(this.rig.hollow(this.grip.radius)).applyQuaternion(this.grip.fist);
    }
    this.palm.add(object);
  }

  /** Rend à la main vide sa propre pose, au lieu de celle du dernier objet tenu. */
  private bare({ along, elbow }: Grip): void {
    const toward = v(...elbow).normalize();
    this.grip = { fist: turnFist(v(...along).normalize(), toward), elbow: toward, radius: 0.014 };
    this.fingers.quaternion.copy(this.grip.fist);
    if (!this.rig) return;
    this.closed = this.rig.close(this.grip.radius);
    this.curl = 0;
    this.rig.pose(this.rig.open);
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
    const reaching = this.move && this.empty && (this.move.motion !== 'prendre' || this.move.t < 0.36), want = !reaching && this.raised > 0.35 ? 1 : 0;
    if (this.curl === want || !this.rig) return;
    this.curl = want > this.curl ? Math.min(want, this.curl + dt * 4.5) : Math.max(want, this.curl - dt * 8);
    this.rig.pose(HandRig.between(this.rig.open, this.closed, this.curl), this.grip);
  }

  /** Joue un geste ; `hit` est appelé au moment du contact. */
  play(motion: Motion, hit: (() => void) | null = null): void {
    if (this.empty && !this.next) this.bare(motion === 'saluer' ? BARE.saluer : BARE.prendre);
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
    const { strain } = this, shiver = strain > 0.55 ? (strain - 0.55) * 0.035 * Math.sin(now * 31) : 0;
    this.group.rotation.set(lift + strain * 0.2 + shiver - down * 0.9 - hurry * 0.12 + this.lag.y * 0.6, side + this.lag.x * 0.8, 0);
    // Au tactile, les boutons occupent le coin droit : la main se tient plus au centre.
    this.wrist.position.set(
      (this.touch ? 0.1 : 0.2) + x + gait.sway * 0.011 * (1 + hurry),
      -0.1 - narrow * 0.26 + y + breath * 0.0035 - Math.abs(gait.sway) * 0.011 + gait.dip * 0.35 - down * 0.12,
      -0.47 - narrow * 0.65 + z + gait.sway * 0.008,
    );
    this.wrist.rotation.set(bend + breath * 0.006, gait.sway * 0.02, -0.06 + gait.sway * 0.03);
    this.flex(dt);
    if (this.rig) {
      // Le coude suit à moitié : l'avant-bras s'oriente vers lui au lieu de rester raide.
      const pull = ELBOW.set(x, y, z).multiplyScalar(-0.45).addScaledVector(this.grip.elbow, 0.36).normalize();
      pull.applyQuaternion(SWING.copy(this.wrist.quaternion).multiply(this.grip.fist).invert());
      const wide = this.rig.fore.angleTo(pull), angle = Math.min(STIFF, wide), axis = this.bend.axis.value as THREE.Vector3;
      if (wide > 1e-3) axis.crossVectors(this.rig.fore, pull).normalize();
      this.bend.angle.value = angle;
      // Poignet en butée : c'est toute la main qui tourne. Sinon l'avant-bras remonterait vers l'œil, qui le trancherait.
      if (wide > angle) this.wrist.quaternion.multiply(SWING.setFromAxisAngle(ELBOW.copy(axis).applyQuaternion(this.grip.fist), wide - angle));
    }
    if (this.standing?.parent) this.standing.quaternion.copy(this.standing.parent.getWorldQuaternion(TURN).invert());
  }
}
