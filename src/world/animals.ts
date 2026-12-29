import type { BeastId } from '../survival/bestiary';
import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, mix, normalLocal, positionGeometry, select, sin, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, rng } from '../core/noise';
import { ASTIR } from '../survival/seasons';
import type { Items } from './items';
import type { Forest, Trunk } from './forest';
import { PLAIN } from './grande';
import { isle } from './isle';
import { beachMask, heightAt, jungle, shoreZ, slopeAt } from './terrain';
import type { N } from './tsl';

/**
 * Articulations. Chaque sommet porte le numéro de son membre (`joint.w`) et son pivot (`joint.xyz`) ;
 * l'attitude de la bête tient en quatre nombres, `userData.pose`, lus par le vertex shader.
 * Une bête reste donc un seul maillage, un seul appel de dessin.
 */
const BODY = 0, HEAD = 1, EAR = 2, FORE = 3, HIND = 4, LEG = 5, CLAW = 6, WING = 7, TAIL = 8;
/** Nuque du lapin : la tête et les oreilles tournent autour. */
const NAPE: [number, number, number] = [0, 0.18, 0.075];

const pose: N = (uniform(new THREE.Vector4()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }, self: { value: THREE.Vector4 }) => {
  if (object.userData.pose) self.value.copy(object.userData.pose);
});

/** Rotation de (y, z) autour de l'axe x. */
const pitchYZ = (v: N, a: N): N => vec3(v.x, v.y.mul(cos(a)).sub(v.z.mul(sin(a))), v.y.mul(sin(a)).add(v.z.mul(cos(a))));

/** Lapin : pose = (tête, oreilles, pattes avant, pattes arrière), en radians. */
const rabbitPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w;
  const p: N = vec3(positionGeometry).toVar(), n: N = vec3(normalLocal).toVar();
  const own: N = select(part.equal(EAR), pose.y, select(part.equal(FORE), pose.z, select(part.equal(HIND), pose.w, float(0))));
  p.assign(j.xyz.add(pitchYZ(p.sub(j.xyz), own)));
  n.assign(pitchYZ(n, own));
  const nod: N = select(part.equal(HEAD).or(part.equal(EAR)), pose.x, float(0)), nape: N = vec3(...NAPE);
  p.assign(nape.add(pitchYZ(p.sub(nape), nod)));
  (normalLocal as N).assign(pitchYZ(n, nod));
  return p;
})();

/** Crabe : pose = (phase de marche, ampleur, pinces levées, -). Les pattes voisines alternent. */
const crabPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w, p: N = vec3(positionGeometry).toVar();
  const reach: N = p.x.abs().sub(0.07).max(0).mul(9);
  const beat: N = pose.x.add(j.y);
  const step: N = vec3(cos(beat).mul(0.022), sin(beat).max(0).mul(0.026), 0).mul(reach.min(1)).mul(pose.y);
  p.addAssign(select(part.equal(LEG), step, vec3(0)));
  const raise: N = p.z.sub(0.045).max(0).mul(pose.z);
  p.addAssign(select(part.equal(CLAW), vec3(0, raise.mul(0.8), raise.mul(-0.25)), vec3(0)));
  return p;
})();

/** Oiseau en vol : pose = (battement du bras, retard de la main, ailes repliées, -). L'aile plie, elle ne pivote pas d'un bloc. */
const gullPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), p: N = vec3(positionGeometry).toVar();
  const shut: N = select(j.w.equal(WING), pose.z, float(0));
  // Repliées, les ailes se couchent le long du corps.
  p.assign(mix(p, vec3(p.x.mul(0.14).add(p.x.sign().mul(0.05)), p.y.add(0.03), p.z.sub(p.x.abs().mul(0.28))), shut));
  const span: N = p.x.abs(), hand: N = span.sub(0.4).max(0);
  p.addAssign(select(j.w.equal(WING), vec3(0, span.mul(pose.x).add(hand.mul(pose.y)), 0), vec3(0)));
  return p;
})();

/** Lézard : pose = (phase de marche, ampleur, -, -). Le corps ondule d'un bloc, les pattes suivent. */
const lizardPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), p: N = vec3(positionGeometry).toVar();
  const supple: N = select(j.w.equal(TAIL), float(0.02), float(0.008)), wave: N = sin(pose.x.add(p.z.mul(24))).mul(pose.y).mul(supple);
  const stepping: N = select(j.w.equal(LEG), sin(pose.x.add(j.y)).mul(0.016).mul(pose.y), float(0));
  p.addAssign(vec3(wave, 0, stepping));
  return p;
})();

type Species = 'crabe' | 'lapin' | 'rale' | 'lezard';

interface Kind {
  name: string;
  hp: number;
  walk: number;
  flee: number;
  /** Distance à laquelle il s'enfuit d'un marcheur ; le double devant un coureur. */
  wary: number;
  radius: number;
  /** Trop petit pour valoir un coup de lance. */
  tiny?: boolean;
  lives(x: number, z: number): boolean;
}

const KINDS: Record<Species, Kind> = {
  crabe: {
    name: 'crabe', hp: 0.35, walk: 0.25, flee: 1.5, wary: 2.6, radius: 0.32,
    lives: (x, z) => { const h = heightAt(x, z); return h > 0.05 && h < 1.1 && beachMask(x, z) > 0.5; },
  },
  lapin: {
    name: 'lapin', hp: 0.9, walk: 0.7, flee: 5.2, wary: 5.5, radius: 0.36,
    lives: (x, z) => { const h = heightAt(x, z); return h > 1.3 && h < 9 && slopeAt(x, z) < 0.6; },
  },
  rale: {
    name: 'râle', hp: 0.7, walk: 0.55, flee: 4.1, wary: 4.6, radius: 0.32,
    lives: (x, z) => jungle(x, z, heightAt(x, z)) > 0.15 && slopeAt(x, z) < 0.7,
  },
  lezard: {
    name: 'lézard', hp: 0.1, walk: 0.3, flee: 2.8, wary: 2.2, radius: 0.1, tiny: true,
    lives: (x, z) => { const h = heightAt(x, z); return h > 1.6 && slopeAt(x, z) < 0.9; },
  },
};

export interface Animal {
  /** Son rang dans son espèce, de 0 à 1 : les derniers s'absentent les premiers. */
  rank: number;
  species: Species;
  kind: Kind;
  object: THREE.Object3D;
  home: THREE.Vector2;
  yaw: number;
  hp: number;
  /** Secondes restantes de l'humeur en cours. */
  mood: number;
  state: 'repos' | 'marche' | 'fuite';
  /** Caractère : au-dessus de 1, farouche et vive ; en dessous, placide. */
  nerve: number;
  /** Entrain de sa promenade du moment. */
  dash: number;
  stride: number;
  /** Cap et allure affichés : la bête tourne et accélère, elle ne saute pas de l'un à l'autre. */
  heading: number;
  pace: number;
  /** Dressée, aux aguets. */
  alert: number;
  /** Secondes de chute, une fois touchée à mort. */
  falling: number;
  /** Secondes avant qu'un autre prenne sa place ; 0 s'il est là. */
  gone: number;
}

const RETURN = 150;
/** Le temps de rouler sur le flanc. */
export const FALL = 0.65;

/** Pièce de corps : une sphère étirée, teintée et légèrement tachetée. */
function lump(color: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, tilt = 0, detail = 12, joint: [number, number, number, number] = [0, 0, 0, BODY]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, detail, Math.max(5, detail - 4)).scale(sx, sy, sz);
  if (tilt) g.rotateX(tilt);
  g.translate(x, y, z);
  const c = new THREE.Color(color), p = g.attributes.position, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + 0.55 * fbm(p.getX(i) * 22, p.getY(i) * 22, p.getZ(i) * 22, 3);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(p.count * 4).map((_, i) => joint[i % 4]), 4));
  return g;
}

function rabbit(): THREE.BufferGeometry {
  const fur = 0x7d6a54, pale = 0xb9a88f, dark = 0x14100d;
  const head: [number, number, number, number] = [...NAPE, HEAD];
  const parts = [
    lump(fur, 0.085, 0.095, 0.15, 0, 0.13, -0.03, -0.15, 16),
    lump(fur, 0.075, 0.09, 0.09, 0, 0.125, -0.1),
    lump(fur, 0.05, 0.055, 0.07, 0, 0.225, 0.13, 0.2, 14, head),
    lump(pale, 0.032, 0.028, 0.03, 0, 0.205, 0.185, 0, 12, head),
    lump(pale, 0.035, 0.035, 0.03, 0, 0.15, -0.195),
    lump(pale, 0.055, 0.06, 0.06, 0, 0.12, 0.07),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(fur, 0.018, 0.075, 0.011, s * 0.024, 0.325, 0.095, -0.3, 12, [0, 0.265, 0.115, EAR]), lump(dark, 0.009, 0.01, 0.01, s * 0.044, 0.24, 0.155, 0, 7, head));
    parts.push(lump(fur, 0.034, 0.055, 0.07, s * 0.065, 0.08, -0.09, 0, 12, [0, 0.1, -0.11, HIND]), lump(pale, 0.02, 0.014, 0.065, s * 0.062, 0.014, -0.05, 0, 12, [0, 0.1, -0.11, HIND]), lump(fur, 0.017, 0.055, 0.02, s * 0.038, 0.05, 0.085, 0, 12, [0, 0.1, 0.085, FORE]));
  }
  return mergeGeometries(parts);
}

function crab(): THREE.BufferGeometry {
  const shell = 0x8a4a34, limb = 0x9c6146, dark = 0x0e0c0b;
  const claw: [number, number, number, number] = [0, 0, 0, CLAW];
  const parts = [lump(shell, 0.085, 0.032, 0.062, 0, 0.065, 0, 0, 16), lump(0xb89a80, 0.075, 0.022, 0.053, 0, 0.052, 0)];
  const bone = (a: THREE.Vector3, b: THREE.Vector3, r: number, beat = 0, part = LEG) => {
    const d = b.clone().sub(a), g = lump(limb, r, d.length() * 0.56, r, 0, 0, 0, 0, 7, [0, beat, 0, part]);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = 0.035 - i * 0.026, spread = z * 2.6, beat = i * Math.PI + (s > 0 ? 0 : Math.PI) + i * 0.35;
      parts.push(bone(v(s * 0.07, 0.06, z), v(s * 0.125, 0.092, spread), 0.0085, beat), bone(v(s * 0.125, 0.092, spread), v(s * 0.175, 0.004, spread * 1.35), 0.006, beat));
    }
    parts.push(bone(v(s * 0.06, 0.06, 0.045), v(s * 0.105, 0.07, 0.095), 0.012, 0, CLAW), lump(shell, 0.024, 0.02, 0.036, s * 0.09, 0.07, 0.125, 0, 12, claw), lump(shell, 0.008, 0.009, 0.024, s * 0.072, 0.072, 0.158, 0, 12, claw));
    parts.push(lump(dark, 0.007, 0.012, 0.007, s * 0.022, 0.098, 0.055, 0, 7));
  }
  return mergeGeometries(parts);
}

/** Râle : oiseau trapu qui ne vole plus, hautes pattes, queue courte dressée. Mêmes articulations que le lapin. */
function rail(): THREE.BufferGeometry {
  const back = 0x4a3523, breast = 0x5d5f60, bill = 0x9a3a20, leg = 0x8a5a3c;
  const head: [number, number, number, number] = [...NAPE, HEAD];
  const parts = [
    lump(back, 0.068, 0.075, 0.125, 0, 0.17, -0.02, 0.12, 16), lump(breast, 0.056, 0.066, 0.075, 0, 0.17, 0.055, 0, 14),
    lump(breast, 0.027, 0.062, 0.03, 0, 0.245, 0.095, 0.3, 12, head), lump(breast, 0.03, 0.029, 0.037, 0, 0.3, 0.118, 0, 12, head),
    lump(bill, 0.009, 0.01, 0.036, 0, 0.294, 0.168, 0.12, 8, head), lump(back, 0.026, 0.014, 0.036, 0, 0.32, 0.112, 0, 10, head),
    lump(0xd8d4c8, 0.02, 0.038, 0.022, 0, 0.235, -0.135, 0.5, 10), lump(back, 0.024, 0.045, 0.026, 0, 0.245, -0.122, 0.5, 10),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(back, 0.014, 0.048, 0.094, s * 0.063, 0.182, -0.03, 0.1, 12), lump(0x14100d, 0.005, 0.006, 0.006, s * 0.027, 0.306, 0.13, 0, 7, head));
    // Une patte par membre, avant et arrière : elles alternent.
    const hip: [number, number, number, number] = [0, 0.13, 0, s > 0 ? FORE : HIND];
    parts.push(lump(back, 0.019, 0.034, 0.024, s * 0.034, 0.125, 0, 0, 9, hip), lump(leg, 0.006, 0.06, 0.006, s * 0.034, 0.062, 0.002, 0, 7, hip), lump(leg, 0.015, 0.005, 0.036, s * 0.034, 0.006, 0.018, 0, 7, hip));
  }
  return mergeGeometries(parts);
}

function lizard(): THREE.BufferGeometry {
  const skin = 0x59613a, pale = 0x9a8f63, tail: [number, number, number, number] = [0, 0, 0, TAIL];
  const parts = [lump(skin, 0.016, 0.012, 0.05, 0, 0.02, 0, 0, 12), lump(skin, 0.012, 0.009, 0.02, 0, 0.026, 0.06, -0.15, 10), lump(pale, 0.012, 0.008, 0.045, 0, 0.014, 0, 0, 9)];
  for (let i = 0; i < 5; i++) parts.push(lump(skin, 0.0105 - i * 0.0018, 0.008 - i * 0.0013, 0.022, 0, 0.016 - i * 0.002, -0.055 - i * 0.026, 0, 7, tail));
  for (const s of [-1, 1]) for (const z of [0.03, -0.03]) parts.push(lump(skin, 0.02, 0.004, 0.006, s * 0.026, 0.012, z, 0, 7, [0, (s > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI), 0, LEG]));
  return mergeGeometries(parts);
}

function gull(white = 0xc9ccca, grey = 0x767d82, tip = 0x1a1c1e): THREE.BufferGeometry {
  const wing: [number, number, number, number] = [0, 0, 0, WING];
  const parts = [lump(white, 0.075, 0.07, 0.24, 0, 0, 0), lump(white, 0.05, 0.05, 0.07, 0, 0.025, 0.24), lump(0xb48a3a, 0.012, 0.013, 0.04, 0, 0.015, 0.32), lump(white, 0.055, 0.012, 0.11, 0, 0, -0.27)];
  for (const s of [-1, 1]) {
    parts.push(lump(grey, 0.24, 0.014, 0.085, s * 0.24, 0, 0.01, 0, 14, wing), lump(grey, 0.24, 0.01, 0.055, s * 0.58, 0, -0.035, 0, 14, wing), lump(tip, 0.07, 0.009, 0.03, s * 0.8, 0, -0.06, 0, 12, wing));
  }
  return mergeGeometries(parts);
}

function butterfly(): THREE.BufferGeometry {
  const parts = [lump(0x1a1410, 0.012, 0.012, 0.07, 0, 0, 0), lump(0x1a1410, 0.013, 0.013, 0.016, 0, 0.004, 0.075)];
  for (const s of [-1, 1]) parts.push(lump(0xc07a1c, 0.075, 0.003, 0.055, s * 0.08, 0.012, 0.035), lump(0x9a4a10, 0.055, 0.003, 0.045, s * 0.06, 0.008, -0.045), lump(0x14100c, 0.014, 0.004, 0.05, s * 0.145, 0.013, 0.045), lump(0x1a1410, 0.0015, 0.0015, 0.03, s * 0.012, 0.012, 0.11));
  return mergeGeometries(parts);
}

function firefly(): THREE.BufferGeometry {
  const parts = [lump(0x1c1712, 0.022, 0.016, 0.045, 0, 0, 0), lump(0x6a2414, 0.02, 0.013, 0.018, 0, 0.004, 0.05), lump(0xe8ff8a, 0.019, 0.015, 0.028, 0, -0.004, -0.05), lump(0xf6ffd0, 0.012, 0.01, 0.018, 0, 0.006, -0.056)];
  for (const s of [-1, 1]) parts.push(lump(0x1c1712, 0.0015, 0.0015, 0.025, s * 0.014, 0.012, 0.085));
  return mergeGeometries(parts);
}

/** Petite volée qui vit dans la canopée : elle s'envole d'un arbre à l'autre quand on approche. */
interface Flock { birds: THREE.Mesh[]; tree: number; from: THREE.Vector3; to: THREE.Vector3; /** Avancement du vol, 1 une fois posée. */ t: number; rest: number }
const FLOCK_WARY = 9;
/** Hauteur des perchoirs, selon l'arbre. */
const PERCH = { geant: 7.6, palmier: 6.3 } as const;
const canPerch = (t: Trunk): t is Trunk & { species: keyof typeof PERCH } => t.species in PERCH;

const posed = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
  const m = new THREE.Mesh(geometry, material);
  m.userData.pose = new THREE.Vector4();
  return m;
};

const LOOK = new THREE.Vector3();
/** Écart d'angle le plus court. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Vie de l'île : crabes sur l'estran, lapins dans les oyats, râles et lézards sous la jungle, oiseaux au-dessus. */
export class Animals {
  readonly group = new THREE.Group();
  readonly list: Animal[] = [];
  private readonly gulls: { object: THREE.Mesh; phase: number; radius: number; height: number; x: number; z: number; /** Cercle du moment : centre, rayon, hauteur ; et place dessus. */ ring: number[]; turn: number }[] = [];
  private readonly flocks: Flock[] = [];
  private readonly rand = rng(909);
  /** Humeur des bêtes : jamais deux fois la même, contrairement à leur place. */
  private readonly whim = Math.random;
  /** Une volée part : l'oreille l'apprend avant l'œil. */
  onFlush: (at: THREE.Vector3) => void = () => {};

  /** L'heure de l'île : à chaque saison ses bêtes. */
  private days = 0;
  private leapt = false;

  /** Ouvrages du joueur : on les contourne. */
  wall: (x: number, z: number) => boolean = () => false;

  constructor(private readonly items: Items, private readonly forest: Forest, many: number, private readonly range: number) {
    const skin = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 });
    const shell = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.4 });
    const feather = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 });
    this.feather = feather;
    skin.positionNode = rabbitPose;
    shell.positionNode = crabPose;
    feather.positionNode = gullPose;
    const scales = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55 });
    scales.positionNode = lizardPose;
    const bird = gull(), finch = gull(0x46603a, 0x35503a, 0x1b2a2c);
    const shapes = { lapin: rabbit(), crabe: crab(), rale: rail(), lezard: lizard() }, skins = { lapin: skin, crabe: shell, rale: skin, lezard: scales };
    const spawn = (species: Species, n: number, spot: () => [number, number]) => {
      for (let i = 0, tries = 0; i < n && tries < 600; tries++) {
        const [x, z] = spot();
        if (!KINDS[species].lives(x, z) || this.rock(x, z)) continue;
        const object = posed(shapes[species], skins[species]);
        object.castShadow = species !== 'lezard';
        object.position.set(x, heightAt(x, z), z);
        this.group.add(object);
        this.list.push({ rank: (i + 0.5) / n, species, kind: KINDS[species], object, home: new THREE.Vector2(x, z), yaw: this.rand() * 6.28, heading: 0, pace: 0, alert: 0, falling: 0, hp: KINDS[species].hp, mood: this.rand() * 4, nerve: 0.7 + this.whim() * 0.65, state: 'repos', stride: 0, gone: 0, dash: 1 });
        i++;
      }
    };
    spawn('crabe', 12, () => { const x = (this.rand() - 0.5) * 46; return [x, shoreZ(x) - 1 - this.rand() * 6]; });
    if (isle.id === 'grande') spawn('lapin', 14, () => [PLAIN.x + (this.rand() - 0.5) * 90, PLAIN.z + (this.rand() - 0.5) * 80]);
    spawn('lapin', 9, () => { const x = (this.rand() - 0.5) * 50; return [x, shoreZ(x) - 14 - this.rand() * 18]; });
    const wild = forest.trunks.filter((t) => t.species !== 'pin');
    const under = (): [number, number] => {
      const t = wild[Math.floor(this.rand() * wild.length)] ?? { x: 0, z: 0 }, a = this.rand() * 6.28, d = 1 + this.rand() * 3;
      return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
    };
    const crowd = isle.id === 'grande' ? 2 : 1;
    spawn('rale', 10 * crowd, under);
    spawn('lezard', many * crowd, under);
    const perches = forest.trunks.flatMap((t, i) => (canPerch(t) ? [i] : []));
    for (let f = 0; f < 4 && perches.length > 4; f++) {
      const tree = perches[Math.floor(((f + 0.5) / 4) * perches.length)], at = this.perch(tree);
      const birds = Array.from({ length: 5 }, () => {
        const object = posed(finch, feather);
        object.scale.setScalar(0.42);
        this.group.add(object);
        return object;
      });
      this.flocks.push({ birds, tree, from: at.clone(), to: at, t: 1, rest: 10 + this.rand() * 30 });
    }
    for (let i = 0; i < 5; i++) {
      const object = posed(bird, feather);
      this.group.add(object);
      const radius = 14 + i * 5, height = 13 + i * 2.5, x = (i - 2) * 12, z = (isle.id === 'grande' ? 84 : 52) + i * 9;
      this.gulls.push({ object, phase: i * 1.7, radius, height, x, z, ring: [x, z, radius, height], turn: i * 1.7 });
    }
  }

  private rock(x: number, z: number): boolean {
    return this.forest.near(x, z, 0.12) || this.wall(x, z) || this.items.groundAt(x, z) > heightAt(x, z) + 0.12;
  }

  private perch(tree: number): THREE.Vector3 {
    const t = this.forest.trunks[tree];
    return new THREE.Vector3(t.x, t.y + (canPerch(t) ? PERCH[t.species] : 5) * t.high, t.z);
  }

  /** Perchés, ils sautillent ; dérangés, ils gagnent un autre arbre en larges battements. */
  private flutter(f: Flock, dt: number, now: number, eye: THREE.Vector3, running: boolean): void {
    if (f.t >= 1) {
      const away = Math.hypot(f.to.x - eye.x, f.to.z - eye.z), scared = away < FLOCK_WARY * (running ? 1.6 : 1);
      if (scared || (f.rest -= dt) <= 0) {
        // Vers un arbre assez loin, plutôt à l'opposé du joueur.
        const { trunks } = this.forest;
        let next = f.tree, best = -1;
        for (let k = 0; k < 24; k++) {
          const i = Math.floor(this.rand() * trunks.length), t = trunks[i], d = Math.hypot(t.x - f.to.x, t.z - f.to.z);
          if (!canPerch(t) || d < 12 || d > 45) continue;
          const score = Math.hypot(t.x - eye.x, t.z - eye.z) - d * 0.3 + this.rand() * 8;
          if (score > best) [best, next] = [score, i];
        }
        f.rest = 18 + this.rand() * 40;
        if (next === f.tree) return;
        f.tree = next;
        f.from.copy(f.to);
        f.to = this.perch(next);
        f.t = 0;
        if (scared) this.onFlush(f.from);
      }
    } else f.t = Math.min(1, f.t + (dt * 7.5) / Math.max(10, f.from.distanceTo(f.to)));
    f.birds.forEach((b, i) => {
      // Ils partent l'un après l'autre et ne suivent pas tout à fait la même route.
      const t = Math.max(0, Math.min(1, f.t * 1.25 - i * 0.05)), fly = t > 0 && t < 1 ? 1 : 0, ease = t * t * (3 - 2 * t), a = i * 2.4, arc = Math.sin(t * Math.PI);
      const hop = fly ? 0 : Math.max(0, Math.sin(now * 1.1 + i * 2.7) - 0.96) * 2.5;
      b.position.lerpVectors(f.from, f.to, ease).add(new THREE.Vector3(Math.cos(a) * (0.9 + arc * 1.4), 0.25 * Math.sin(a * 3) + arc * (3.5 + i * 0.3) + hop, Math.sin(a) * (0.9 + arc * 1.4)));
      const dir = Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z), beat = Math.sin(now * 23 + i * 1.7);
      b.rotation.set(fly ? -0.25 * Math.cos(t * Math.PI) : -0.35, fly ? dir : a + Math.sin(now * 0.3 + i) * 0.8, 0, 'YXZ');
      b.userData.pose.set(fly * (beat * 0.75 + 0.1), fly * Math.sin(now * 23 + i * 1.7 - 1) * 0.6, 1 - fly, 0);
      b.visible = Math.hypot(b.position.x - eye.x, b.position.z - eye.z) < this.range * 1.2;
    });
  }

  /** Le plus proche devant `eye`, à portée d'arme. */
  within(eye: THREE.Vector3, forward: THREE.Vector3, reach: number): Animal | null {
    let best: Animal | null = null;
    const flat = Math.hypot(forward.x, forward.z) || 1;
    for (const a of this.list) {
      const x = a.object.position.x - eye.x, z = a.object.position.z - eye.z, d = Math.hypot(x, z);
      if (a.gone > 0 || a.kind.tiny || d > reach || (x * forward.x + z * forward.z) / (d * flat) < 0.7) continue;
      best = a;
      reach = d;
    }
    return best;
  }

  /** Animal touché par un projectile en `p`. */
  hitBy(p: THREE.Vector3): Animal | null {
    return this.list.find((a) => a.gone <= 0 && !a.kind.tiny && Math.hypot(a.object.position.x - p.x, a.object.position.y + 0.14 - p.y, a.object.position.z - p.z) < a.kind.radius) ?? null;
  }

  /** Renvoie vrai si la bête tombe. */
  hurt(a: Animal, damage: number): boolean {
    a.hp -= damage;
    a.state = 'fuite';
    a.mood = 5;
    if (a.hp > 0) return false;
    a.gone = RETURN;
    a.falling = FALL;
    return true;
  }

  /** Ce qu'on voit assez bien pour le reconnaître. `far` : la longue-vue rapproche tout, mais ne montre que son rond. */
  sighted(eye: THREE.Vector3, forward: THREE.Vector3, far: boolean): BeastId[] {
    const out = new Set<BeastId>(), sees = (p: THREE.Vector3, reach: number) => {
      const d = LOOK.copy(p).sub(eye).length();
      return d < reach * (far ? 6 : 1) && LOOK.dot(forward) > d * (far ? 0.985 : 0.86);
    };
    for (const a of this.list) if (a.gone <= 0 && a.object.visible && sees(a.object.position, a.kind.tiny ? 4 : 8)) out.add(a.species);
    if (this.gulls.some((g) => g.object.visible && sees(g.object.position, 26))) out.add('mouette');
    if (this.flocks.some((f) => f.birds.some((b) => b.visible && sees(b.position, 11)))) out.add('passereau');
    return [...out];
  }

  /** Une bête immobile, pour son portrait. */
  portrait(id: BeastId): THREE.Object3D | null {
    const like = id === 'mouette' ? this.gulls[0]?.object : id === 'passereau' ? this.flocks[0]?.birds[0] : this.list.find((a) => a.species === id)?.object as THREE.Mesh | undefined;
    if (like) return posed(like.geometry, like.material as THREE.Material);
    return id === 'papillon' || id === 'luciole' ? posed(id === 'papillon' ? butterfly() : firefly(), this.feather) : null;
  }
  private readonly feather: THREE.Material;

  /** Celles que l'on peut voir en ce moment. */
  readonly about: THREE.Vector3[] = [];
  /** Distance à laquelle elles s'alarment, selon la façon de marcher du joueur. */
  hush = 1;
  /** Banc qui attire les mouettes, s'il y en a un. */
  lure: { x: number; z: number } | null = null;

  update(dt: number, now: number, eye: THREE.Vector3, running: boolean, gullsOut: boolean, days: number): void {
    // Après un somme ou une traversée, chacune est déjà à sa place.
    this.leapt = Math.abs(days - this.days) > 0.03;
    this.days = days;
    this.about.length = 0;
    for (const a of this.list) {
      this.live(a, dt, now, eye, running);
      if (a.object.visible && !a.kind.tiny) this.about.push(a.object.position);
    }
    for (const f of this.flocks) this.flutter(f, dt, now, eye, running);
    for (const g of this.gulls) {
      g.object.visible = gullsOut;
      if (!gullsOut) continue;
      // Vers le banc, elles descendent et resserrent leurs cercles, l'une après l'autre.
      const { lure } = this, rank = g.phase / 1.7, to = lure ? [lure.x, lure.z, 2.6 + rank * 0.9, 4.2 + rank * 1.1] : [g.x, g.z, g.radius, g.height], k = this.leapt ? 1 : 1 - Math.exp(-dt * (0.34 - rank * 0.03));
      to.forEach((v, i) => (g.ring[i] += (v - g.ring[i]) * k));
      const [cx, cz, wide, high] = g.ring, t = (g.turn += dt * 0.16 * (1 + 1.6 * Math.max(0, 1 - wide / 12)));
      const x = cx + Math.cos(t) * wide * 1.6, z = cz + Math.sin(t) * wide;
      g.object.position.set(x, high + Math.sin(now * 0.4 + g.phase) * 1.5, z);
      g.object.rotation.set(-0.12 * Math.cos(now * 0.4 + g.phase), Math.atan2(-Math.sin(t) * 1.6, Math.cos(t)), -0.32 + 0.1 * Math.sin(now * 0.7 + g.phase), 'YXZ');
      // Longs planés, coupés de quelques battements ; le bout de l'aile traîne derrière le bras.
      const beat = Math.max(0, Math.sin(now * 0.5 + g.phase * 2)) ** 3, t8 = now * 8 + g.phase;
      g.object.userData.pose.set(Math.sin(t8) * 0.5 * beat + 0.1 + 0.03 * Math.sin(now * 1.3 + g.phase), Math.sin(t8 - 1.1) * 0.7 * beat - 0.22, 0, 0);
    }
  }

  private asleep(a: Animal): boolean {
    return a.rank > ASTIR[a.species](this.days);
  }

  private live(a: Animal, dt: number, now: number, eye: THREE.Vector3, running: boolean): void {
    const p = a.object.position, k = a.kind;
    if (a.falling > 0) {
      a.falling -= dt;
      const t = 1 - Math.max(0, a.falling) / FALL, over = Math.min(1, t * 1.9);
      p.y = heightAt(p.x, p.z) + Math.sin(over * Math.PI) * 0.1 + 0.03 * over;
      a.object.rotation.set(0, a.heading + (a.species === 'crabe' ? Math.PI / 2 : 0), over * over * (a.species === 'crabe' ? 2.9 : 1.45), 'YXZ');
      a.object.userData.pose.multiplyScalar(Math.exp(-dt * 6));
      a.object.visible = a.falling > 0;
      return;
    }
    if (a.gone > 0) {
      a.gone -= dt;
      if (a.gone > 0) return;
      if (this.asleep(a)) { a.gone = 8; return; }
      if (Math.hypot(a.home.x - eye.x, a.home.y - eye.z) < 14) { a.gone = 10; return; }
      p.set(a.home.x, heightAt(a.home.x, a.home.y), a.home.y);
      a.hp = k.hp;
      a.gone = 0;
      a.object.visible = true;
    }
    const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz);
    a.object.visible = d < (k.tiny ? this.range * 0.4 : this.range);
    // Elle s'en va hors de vue, et revient avec la belle saison.
    if ((d > 60 || this.leapt) && this.asleep(a)) {
      a.gone = 8;
      a.object.visible = false;
      return;
    }
    if (d > 70) return;
    a.mood -= dt;
    const wary = k.wary * a.nerve * this.hush * (running ? 2 : 1);
    // Il a entendu quelque chose : il se fige avant de détaler.
    const wake = a.state !== 'fuite' && d < wary * 1.7;
    a.alert += ((wake ? 1 : 0) - a.alert) * (1 - Math.exp(-dt * 7));
    if (d < wary) {
      if (a.state !== 'fuite') a.yaw = Math.atan2(dx, dz) + (this.whim() - 0.5) * 1.7;
      a.state = 'fuite';
      a.mood = Math.max(a.mood, 1.2);
    } else if (a.mood <= 0) {
      a.state = a.state === 'repos' ? 'marche' : 'repos';
      a.mood = a.state === 'repos' ? 1.2 + this.whim() ** 2 * 11 / a.nerve : 0.6 + this.whim() * 3.4;
      // Une envolée sans raison, de temps en temps.
      a.dash = this.whim() < 0.18 * a.nerve ? 2.2 : 0.7 + this.whim() * 0.6;
      const back = Math.atan2(a.home.x - p.x, a.home.y - p.z);
      a.yaw = Math.hypot(a.home.x - p.x, a.home.y - p.z) > 9 ? back + (this.whim() - 0.5) : this.whim() * 6.28;
    }
    const wanted = a.state === 'repos' || (wake && a.state === 'marche') ? 0 : a.state === 'marche' ? k.walk * a.dash : k.flee * (0.85 + a.nerve * 0.2);
    a.pace += (wanted - a.pace) * (1 - Math.exp(-dt * (a.state === 'fuite' ? 9 : 5)));
    const speed = a.pace < 0.04 ? 0 : a.pace;
    if (speed) {
      const step = speed * dt, look = 0.35 + step;
      let clear = false;
      // Contourne : le premier cap libre, du plus droit au plus détourné.
      for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8, 2.6]) {
        const yaw = a.yaw + turn, x = p.x + Math.sin(yaw) * look, z = p.z + Math.cos(yaw) * look;
        if (!k.lives(x, z) || this.rock(x, z)) continue;
        a.yaw = yaw;
        clear = true;
        break;
      }
      if (clear) {
        p.x += Math.sin(a.yaw) * step;
        p.z += Math.cos(a.yaw) * step;
      }
    }
    a.stride += speed * dt;
    a.heading += turnTo(a.heading, a.yaw) * (1 - Math.exp(-dt * (a.state === 'fuite' ? 12 : 4)));
    const ground = heightAt(p.x, p.z), limbs: THREE.Vector4 = a.object.userData.pose;
    // Chaque bête à son rythme.
    const own = now + a.home.x * 3.7;
    if (a.species === 'lapin') {
      const run = a.state === 'fuite' ? 1 : 0.45, phase = a.stride * (a.state === 'fuite' ? 3.2 : 5), going = Math.min(1, speed * 3);
      const lift = Math.abs(Math.sin(phase)) * going, push = Math.cos(phase) * Math.sign(Math.sin(phase)) * going;
      p.y = ground + lift * 0.16 * run;
      // Au repos : il broute par à-coups, une oreille tourne. Aux aguets : il se dresse.
      const calm = (1 - going) * (1 - a.alert), graze = Math.max(0, Math.sin(own * 0.6)) ** 0.5 * calm;
      a.object.rotation.set(-push * 0.55 * run - a.alert * 0.42, a.heading, 0, 'YXZ');
      const twitch = Math.max(0, Math.sin(own * 1.7) - 0.93) * 6 * Math.sin(own * 40);
      limbs.set(
        graze * (0.75 + 0.07 * Math.sin(own * 13)) + push * 0.3 + a.alert * 0.3,
        -0.9 * going * run - graze * 0.35 + a.alert * 0.35 + twitch * 0.25,
        (push * 1.1 - lift * 0.5) * run + a.alert * 0.6,
        (lift * 1.2 - push * 0.4) * run + a.alert * 0.42,
      );
      const squash = 1 + 0.12 * (lift - 0.5) * going;
      a.object.scale.set(1 / Math.sqrt(squash), 1 / squash ** 0.3, squash);
    } else if (a.species === 'rale') {
      const going = Math.min(1, speed * 3), phase = a.stride * (a.state === 'fuite' ? 9 : 17), swing = Math.sin(phase) * going;
      p.y = ground + Math.abs(Math.cos(phase)) * 0.012 * going;
      // Il picore ; en marche, sa tête avance par saccades ; il détale le corps à l'horizontale.
      const calm = (1 - going) * (1 - a.alert), peck = Math.max(0, Math.sin(own * 0.9)) * Math.max(0, Math.sin(own * 6.5)) ** 2 * calm;
      a.object.rotation.set((a.state === 'fuite' ? 0.3 : 0) * going + peck * 0.55 - a.alert * (1 - going) * 0.2, a.heading, swing * 0.05, 'YXZ');
      limbs.set(peck * 1.1 + (a.state === 'fuite' ? -0.15 : Math.sin(phase * 2) * 0.16) * going, 0, swing * 0.85 - peck * 0.55, -swing * 0.85 - peck * 0.55);
    } else if (a.species === 'lezard') {
      p.y = ground;
      a.object.rotation.set(-Math.max(0, Math.sin(own * 1.1) - 0.7) * 0.5 * (1 - Math.min(1, speed * 5)), a.heading, 0, 'YXZ');
      limbs.set(a.stride * 34, Math.min(1, speed * 5), 0, 0);
    } else {
      // Le crabe file de côté, les pinces hautes s'il se sent menacé.
      const going = Math.min(1, speed * 4);
      p.y = ground + going * Math.abs(Math.sin(a.stride * 40)) * 0.006;
      a.object.rotation.set(0, a.heading + Math.PI / 2, going * Math.sin(a.stride * 40) * 0.04, 'YXZ');
      const feed = Math.max(0, Math.sin(own * 0.8)) * (0.5 + 0.5 * Math.sin(own * 5));
      limbs.set(a.stride * 46, going, a.state === 'fuite' ? 1.1 : Math.max(a.alert * 1.3, feed * 0.5), 0);
    }
  }
}
