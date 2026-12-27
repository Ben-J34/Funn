import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mix, smoothstep, texture, uv, vec3 } from 'three/tsl';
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

const TURN = new THREE.Quaternion();

const ease = (t: number) => t * t * (3 - 2 * t);

/** Pose à l'instant `t` (0 à 1) d'un geste. */
export function poseAt(m: Motion, t: number): number[] {
  const { keys } = MOVES[m];
  const i = Math.max(1, keys.findIndex((k) => k[0] >= t)), a = keys[i - 1], b = keys[i];
  const k = ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  return a.slice(1).map((v, j) => v + (b[j + 1] - v) * k);
}

/** Comment un objet se tient : point du manche dans la paume, et directions de son axe et de son tranchant. */
interface Grip { at: number; along: [number, number, number]; edge: [number, number, number]; scale: number }
const TOOL: Grip = { at: -0.23, along: [-0.3, 0.84, -0.44], edge: [-0.8, 0.05, -0.6], scale: 0.62 };
const GRIPS: Partial<Record<NonNullable<Matter['plan']>, Grip>> = {
  hache: TOOL,
  masse: TOOL,
  torche: { ...TOOL, at: -0.2, along: [-0.12, 0.95, -0.28] },
  couteau: { at: -0.05, along: [-0.3, 0.42, -0.86], edge: [0, -0.9, -0.42], scale: 0.72 },
  lance: { at: -0.35, along: [-0.12, 0.1, -0.98], edge: [0, 1, 0], scale: 0.62 },
  canne: { at: -ROD / 2 + 0.14, along: [-0.16, 0.6, -0.78], edge: [0, 0.79, 0.61], scale: 0.62 },
};

/** Articulation du poignet : la main plie autour, l'avant-bras presque pas. */
const JOINT = new THREE.Vector3(0.026, -0.002, 0.036);

/** Main droite fermée autour d'un manche vertical (axe y), avant-bras vers l'arrière et le bas. */
function handGeometry(): { skin: THREE.BufferGeometry; arm: THREE.BufferGeometry; sleeve: THREE.BufferGeometry } {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const limb = (points: THREE.Vector3[], r0: number, r1: number, sides = 9): THREE.BufferGeometry[] => {
    const n = 14, g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), n, 1, sides), p = g.attributes.position;
    const curve = new THREE.CatmullRomCurve3(points), c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / (sides + 1)) / n, r = r0 + (r1 - r0) * t;
      curve.getPointAt(t, c);
      q.fromBufferAttribute(p, i).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(i, q.x, q.y, q.z);
    }
    return [g, new THREE.SphereGeometry(r1, sides, 7).translate(...points[points.length - 1].toArray()), new THREE.SphereGeometry(r0, sides, 7).translate(...points[0].toArray())];
  };
  const parts: THREE.BufferGeometry[] = [
    // Dos de la main et talon de la paume.
    new THREE.SphereGeometry(1, 16, 12).scale(0.0175, 0.043, 0.046).rotateY(0.18).translate(0.027, 0, 0.008),
    new THREE.SphereGeometry(1, 12, 9).scale(0.017, 0.022, 0.032).translate(0.015, 0.017, 0.036),
  ];
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.0205, r = [0.0094, 0.0099, 0.0094, 0.0082][i], reach = [0, 0.004, 0.002, -0.005][i];
    parts.push(...limb([v(0.031, y, -0.022), v(0.024, y + 0.001, -0.043 - reach), v(0.002, y, -0.05 - reach), v(-0.021, y - 0.001, -0.037), v(-0.026, y - 0.002, -0.014), v(-0.012, y - 0.002, 0.002)], r * 1.1, r * 0.86));
  }
  parts.push(...limb([v(0.022, 0.018, 0.042), v(0.004, 0.036, 0.036), v(-0.018, 0.042, 0.016), v(-0.026, 0.037, -0.01)], 0.0135, 0.0095));
  const arm = mergeGeometries(limb([v(0.026, -0.002, 0.036), v(0.034, -0.012, 0.075), v(0.052, -0.04, 0.16), v(0.07, -0.08, 0.27)], 0.0235, 0.036, 12)).translate(-JOINT.x, -JOINT.y, -JOINT.z);
  const sleeve = mergeGeometries([...limb([v(0.052, -0.041, 0.165), v(0.066, -0.07, 0.24), v(0.09, -0.13, 0.42)], 0.043, 0.058, 16).slice(0, 1)]);
  // Bord de manche déchiré.
  const p = sleeve.attributes.position;
  for (let i = 0; i < 17; i++) p.setZ(i, p.getZ(i) + 0.016 * Math.sin(i * 2.9) + 0.01 * Math.sin(i * 5.3));
  sleeve.computeVertexNormals();
  sleeve.translate(-JOINT.x, -JOINT.y, -JOINT.z);
  return { skin: mergeGeometries(parts), arm, sleeve };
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
  /** Flamme qui reste verticale. */
  private standing: THREE.Object3D | null = null;

  /** Largeur de l'image sur sa hauteur : à l'étroit, la main s'éloigne pour ne pas masquer le monde. */
  aspect = 1.6;

  constructor(tex: Textures, private readonly touch: boolean) {
    const { skin, arm, sleeve } = handGeometry();
    const flesh = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 });
    const mottle: N = texture(tex.noise, (uv() as N).mul(0.6));
    // Peau salie de sel et de sable.
    flesh.colorNode = mix(vec3(0.3, 0.15, 0.095), vec3(0.47, 0.27, 0.185), mottle.g).mul(mix(vec3(1), vec3(0.62, 0.56, 0.5), smoothstep(0.5, 0.72, mottle.r)));
    const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
    cloth.colorNode = mix(vec3(0.055, 0.065, 0.075), vec3(0.15, 0.165, 0.17), (texture(tex.noise, (uv() as N).mul(4)) as N).g);
    for (const [g, m] of [[skin, flesh], [arm, flesh], [sleeve, cloth]] as const) {
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      (g === skin ? this.wrist : this.forearm).add(mesh);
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
    const grip = matter.plan && GRIPS[matter.plan];
    if (grip) {
      const x = new THREE.Vector3(...grip.along).normalize(), z = x.clone().cross(new THREE.Vector3(...grip.edge)).normalize(), y = z.clone().cross(x);
      object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      object.scale.setScalar(grip.scale);
      object.position.set(-grip.at, -0.03, 0).multiplyScalar(grip.scale).applyQuaternion(object.quaternion);
    } else {
      // Pas de manche : l'objet repose sur le poing.
      // Assez petit pour tenir au creux de la main, sans raccourcir ce qui est long.
      const girth = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).toArray().sort((a, b) => a - b)[1];
      object.scale.setScalar(Math.min(0.46, 0.13 / girth));
      object.rotation.set(0.3, 0.9, 0.1);
      object.position.set(-0.01, 0.035, -0.035);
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
    this.forearm.position.copy(JOINT).applyEuler(this.wrist.rotation).add(this.wrist.position);
    this.forearm.rotation.set(bend * 0.15, 0, -0.06);
    if (this.standing?.parent) this.standing.quaternion.copy(this.standing.parent.getWorldQuaternion(TURN).invert());
  }
}
