import * as THREE from 'three/webgpu';
import { mix, normalMap, texture, uv, vec2, vec3 } from 'three/tsl';
import type { Matter } from '../craft/matter';
import { ROD, type Items } from '../world/items';
import { gain } from '../world/materials';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';
import type { Gait } from './gait';
import { HandRig, type Pose } from './handRig';
import { skinMaterial } from './skin';

export type Motion = 'frapper' | 'piquer' | 'lancer' | 'ligne' | 'ferrer' | 'manger' | 'prendre' | 'poser' | 'ramer' | 'saluer';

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
  ramer: { seconds: 1.5, hit: 0.42, keys: [[0, 0, 0, 0, 0, 0, 0], [0.28, 0.1, 0.16, -0.03, 0.04, -0.12, 0.12], [0.42, -0.02, 0.12, -0.02, -0.03, -0.12, -0.12], [0.76, -0.03, -0.2, 0.03, -0.03, 0, -0.14], [0.87, 0.07, -0.16, 0.03, 0.03, 0, 0.06], [1, 0, 0, 0, 0, 0, 0]] },
  saluer: { seconds: 1.5, hit: 0.35, keys: [[0, 0, 0, 0, 0, 0, 0], [0.28, 0.42, 0, -0.06, 0.12, -0.1, 1.15], [0.45, 0.42, 0.06, -0.06, 0.13, -0.1, 1.2], [0.6, 0.42, -0.06, -0.06, 0.13, -0.1, 1.2], [0.75, 0.42, 0, -0.06, 0.12, -0.1, 1.15], [1, 0, 0, 0, 0, 0, 0]] },
  poser: { seconds: 0.75, hit: 0.45, keys: [[0, 0, 0, 0, 0, 0, 0], [0.45, -0.32, 0.18, -0.14, -0.06, -0.24, -0.3], [0.58, -0.3, 0.18, -0.14, -0.05, -0.22, -0.3], [1, 0, 0, 0, 0, 0, 0]] },
};

const TURN = new THREE.Quaternion(), SWING = new THREE.Quaternion(), ELBOW = new THREE.Vector3(), BACK = new THREE.Vector3();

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
  coupecoupe: { ...TOOL, at: -0.32 },
  masse: TOOL,
  cognee: TOOL,
  houe: TOOL,
  torche: { ...TOOL, at: -0.2, along: [-0.12, 0.95, -0.28] },
  couteau: { ...TOOL, at: -0.03, along: [-0.42, 0.82, -0.38], edge: [-0.55, -0.55, -0.63], scale: 0.72 },
  lance: { at: -0.2, along: [-0.22, 0.24, -0.95], edge: [0, 1, 0], elbow: [0.32, -0.9, 0.42], scale: 0.62 },
  rame: { at: -0.36, along: [-0.44, -0.3, -0.85], edge: [0.3, 0.85, -0.42], elbow: [0.32, -0.9, 0.42], scale: 0.62 },
  canne: { at: -ROD / 2 + 0.2, along: [-0.16, 0.6, -0.78], edge: [0, 0.79, 0.61], elbow: [0.8, -0.55, 0.35], scale: 0.62 },
};

/** Rayons que les doigts savent entourer. */
const [SLIM, BROAD] = [0.008, 0.036];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Tube le long de z, à section ovale : `rings` donne pour chaque anneau z et ses demi-axes x et y. */
function sleeveOf(rings: [z: number, x: number, y: number][], sides: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, rings.length - 1, true).rotateY(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [z, x, y] = rings[Math.floor(i / (sides + 1))];
    p.setXYZ(i, p.getX(i) * x, p.getZ(i) * y, z);
  }
  return g;
}

/** Avant-bras, manche de chemise et lambeau noué au poignet, l'articulation à l'origine, le coude vers z. */
function armGeometry({ x, y }: { x: number; y: number }): { arm: THREE.BufferGeometry; sleeve: THREE.BufferGeometry; band: THREE.BufferGeometry } {
  const swell = (t: number) => t * t * (3 - 2 * t);
  const arm = sleeveOf(Array.from({ length: 12 }, (_, i): [number, number, number] => {
    const t = i / 11, k = swell(t);
    return [t * 0.24, (x + (0.036 - x) * k) * 0.97, (y + (0.037 - y) * k) * 0.97];
  }), 20);
  arm.computeVertexNormals();
  arm.setAttribute('rest', new THREE.BufferAttribute((arm.attributes.position.array as Float32Array).map((c, i) => (i % 3 === 2 ? c + 0.08 : c)), 3));
  arm.setAttribute('grain', new THREE.BufferAttribute(Float32Array.from(arm.attributes.uv.array, (c, i) => (i & 1 ? c * 0.24 : c * 0.21)), 2));
  arm.setAttribute('limb', new THREE.BufferAttribute(new Float32Array(arm.attributes.position.count * 4), 4));
  arm.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(arm.attributes.position.count).fill(1), 1));

  const sleeve = sleeveOf(Array.from({ length: 30 }, (_, i): [number, number, number] => [0.13 + i * 0.01, 0.043 + i * 0.0005, 0.044 + i * 0.0005]), 24), p = sleeve.attributes.position;
  // Bord déchiré, étoffe froissée.
  for (let i = 0; i < p.count; i++) {
    const a = ((i % 25) % 24) * 0.262, k = 1 + 0.045 * Math.sin(a * 3 + p.getZ(i) * 40) + 0.035 * Math.sin(p.getZ(i) * 150 + 1.6 * Math.sin(a * 2)) + 0.02 * Math.sin(a * 5 - p.getZ(i) * 71);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) + (i < 25 ? 0.016 * Math.sin(a * 5) + 0.01 * Math.sin(a * 8) : 0));
  }
  sleeve.computeVertexNormals();

  // Trois tours d'étoffe qui se chevauchent : ils cachent la jointure.
  const band = sleeveOf(Array.from({ length: 25 }, (_, i): [number, number, number] => {
    const t = i / 24, turn = (t * 3.2) % 1, k = 1.1 + 0.075 * (1 - turn) - 0.05 * Math.max(0, turn - 0.85) + 0.02 * Math.sin(i * 2.3) - 0.16 * Math.max(0, Math.abs(t - 0.5) - 0.44) * 10;
    const wide = 1 + 0.03 * t;
    return [-0.007 + t * 0.042, x * k * wide + 0.001, y * k * wide * 0.98 + 0.001];
  }), 28), b = band.attributes.position;
  for (let i = 0; i < b.count; i++) {
    const a = ((i % 29) % 28) * 0.2244;
    b.setZ(i, b.getZ(i) + 0.0045 * Math.sin(a + 0.6) + 0.0012 * Math.sin(a * 4 + Math.floor(i / 29)));
  }
  band.computeVertexNormals();
  return { arm, sleeve, band };
}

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

/** Le manche traverse la paume un peu de biais. */
const SKEW = 0.16;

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
  if (rim !== null) middle.setComponent(mid, rim);
  // Trop gros pour les doigts : on le tient un peu plus loin de l'œil.
  else if (!known && !sprig) scale = Math.min(scale, BROAD / radius);
  const x = axes[long], z = x.clone().cross(axes[mid]), Z = along.clone().cross(edge).normalize();
  const own = new THREE.Matrix4().makeBasis(x, axes[mid], z), held = new THREE.Matrix4().makeBasis(along, Z.clone().cross(along), Z);
  object.quaternion.setFromRotationMatrix(held.multiply(own.transpose()));
  object.scale.setScalar(scale);
  object.position.copy(middle).multiplyScalar(-scale).applyQuaternion(object.quaternion);
  const turned = turnFist(along, elbow);
  return { fist: turned, elbow, sheet: rim === null ? undefined : edge.normalize().applyQuaternion(turned.clone().invert()), radius: rim !== null ? 0.003 : sprig ? 0.012 : Math.min(BROAD, Math.max(SLIM, radius * scale)) };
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

  /** Largeur de l'image sur sa hauteur : à l'étroit, la main s'éloigne pour ne pas masquer le monde. */
  aspect = 1.6;

  constructor(tex: Textures, model: THREE.SkinnedMesh | undefined, private readonly touch: boolean) {
    this.rig = model ? new HandRig(model) : null;
    this.wrist.add(this.fingers, this.palm);
    this.group.add(this.wrist, this.forearm);
    if (!this.rig) return;
    const { arm, sleeve, band } = armGeometry(this.rig.section), flesh = skinMaterial(tex);
    const fabric = (tint: [number, number, number], size: [number, number]) => {
      const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.96, side: THREE.DoubleSide }), at: N = (uv() as N).mul(vec2(...size));
      const stain: N = (texture(tex.noise, (uv() as N).mul(vec2(1, 0.6)).add(tint[0])) as N).g, wear: N = (texture(tex.noise, (uv() as N).mul(vec2(3, 5)).add(tint[1])) as N).r;
      const weave: N = (texture(tex.photo.lin.d, at) as N).toVar();
      m.colorNode = vec3(...tint).mul(gain((texture(tex.photo.lin.c, at) as N).rgb)).mul(mix(vec3(0.5, 0.45, 0.4), vec3(1.15), stain)).mul(wear.mul(0.7).add(0.65)).mul(weave.z.sub(0.5).mul(1.5).add(1));
      m.normalNode = normalMap(vec3(weave.xy, 1), vec2(1.6));
      return m;
    };
    const hide = (group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    };
    hide(this.fingers, this.rig.geometry, flesh);
    hide(this.forearm, arm, flesh);
    hide(this.forearm, sleeve, fabric([0.085, 0.1, 0.108], [1.7, 1.7]));
    hide(this.forearm, band, fabric([0.36, 0.31, 0.24], [0.9, 0.24]));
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
    if (!object || !matter) return;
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
    this.rig.pose(HandRig.between(this.rig.open, this.closed, this.curl));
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
    if (this.rig) {
      // Le coude suit à moitié : l'avant-bras s'oriente vers lui au lieu de rester raide.
      const joint = this.forearm.position.copy(this.rig.wrist).applyQuaternion(this.grip.fist).applyEuler(this.wrist.rotation);
      const pull = ELBOW.set(x, y, z).multiplyScalar(-0.45).addScaledVector(this.grip.elbow, 0.36).normalize();
      joint.add(this.wrist.position);
      // Il part de l'orientation de la main et bascule vers le coude : leurs sections ovales restent alignées.
      this.forearm.quaternion.setFromEuler(this.wrist.rotation).multiply(this.grip.fist);
      SWING.setFromUnitVectors(BACK.set(0, 0, 1).applyQuaternion(this.forearm.quaternion), pull);
      this.forearm.quaternion.premultiply(SWING);
    }
    if (this.standing?.parent) this.standing.quaternion.copy(this.standing.parent.getWorldQuaternion(TURN).invert());
  }
}
