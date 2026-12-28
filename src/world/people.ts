import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalMap, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { DETAIL } from '../core/renderer';
import { embossed } from '../player/skin';
import type { Sign, Who } from '../survival/meeting';
import type { Guest } from '../survival/village';
import { gain, windForce } from './materials';
import { HOLDING, SIGNS, armsAt } from './signs';
import { Route, wrap, type Blocked, type Walker } from './steer';
import { Stride } from './stride';
import { Strand, type Limb, type Vec } from './sway';
import { heightAt } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Les habitants : trois adultes façonnés par `tools/personnage.py`, un fichier chacun.
 * Ici, leurs matières (peau, yeux, cheveux, tissu) et ce qui les fait paraître vivants : souffle, appui, regard.
 */
const FILES = import.meta.glob('../assets/gens/*.glb', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

type Tint = [number, number, number];
interface Look { skin: Tint; hair: Tint; iris: Tint; /** Pagne, bandeau, châle, ceinture. */ dyes: [Tint, Tint, Tint, Tint] }

/** La même toile grossière pour tous, ni teinte ni blanchie ; l'ancienne porte un châle plus sombre. */
const RAW: Tint = [0.25, 0.188, 0.122], CORD: Tint = [0.085, 0.056, 0.036];
export type Soul = Who | Guest;
const SAIL: Tint = [0.33, 0.29, 0.22], RUST: Tint = [0.17, 0.075, 0.04];
const LOOKS: Record<Soul, Look> = {
  ancienne: { skin: [0.31, 0.155, 0.09], hair: [0.19, 0.178, 0.165], iris: [0.07, 0.035, 0.016], dyes: [RAW, RAW, [0.13, 0.075, 0.045], CORD] },
  pecheur: { skin: [0.355, 0.17, 0.092], hair: [0.034, 0.02, 0.013], iris: [0.075, 0.034, 0.014], dyes: [RAW, RAW, RAW, CORD] },
  vanniere: { skin: [0.375, 0.182, 0.1], hair: [0.026, 0.016, 0.011], iris: [0.085, 0.04, 0.016], dyes: [RAW, RAW, RAW, CORD] },
  passeur: { skin: [0.26, 0.122, 0.066], hair: [0.022, 0.014, 0.01], iris: [0.05, 0.025, 0.012], dyes: [RUST, RUST, RAW, CORD] },
  semeuse: { skin: [0.235, 0.112, 0.062], hair: [0.03, 0.02, 0.014], iris: [0.055, 0.028, 0.012], dyes: [RAW, RUST, RAW, CORD] },
  // Venu du même bord que toi : la toile de voile, le poil roux, le teint brûlé.
  charpentier: { skin: [0.45, 0.225, 0.15], hair: [0.15, 0.062, 0.028], iris: [0.05, 0.085, 0.1], dyes: [SAIL, SAIL, [0.06, 0.075, 0.09], CORD] },
};

/** Place d'un point dans les masques du fichier : voir `pack()` dans l'outil. */
const mask = (): N => attribute('_mask', 'vec4');

/** Peau : hâle, joues et articulations rougies, lèvres, ombre de barbe, pores. */
function skinOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), k: N = mask().toVar(), at: N = uv();
  const broad: N = (texture(tex.noise, at.mul(9)) as N).toVar(), fine: N = (texture(tex.noise, at.mul(46)) as N).toVar(), pore: N = (texture(tex.noise, at.mul(130)) as N).g;
  const tone: N = vec3(...look.skin), lip: N = smoothstep(0.15, 0.75, k.x).toVar();
  // Le soleil a doré ce qui regarde le ciel ; la peau n'est jamais d'une seule couleur.
  let skin: N = tone.mul(mix(vec3(0.92, 0.9, 0.89), vec3(1.08, 1.1, 1.11), broad.g.mul(0.8).add(fine.g.mul(0.2))));
  skin = mix(skin, skin.mul(vec3(1.28, 0.86, 0.78)), k.y.mul(0.75));
  skin = mix(skin, tone.mul(vec3(1.02, 0.56, 0.6)), lip.mul(0.75));
  skin = mix(skin, skin.mul(0.72), smoothstep(0.7, 0.78, fine.r).mul(smoothstep(0.6, 0.75, broad.r)).mul(0.15));
  const root: N = smoothstep(0, 0.6, k.z).mul(fine.g.mul(0.5).add(0.72)).clamp(0, 1);
  skin = mix(skin, vec3(...look.hair).mul(1.1), root.mul(0.86));
  // Dans les creux, la lumière qui traverse la chair reste rouge.
  m.colorNode = skin.mul(mix(vec3(0.4, 0.2, 0.15), vec3(1), smoothstep(0, 0.42, k.w)));
  m.aoNode = k.w.mul(0.6).add(0.4);
  m.roughnessNode = mix(float(0.6).sub(k.y.mul(0.12)).add(pore.sub(0.5).mul(0.22)), float(0.42), lip);
  m.normalNode = embossed(broad.g.mul(0.0003).add(fine.g.mul(0.00013)).add(pore.mul(0.0001)).add(lip.mul((texture(tex.noise, at.mul(vec2(150, 12))) as N).g).mul(0.0004)));
  return m;
}

/** Mèches : la trame du ruban est percée entre les brins, de plus en plus vers la pointe. */
function hairOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.42 }), k: N = mask().toVar(), at: N = uv();
  // La barbe : des poils plus fins que le ruban, clairsemés à la racine comme à la pointe.
  const beard: N = smoothstep(0.15, 0.22, k.y).mul(smoothstep(0.42, 0.32, k.y)).toVar();
  const strand: N = (texture(tex.noise, vec2(at.x.mul(mix(float(0.95), float(1.3), beard)).add(k.x.mul(17)), at.y.mul(0.05).add(k.x.mul(5)))) as N).g.toVar();
  const edge: N = at.x.sub(0.5).abs().mul(2), lash: N = smoothstep(0.6, 0.7, k.y);
  m.opacityNode = mix(strand.mul(1.9).add(0.12).sub(edge.pow(3).mul(0.6)).sub(at.y.pow(2.5).mul(0.55)).sub(beard.mul(float(0.22).add(smoothstep(0.35, 0, at.y).mul(0.4)))), (texture(tex.noise, vec2(at.x.mul(2.2), at.y.mul(0.04))) as N).g.mul(1.3).add(0.08).sub(at.y.mul(0.75)), lash) as N;
  /** Un sourcil laisse voir la peau : ses poils sont plus clairs que la chevelure. */
  const brow: N = smoothstep(0.35, 0.45, k.y).mul(float(1).sub(lash));
  const tone: N = mix(vec3(...look.hair), vec3(...look.hair).mul(0.55).add(vec3(...look.skin).mul(0.3)), brow).mul(mix(float(0.35), float(1.75), strand)).mul(k.x.mul(0.5).add(0.75));
  m.colorNode = mix(tone, vec3(0.012), lash).mul(smoothstep(0, 0.5, k.w).mul(0.6).add(0.4));
  m.aoNode = k.w.mul(0.75).add(0.25);
  m.roughnessNode = mix(float(0.62), float(0.4), strand);
  return m;
}

/** Œil : blanc veiné, iris à fibres, pupille, et le voile brillant des larmes. */
function eyeOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), at: N = uv(), angle: N = at.x.mul(1.75).toVar(), turn: N = at.y.mul(Math.PI * 2);
  const fibre: N = (texture(tex.noise, vec2(at.y.mul(3), angle.mul(0.12))) as N).g, vein: N = (texture(tex.noise, vec2(at.y.mul(1.5), angle.mul(0.3))) as N).r;
  const iris: N = vec3(...look.iris).mul(fibre.mul(2.2).add(0.5)).mul(mix(float(1.7), float(0.8), smoothstep(0.17, 0.42, angle)));
  const white: N = mix(vec3(0.5, 0.45, 0.39), vec3(0.42, 0.2, 0.14), smoothstep(0.5, 1.2, angle).mul(vein).mul(0.9));
  let c: N = mix(iris, white, smoothstep(0.42, 0.49, angle));
  c = mix(c, c.mul(0.25), smoothstep(0.09, 0.03, angle.sub(0.44).abs()));
  c = mix(vec3(0.004), c, smoothstep(0.16, 0.19, angle));
  // La paupière du haut porte toujours son ombre sur le globe.
  m.colorNode = c.mul(mix(float(1), float(0.32), smoothstep(0.05, 0.42, sin(turn).mul(sin(angle)))));
  m.roughnessNode = float(0.07);
  return m;
}

/** Tissu filé et tissé à la main : grosse trame, teinture inégale, bandes tissées, bords usés. */
function clothOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), k: N = mask().toVar(), at: N = uv(), kind: N = k.x.mul(4);
  const weave: N = at.mul(3.4).toVar(), noise: N = (texture(tex.noise, at.mul(0.9)) as N).toVar();
  const pick = (a: N, b: N, c: N, d: N): N => mix(mix(mix(a, b, smoothstep(0.5, 0.6, kind)), c, smoothstep(1.5, 1.6, kind)), d, smoothstep(2.5, 2.6, kind));
  const [a, b, c, d] = look.dyes.map((t) => vec3(...t) as N);
  let tone: N = pick(a, b, c, d).mul(noise.r.mul(0.6).add(0.7));
  const rope: N = smoothstep(2.5, 2.6, kind).toVar(), twist: N = sin(at.x.mul(900).add(at.y.mul(1200)));
  // L'ourlet s'est effiloché : des fils clairs, de plus en plus rares vers le bout.
  const loose: N = float(1).sub(k.z).mul(float(1).sub(rope)).toVar(), thread: N = (texture(tex.noise, vec2(at.x.mul(9), at.y.mul(0.35))) as N).g;
  tone = mix(tone, tone.mul(1.5), smoothstep(0.35, 0.8, loose));
  m.opacityNode = mix(float(1), thread.mul(1.7).add(0.62).sub(smoothstep(0.45, 1, loose).mul(1.15)), smoothstep(0.35, 0.5, loose)) as N;
  // La goutte du collier : une pierre polie.
  const pearl: N = rope.mul(k.z).toVar();
  const shot: N = gain((texture(tex.photo.lin.c, weave) as N).rgb);
  // Le bas traîne dans l'herbe et la poussière.
  const soil: N = smoothstep(0.45, 0.05, k.y).mul(smoothstep(0.35, 0.65, noise.g)).mul(0.45);
  m.colorNode = mix(tone.mul(mix(shot, vec3(twist.mul(0.28).add(0.85)), rope)), vec3(0.13, 0.1, 0.07), soil).mul(mix(vec3(1), vec3(1.5, 1.9, 2.2), pearl)).mul(smoothstep(0, 0.7, k.w).mul(0.7).add(0.3));
  m.aoNode = k.w.mul(0.8).add(0.2);
  m.roughnessNode = mix(float(0.93), float(0.35), pearl);
  m.normalNode = normalMap(vec3((texture(tex.photo.lin.d, weave) as N).xy, 1), vec2(0.9));
  return m;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Valeur qui rejoint son but en douceur, quel que soit le débit d'images. */
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier;
/** Version lointaine : moins de triangles sur les mêmes points, bords gardés. `share` est la part visée, `error` l'écart permis (rapporté à la taille). */
function coarse(g: THREE.BufferGeometry, tool: Simplifier, [share, error]: readonly [number, number]): THREE.BufferGeometry {
  const p = g.attributes.position, at = new Float32Array(p.count * 3), index = Uint32Array.from(g.index!.array);
  for (let i = 0; i < p.count; i++) at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  const low = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g.attributes)) low.setAttribute(k, v);
  low.setIndex(new THREE.BufferAttribute(tool.simplify(index, at, 3, Math.floor((index.length * share) / 3) * 3, error)[0], 1));
  low.boundingSphere = g.boundingSphere;
  return low;
}
/** Part des triangles gardée de loin, et écart permis. */
const FEWER: Record<string, readonly [number, number]> = { peau: [0.25, 0.01], tissu: [0.25, 0.01], cheveux: [0.35, 0.03] };

/** Ligne qui pend du bout d'une canne jusque dans l'eau. */
const LINE = new THREE.CylinderGeometry(0.004, 0.004, 3.2, 4).translate(0, -1.6, 0);

export class Person<S extends Soul = Soul> {
  /** Où se posent les pieds : le sol, ou un ponton. */
  static floor: (x: number, z: number) => number = heightAt;
  readonly group = new THREE.Group();
  private readonly bones: Record<string, THREE.Bone> = {};
  private yaw = 0;
  private pitch = 0;
  private wander: [number, number] = [0, 0];
  private next = 0;
  private blink = 2;
  private time: number;
  /** Où l'on se tient, et par où l'on va. */
  readonly at: Walker = { x: 0, z: 0, yaw: 0, speed: 0 };
  readonly route = new Route();
  /** Allure voulue, en mètres par seconde ; et vers quoi se tourner à l'arrêt. */
  pace = 1;
  face: number | null = null;
  private readonly stride: Stride;
  /** Écart des pieds, de part et d'autre du corps. */
  private readonly width: number;

  constructor(readonly who: S, scene: THREE.Object3D, tex: Textures, private readonly seed: number, private readonly range: number, tool: Simplifier) {
    const look = LOOKS[who], mats: Record<string, () => THREE.Material> = { peau: () => skinOf(tex, look), cheveux: () => hairOf(tex, look), oeil: () => eyeOf(tex, look), tissu: () => clothOf(tex, look) };
    this.time = seed * 7;
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.material = mats[mesh.name]();
      mesh.receiveShadow = true;
      if (FEWER[mesh.name]) this.levels.push({ mesh, fine: mesh.geometry, low: coarse(mesh.geometry, tool, FEWER[mesh.name]) });
      mesh.castShadow = mesh.name !== 'oeil';
      // L'occlusion ne sait pas percer les mèches : elle les verrait comme des planches.
      if (mesh.name === 'cheveux' || mesh.name === 'oeil') mesh.layers.set(DETAIL);
    });
    this.group.add(scene);
    this.group.updateMatrixWorld(true);
    this.hang();
    this.fingers = { L: this.hand('L'), R: this.hand('R') };
    const spot = (name: string) => this.bones[name].getWorldPosition(new THREE.Vector3()), flat = (p: THREE.Vector3): [number, number] => [p.y, p.z];
    const hip = spot('upperleg01L'), foot = spot('footL');
    this.width = foot.x;
    this.stride = new Stride({ hip: flat(hip), knee: flat(spot('lowerleg01L')), ankle: flat(foot), ball: flat(spot('toesL')) }, (hip.y - foot.y) * 1.42);
  }

  stand(x: number, z: number, yaw: number): this {
    Object.assign(this.at, { x, z, yaw, speed: 0 });
    this.group.position.set(x, Person.floor(x, z), z);
    this.group.rotation.y = yaw;
    return this;
  }

  /** Marche, pivote, et pose les pieds. Renvoie l'ampleur du pas en cours. */
  private walk(dt: number, blocked: Blocked, crouch: number): number {
    const { at, group, stride, bones: b } = this, before = at.yaw;
    const gone = this.route.update(at, dt, this.pace, blocked, this.face);
    // Pivoter sur place se fait à petits pas.
    stride.advance(dt, gone + Math.abs(wrap(at.yaw - before)) * 0.24);
    const y = Person.floor(at.x, at.z), s = Math.sin(at.yaw), c = Math.cos(at.yaw);
    group.position.set(at.x, y, at.z);
    group.rotation.y = at.yaw;
    const pose = stride.pose((left, z) => clamp(Person.floor(at.x + s * z + c * (left ? this.width : -this.width), at.z + c * z - s * (left ? this.width : -this.width)) - y, -0.25, 0.25), crouch);
    b.root.position.y = this.rest('root').y - pose.sink;
    for (const [k, leg] of [['L', pose.left], ['R', pose.right]] as const) {
      b[`upperleg01${k}`].rotation.x = leg.thigh;
      b[`lowerleg01${k}`].rotation.x = leg.shin;
      b[`foot${k}`].rotation.x = leg.foot;
      b[`toes${k}`].rotation.x = leg.toes;
    }
    this.swing = pose.swing;
    return stride.amount;
  }
  private swing = 0;

  private readonly levels: { mesh: THREE.SkinnedMesh; fine: THREE.BufferGeometry; low: THREE.BufferGeometry }[] = [];
  private plain = false;
  /** De loin, un maillage allégé, et des cheveux sans ombre. */
  private detail(far: number): void {
    const plain = far > this.range + (this.plain ? -0.5 : 0.5);
    if (plain === this.plain) return;
    this.plain = plain;
    for (const { mesh, fine, low } of this.levels) {
      mesh.geometry = plain ? low : fine;
      if (mesh.name === 'cheveux') mesh.castShadow = !plain;
    }
  }

  /** Geste en cours. */
  private sign: { kind: Sign; t: number } | null = null;
  private bow = 0;
  private crouch = 0;
  private nod = 0;
  private shake = 0;
  private readonly limbs = { L: { on: 0, at: Array<number>(7).fill(0) }, R: { on: 0, at: Array<number>(7).fill(0) } };
  private carried: THREE.Object3D | null = null;

  /** Commence un geste. Renvoie sa durée. */
  play(kind: Sign): number {
    this.sign = { kind, t: 0 };
    return SIGNS[kind].seconds;
  }
  get busy(): boolean {
    return this.sign !== null;
  }

  /** Porte un objet dans la main gauche, à sa taille ; `null` pour la libérer. */
  private readonly open = { L: 0, R: 0 };
  /** Phalanges et axe qui les redresse, pris sur la main au repos : la première phalange y est déjà un peu repliée vers la paume. */
  private readonly fingers: Record<'L' | 'R', { bone: THREE.Bone; axis: THREE.Vector3 }[]>;
  private hand(s: 'L' | 'R'): { bone: THREE.Bone; axis: THREE.Vector3 }[] {
    return [2, 3, 4, 5].flatMap((n) => {
      const root = this.bones[`finger${n}-1${s}`], tip = this.bones[`finger${n}-2${s}`];
      if (!root || !tip) return [];
      const axis = tip.position.clone().cross(root.position).normalize();
      return [{ bone: root, axis }, { bone: tip, axis }];
    });
  }
  carry(object: THREE.Object3D | null): void {
    this.carried?.removeFromParent();
    this.carried = object;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), [thin, mid, long] = size.toArray().sort((a, b) => a - b), k = Math.min(1, 0.5 / long, 0.15 / mid);
    const holder = new THREE.Group();
    object.position.sub(box.getCenter(new THREE.Vector3()));
    holder.add(object);
    holder.scale.setScalar(k);
    holder.position.set(-0.03 - thin * k * 0.6, -0.09, 0.015);
    this.bones.wristL.add(holder);
    this.carried = holder;
  }

  private pole: THREE.Group | null = null;
  /** Tient une canne à sa vraie taille, le bout levé devant soi, la ligne à l'eau ; `null` pour la ranger. */
  hold(object: THREE.Object3D | null): void {
    this.pole?.removeFromParent();
    this.pole = null;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object);
    object.position.x -= box.min.x + 0.28;
    object.position.y -= 0.02;
    this.pole = new THREE.Group();
    this.pole.add(object);
    // Le manche est couché sur x : on le tourne vers l'avant, puis on le lève.
    this.pole.rotation.set(0, -Math.PI / 2 - 0.12, 0.5, 'YXZ');
    let look: THREE.Material | undefined;
    object.traverse((o) => (look ??= (o as THREE.Mesh).material as THREE.Material | undefined));
    if (look) {
      const line = new THREE.Mesh(LINE, look);
      line.position.x = box.max.x - box.min.x - 0.32;
      line.quaternion.setFromEuler(this.pole.rotation).invert();
      this.pole.add(line);
    }
    this.pole.traverse((o) => (o.castShadow = true));
    this.group.add(this.pole);
  }

  /** `eye` : où regarde le joueur ; on ne le suit des yeux que s'il est assez près, et devant. */
  update(dt: number, eye: THREE.Vector3, blocked: Blocked = () => false): void {
    // Le geste monte et retombe en fondu, par-dessus la marche et le souffle.
    const sign = this.sign && SIGNS[this.sign.kind];
    if (this.sign && (this.sign.t += dt) > sign!.seconds) this.sign = null;
    const on = this.sign ? this.sign.t : 0, show = this.sign ? sign! : null;
    this.bow = ease(this.bow, show?.bow ?? 0, 5, dt);
    this.crouch = ease(this.crouch, show?.crouch ?? 0, 5, dt);
    this.nod = ease(this.nod, show?.nod?.(on) ?? 0, 10, dt);
    this.shake = ease(this.shake, show?.shake?.(on) ?? 0, 10, dt);
    const step = this.walk(dt, blocked, this.crouch), still = 1 - step, { swing } = this;
    const t = (this.time += dt), b = this.bones, p = this.group.position;
    const headY = p.y + b.head.getWorldPosition(new THREE.Vector3()).y - p.y;
    const dx = eye.x - p.x, dz = eye.z - p.z, far = Math.hypot(dx, dz);
    this.detail(far);
    const side = wrap(Math.atan2(dx, dz) - this.group.rotation.y);
    const heed = far < 9 && Math.abs(side) < 1.75;
    // Le regard va d'un point à l'autre par petits sauts, la tête suit avec retard.
    if (t > this.next) {
      this.next = t + 0.7 + Math.abs(Math.sin(t * 91.7 + this.seed)) * (heed ? 2.4 : 4);
      const s = heed ? 0.05 : 0.55;
      this.wander = [Math.sin(t * 37.1 + this.seed) * s, Math.sin(t * 53.3) * s * 0.3];
    }
    const wantYaw = (heed ? side : 0) + this.wander[0], wantPitch = (heed ? Math.atan2(headY + 0.06 - eye.y, far) : 0.08) + this.wander[1];
    this.yaw = ease(this.yaw, clamp(wantYaw * 0.82, -1.1, 1.1), 3.2, dt);
    this.pitch = ease(this.pitch, clamp(wantPitch * 0.8, -0.4, 0.5), 3.2, dt);
    const turn = (name: string, x: number, y: number, z: number) => b[name].rotation.set(x, y, z);

    // Souffle : la poitrine se soulève, les épaules suivent, les bras accompagnent.
    const breath = Math.sin(t * 1.45 + this.seed), sway = Math.sin(t * 0.31 + this.seed * 2), lean = Math.sin(t * 0.19 + this.seed);
    // En marche, le bassin passe d'une jambe à l'autre et tourne avec elle ; le buste compense.
    const over = Math.sin(this.stride.phase * 2 * Math.PI) * step;
    b.root.position.x = this.rest('root').x + sway * 0.012 * still + over * 0.014;
    turn('root', 0, lean * 0.03 * still - swing * 0.07, sway * 0.012 * still);
    for (const s of ['L', 'R']) {
      b[`upperleg01${s}`].rotation.y = -lean * 0.03 * still + swing * 0.07;
      b[`upperleg01${s}`].rotation.z = -sway * 0.026 * still - over * 0.017;
    }
    turn('spine04', 0.012 + step * 0.03 + this.bow * 0.6, swing * 0.05, -sway * 0.02 * still);
    turn('spine02', -0.012 + breath * 0.011 + this.bow * 0.4, this.yaw * 0.08 + swing * 0.07, -sway * 0.012 * still);
    turn('spine01', breath * -0.008, this.yaw * 0.08 + swing * 0.03, 0);
    turn('neck01', this.pitch * 0.25, this.yaw * 0.24, sway * 0.02);
    turn('neck03', this.pitch * 0.25, this.yaw * 0.24, 0);
    turn('head', this.pitch * 0.5 + breath * 0.006 + this.nod - this.bow * 0.35, this.yaw * 0.36 + this.shake, -this.yaw * 0.04 + sway * 0.012);
    const pose = this.sign ? armsAt(this.sign.kind, on, HOLDING) : null, act = this.sign && SIGNS[this.sign.kind];
    for (const [s, k] of [['L', 1], ['R', -1]] as const) {
      turn(`clavicle${s}`, 0, 0, k * breath * 0.012);
      // Le bras part avec la jambe opposée ; sous un châle, il bouge à peine.
      const arm = k * swing * (this.who === 'ancienne' || this.who === 'charpentier' ? 0.1 : 0.34);
      const idle = [Math.sin(t * 0.43 + k) * 0.018 + arm, 0, k * (breath * 0.01 + 0.01), -0.05 + Math.sin(t * 0.37 + k * 2) * 0.03 - step * 0.1 + Math.min(0, arm) * 0.7, 0, 0, 0];
      const a = this.limbs[s], load = s === 'L' && !!(this.carried || this.pole), mine = !!act && (s === 'R' || !!act.left), want = pose && mine ? pose[s === 'L' ? 'left' : 'right'] : load ? CARRY : null;
      a.on = ease(a.on, want ? 1 : 0, 6, dt);
      if (want) a.at = a.on < 0.02 ? [...want] : a.at.map((v, i) => ease(v, want[i], 11, dt));
      const [x, y, z, bend, wx, wy, wz] = idle.map((v, i) => v + (a.at[i] - v) * a.on);
      turn(`upperarm01${s}`, x, y, z);
      turn(`lowerarm01${s}`, bend, 0, 0);
      // La paume tourne avec l'avant-bras, pas au seul poignet.
      turn(`lowerarm02${s}`, 0, wy * 0.6, 0);
      turn(`wrist${s}`, wx, wy * 0.4, wz);
      // Une main qui tient se referme ; un signe ouvre les doigts.
      this.open[s] = ease(this.open[s], load ? -0.7 : mine ? (act!.open ?? 0) : 0, 9, dt);
      for (const { bone, axis } of this.fingers[s]) bone.quaternion.setFromAxisAngle(axis, 0.42 * this.open[s]);
      turn(`eye${s}`, clamp(wantPitch - this.pitch, -0.35, 0.35), clamp(wantYaw - this.yaw, -0.55, 0.55), 0);
    }
    // Clignement, parfois double ; la paupière suit aussi le regard vers le bas.
    if (t > this.blink + 0.16) this.blink = t + (Math.sin(t * 77) > 0.75 ? 0.22 : 2.2 + Math.abs(Math.sin(t * 13.7)) * 3.2);
    const shut = Math.max(0, 1 - Math.abs(t - this.blink - 0.08) / 0.08), down = clamp(wantPitch - this.pitch, 0, 0.3) * 0.7;
    for (const s of ['L', 'R']) turn(`orbicularis03${s}`, Math.max(down, shut * LID), 0, 0);
    if (this.pole) {
      this.group.updateWorldMatrix(true, true);
      this.bones.wristL.localToWorld(this.pole.position.set(-0.03, -0.085, 0.015));
      this.group.worldToLocal(this.pole.position);
    }
    this.sway(dt);
  }

  /** Pans du pagne et cheveux longs : des files d'os que la simulation oriente (`sway.ts`). */
  private readonly hung: { bones: THREE.Bone[]; up: THREE.Object3D; at: THREE.Vector3[]; body: [string, string][]; strand: Strand; /** Pour un pan : la cuisse qu'il couvre, sa place par rapport à elle, et le côté du dehors. */ thigh?: { bone: THREE.Bone; at: THREE.Vector3[]; out: THREE.Vector3 } }[] = [];
  private readonly spotOf = (name: string): Vec => new THREE.Vector3().setFromMatrixPosition(this.bones[name].matrixWorld).toArray();
  private limbsOf(names: [string, string][]): Limb[] {
    return names.map(([a, b]) => ({ a: this.spotOf(a), b: this.spotOf(b) }));
  }
  private hang(): void {
    for (const tag of ['pagneA', 'pagneB', 'pagneC', 'pagneD', 'pagneE', 'pagneF', 'mecheF', 'mecheG', 'mecheB']) {
      const bones = [1, 2, 3, 4].map((j) => this.bones[tag + j]);
      if (!bones.every(Boolean)) continue;
      const hair = tag.startsWith('meche'), sum = new THREE.Vector3(), at = bones.map((o) => sum.add(o.position).clone());
      const body: [string, string][] = hair ? [['spine04', 'neck01'], ['neck01', 'head'], ['clavicleL', 'upperarm01L'], ['clavicleR', 'upperarm01R'], ['spine01', 'clavicleL'], ['spine01', 'clavicleR']] : [['upperleg01L', 'lowerleg01L'], ['upperleg01R', 'lowerleg01R'], ['lowerleg01L', 'footL'], ['lowerleg01R', 'footR']];
      const leg = this.bones[at[0].x > 0 ? 'upperleg01L' : 'upperleg01R'], hip = new THREE.Vector3(...this.spotOf(leg.name)), spots = bones.map((o) => new THREE.Vector3(...this.spotOf(o.name)));
      const thigh = hair ? undefined : { bone: leg, at: spots.map((p) => p.clone().sub(hip)), out: new THREE.Vector3(spots[0].x, 0, spots[0].z - hip.z).normalize() };
      this.hung.push({ bones, up: bones[0].parent!, at, body, thigh, strand: new Strand(bones.map((o) => this.spotOf(o.name)), this.limbsOf(body), hair ? 0.05 : 0.06) });
    }
  }
  private sway(dt: number): void {
    if (this.plain) {
      for (const h of this.hung) for (const o of h.bones) o.quaternion.identity();
      return;
    }
    this.group.updateWorldMatrix(true, true);
    const gust = windForce.value * (0.55 + 0.45 * Math.sin(this.time * 1.7 + this.seed) * Math.sin(this.time * 0.63)), wind: Vec = [gust * 1.5, 0, gust * 0.8];
    const turn = new THREE.Quaternion(), back = new THREE.Quaternion(), want = new THREE.Vector3(), rest = new THREE.Vector3(), held = new THREE.Vector3();
    for (const { bones, up, at, body, strand, thigh } of this.hung) {
      up.getWorldQuaternion(turn);
      // La cuisse emporte le pan qu'elle pousse, et laisse pendre celui dont elle s'éloigne.
      const follow = thigh ? 0.5 + 0.4 * clamp(-thigh.bone.rotation.x * 4 * thigh.out.z, -1, 1) : 0;
      const goal = at.map((p, i) => {
        rest.copy(p).applyMatrix4(up.matrixWorld);
        return (thigh && i ? rest.lerp(held.copy(thigh.at[i]).applyMatrix4(thigh.bone.matrixWorld), follow) : rest).toArray();
      });
      strand.update(dt, goal, this.limbsOf(body), wind, thigh ? held.copy(thigh.out).applyQuaternion(turn).toArray() : null);
      for (let j = 0; j < 3; j++) {
        const [a, b] = [strand.points[j], strand.points[j + 1]];
        want.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize().applyQuaternion(back.copy(turn).invert());
        bones[j].quaternion.setFromUnitVectors(rest.copy(at[j + 1]).sub(at[j]).normalize(), want);
        turn.multiply(bones[j].quaternion);
      }
    }
  }

  private readonly rests: Record<string, THREE.Vector3> = {};
  private rest(name: string): THREE.Vector3 {
    return (this.rests[name] ??= this.bones[name].position.clone());
  }
}

const CARRY = armsAt('oui', 0, HOLDING).left;
/** Course de la paupière, en radians autour de l'œil. */
const LID = 0.5;


/** Charge les personnes demandées ; celle dont le fichier manque reste absente. */
export async function loadPeople<S extends Soul>(who: readonly S[], tex: Textures, range: number): Promise<Person<S>[]> {
  const [{ GLTFLoader }, { MeshoptDecoder }, { MeshoptSimplifier: tool }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('meshoptimizer/simplifier')]);
  await tool.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const got = await Promise.all(who.map(async (name, i) => {
    try {
      return new Person(name, (await loader.loadAsync(await FILES[`../assets/gens/${name}.glb`]())).scene, tex, i + 1, range, tool);
    } catch (e) {
      console.warn('Personne absente', name, e);
      return null;
    }
  }));
  return got.filter((p) => p !== null);
}
