import type { BeastId } from '../survival/bestiary';
import * as THREE from 'three/webgpu';
import { lean } from '../core/lean';
import { rng } from '../core/noise';
import { sunAt } from '../survival/climate';
import { GAME, NATURE, charges, type Nature, type Species } from '../survival/hunt';
import { ASTIR } from '../survival/seasons';
import { isStock, room, STOCK, type Herd, type Stock } from '../survival/herd';
import { PEN } from './homestead';
import { HERON_LEGS, bat, beastPose, boar, butterfly, crab, crabPose, dolphin, firefly, frog, goat, gull, gullPose, heron, lizard, lizardPose, rabbit, rabbitPose, rail, swimPose, teal, turtle, turtlePose } from './beasts';
import { IGUANA, PHEASANT_LEGS, WHALE, deer, fox, hermit, iguana, macaw, pheasant, seal, whale } from './fauna';
import { dens } from './crop';
import type { Items } from './items';
import type { N } from './tsl';
import { normalView, positionViewDirection, uniform, vec3 } from 'three/tsl';
import type { Forest, Trunk } from './forest';
import { LAGOON, PLAIN } from './grande';
import type { Face } from '../survival/isles';
import { isle } from './isle';
import { WORLD_SIZE, beachMask, calm, freshAt, heightAt, jungle, shoreZ, slopeAt } from './terrain';
import { seaAt } from './tide';

/** Ce qu'une bête est (`hunt.ts`), et les lieux où elle peut se tenir. */
interface Kind extends Nature { lives(x: number, z: number): boolean }

const onLand = (low: number, high: number, steep: number) => (x: number, z: number) => { const h = heightAt(x, z); return h > low && h < high && slopeAt(x, z) < steep; };
/** Eau où l'on peut flotter ou patauger sans être roulé : sur la première île, seul le héron s'y risque. */
const still = (x: number, z: number) => calm(x, z) > 0.5 || freshAt(x, z);
const LIVES: Record<Species, (x: number, z: number) => boolean> = {
  crabe: (x, z) => { const h = heightAt(x, z); return h > 0.05 && h < 1.1 && beachMask(x, z) > 0.5; },
  lapin: onLand(1.3, 9, 0.6),
  rale: (x, z) => jungle(x, z, heightAt(x, z)) > 0.15 && slopeAt(x, z) < 0.7,
  lezard: onLand(1.6, 99, 0.9),
  sanglier: (x, z) => { const h = heightAt(x, z); return h > 1 && jungle(x, z, h) > 0.05 && slopeAt(x, z) < 0.65; },
  chevre: onLand(isle.id === 'grande' ? 7 : 5.5, 60, 1.05),
  sarcelle: (x, z) => heightAt(x, z) < seaAt(x, z) - 0.32 && still(x, z),
  tortue: (x, z) => { const h = heightAt(x, z); return h > -0.45 && h < 1.5 && beachMask(x, z) > 0.4; },
  heron: (x, z) => { const h = heightAt(x, z) - seaAt(x, z); return h > -0.3 && h < (isle.id === 'grande' ? 0.12 : 0.25) && (isle.id !== 'grande' || still(x, z)); },
  grenouille: (x, z) => { const h = heightAt(x, z); return h > 0.12 && h < (isle.id === 'grande' ? 2.2 : 5) && slopeAt(x, z) < 0.7; },
  cerf: (x, z) => { const h = heightAt(x, z); return h > 1.6 && h < 14 && slopeAt(x, z) < 0.65 && jungle(x, z, h) < 0.75; },
  faisan: onLand(1.4, 12, 0.6),
  iguane: (x, z) => { const h = heightAt(x, z); return h > 1.2 && h < 26 && slopeAt(x, z) < 0.95 && jungle(x, z, h) < 0.3; },
  renard: onLand(1.2, 16, 0.75),
  phoque: (x, z) => { const h = heightAt(x, z); return h > -0.95 && h < 1.1 && beachMask(x, z) > 0.35; },
  bernard: (x, z) => { const h = heightAt(x, z); return h > 0.3 && h < 1.6 && beachMask(x, z) > 0.5; },
};
/** Ce qui vit sur une île lointaine, selon son visage : espèce, nombre, et largeur de la bande si elle va en bande. */
const FAUNA: Record<Face, [Species, number, number?][]> = {
  foret: [['rale', 10], ['lezard', 12], ['sanglier', 4], ['cerf', 3, 12], ['faisan', 5], ['grenouille', 5, 12]],
  dent: [['chevre', 4, 9], ['chevre', 4, 10], ['chevre', 3, 9], ['rale', 6], ['lezard', 14], ['lapin', 6], ['iguane', 3]],
  croissant: [['iguane', 9], ['chevre', 3, 9], ['lezard', 10], ['lapin', 5], ['rale', 4]],
  table: [['cerf', 5, 14], ['cerf', 4, 12], ['lapin', 16], ['faisan', 8], ['renard', 2], ['lezard', 6]],
  atoll: [['sarcelle', 4, 8], ['heron', 2], ['lezard', 6], ['iguane', 2]],
  marais: [['heron', 4], ['sarcelle', 4, 8], ['sarcelle', 4, 8], ['grenouille', 5, 7], ['grenouille', 5, 7], ['grenouille', 4, 7], ['rale', 9], ['sanglier', 3], ['lezard', 8]],
};
/** Celles que l'on cherche d'abord sous les arbres. */
const SHADY: readonly Species[] = ['rale', 'lezard', 'sanglier'];
/** Clarté au bord des bêtes, à l'affût seulement : elles se détachent des feuilles. */
export const sense: N = uniform(0);
/** Celles que le renard poursuit, sans jamais les prendre. */
const HARES: readonly Species[] = ['lapin', 'faisan', 'rale'];
/** Hauteur du corps au-dessus du sol, pour celles dont l'origine est au milieu. */
const LEGS: Partial<Record<Species, number>> = { heron: HERON_LEGS, faisan: PHEASANT_LEGS };
const KINDS = Object.fromEntries(GAME.map((s) => [s, { ...NATURE[s], lives: LIVES[s] }])) as Record<Species, Kind>;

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
  state: 'repos' | 'marche' | 'fuite' | 'charge';
  /** Vol en cours : d'où, vers où, où il en est, et combien de temps il dure. */
  fly: { from: THREE.Vector3; to: THREE.Vector3; t: number; long: number } | null;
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
  /** Secondes avant d'oser foncer de nouveau. */
  tired?: number;
  /** Secondes de chute, une fois touchée à mort. */
  falling: number;
  /** Secondes avant qu'un autre prenne sa place ; 0 s'il est là. */
  gone: number;
  /** Temps qu'elle n'a pas encore vécu. */
  owed: number;
  /** Dernier demi-mètre de sol où elle pouvait aller. */
  trod?: number;
  /** Bouchées prises dans ta main, et celle qui te suit. */
  bites?: number;
  tame?: boolean;
  /** Bête d'un enclos : elle n'en sort pas, et rien ne l'effraie. `size` : un petit grandit. */
  pen?: Pen;
  size?: number;
  /** Une biche n'a pas de bois. */
  doe?: boolean;
  /** Secondes de course du renard derrière sa proie. */
  chase?: number;
  /** Bond par-dessus la clôture. */
  leap?: { from: THREE.Vector3; to: THREE.Vector3; t: number };
}
/** Un enclos, tel que les bêtes le voient. */
export interface Pen { x: number; z: number; herd?: Herd; /** Une bande en chemin, sans barrière : son milieu avance avec toi. */ loose?: true }

const RETURN = 150;
/** Hors de vue, une bête sur tant avance à chaque image. */
const UNSEEN = 6;
/** Le temps de rouler sur le flanc. */
export const FALL = 0.65;

/** Petite volée qui vit dans la canopée : elle s'envole d'un arbre à l'autre quand on approche. */
interface Flock { birds: THREE.Mesh[]; tree: number; from: THREE.Vector3; to: THREE.Vector3; /** Avancement du vol, 1 une fois posée. */ t: number; rest: number; /** Un couple d'aras, et non une volée de passereaux. */ ara?: boolean }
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
  onFlush: (at: THREE.Vector3, ara: boolean) => void = () => {};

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
    const coat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92 });
    const plate = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55 });
    const wet = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.28 });
    coat.positionNode = beastPose;
    plate.positionNode = turtlePose;
    wet.positionNode = swimPose;
    // Un liseré de lumière, prévu dès le départ : l'affût ne fait que l'allumer.
    const rim: N = (normalView as N).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(1.6).mul(0.85).add(0.12);
    for (const m of [skin, shell, feather, scales, coat, plate, wet]) m.emissiveNode = vec3(1, 0.82, 0.55).mul(rim).mul(sense) as N;
    const bird = gull(), finch = gull(0x46603a, 0x35503a, 0x1b2a2c);
    const shapes = { lapin: rabbit(), crabe: crab(), rale: rail(), lezard: lizard(), sanglier: boar(), chevre: goat(), sarcelle: teal(), tortue: turtle(), heron: heron(), grenouille: frog(), cerf: deer(), faisan: pheasant(), iguane: iguana(), renard: fox(), phoque: seal(), bernard: hermit() }, hind = deer(false);
    const skins = { lapin: skin, crabe: shell, rale: skin, lezard: scales, sanglier: coat, chevre: coat, sarcelle: feather, tortue: plate, heron: feather, grenouille: skin, cerf: coat, faisan: feather, iguane: scales, renard: coat, phoque: wet, bernard: shell };
    this.body = (species) => posed(shapes[species], skins[species]);
    const SIZES: Partial<Record<Species, number>> = { iguane: IGUANA, bernard: 0.62, lapin: 1.2 };
    const spawn = (species: Species, n: number, spot: () => [number, number]) => {
      for (let i = 0, tries = 0; i < n && tries < 600; tries++) {
        const [x, z] = spot();
        if (!KINDS[species].lives(x, z) || this.rock(x, z)) continue;
        const doe = species === 'cerf' && i > 0, object = posed(doe ? hind : shapes[species], skins[species]);
        object.castShadow = !KINDS[species].tiny;
        object.position.set(x, heightAt(x, z), z);
        this.group.add(object);
        this.list.push({ rank: (i + 0.5) / n, species, kind: KINDS[species], object, home: new THREE.Vector2(x, z), yaw: this.rand() * 6.28, heading: 0, pace: 0, alert: 0, falling: 0, hp: KINDS[species].hp, mood: this.rand() * 4, nerve: 0.7 + this.whim() * 0.65, state: 'repos', stride: 0, gone: 0, owed: 0, dash: 1, fly: null, size: SIZES[species], doe });
        i++;
      }
    };
    spawn('crabe', 12, () => { const x = (this.rand() - 0.5) * 46; return [x, shoreZ(x) - 1 - this.rand() * 6]; });
    if (isle.id === 'grande') spawn('lapin', 14, () => [PLAIN.x + (this.rand() - 0.5) * 90, PLAIN.z + (this.rand() - 0.5) * 80]);
    if (!isle.far) spawn('lapin', 9, () => { const x = (this.rand() - 0.5) * 50; return [x, shoreZ(x) - 14 - this.rand() * 18]; });
    const face = isle.far?.face, wild = forest.trunks.filter((t) => t.species !== 'pin');
    const under = (): [number, number] => {
      const t = wild[Math.floor(this.rand() * wild.length)] ?? { x: 0, z: 0 }, a = this.rand() * 6.28, d = 1 + this.rand() * 3;
      return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
    };
    const crowd = isle.id === 'grande' ? 2 : 1;
    if (!isle.far) {
      spawn('rale', 10 * crowd, under);
      spawn('lezard', many * crowd, under);
    }
    // Par bandes, autour d'un lieu tiré une fois pour toutes ; seul, chacun chez soi.
    const spread = WORLD_SIZE * 0.72, anywhere = (): [number, number] => [(this.rand() - 0.5) * spread, (this.rand() - 0.5) * spread];
    const band = (species: Species, n: number, near: number, from = anywhere) => {
      let at: [number, number] | null = null;
      for (let i = 0; i < 900 && !at; i++) {
        const q = from();
        if (KINDS[species].lives(...q) && !this.rock(...q)) at = q;
      }
      if (at) spawn(species, n, () => [at[0] + (this.rand() - 0.5) * near, at[1] + (this.rand() - 0.5) * near]);
    };
    if (face) for (const [species, n, near] of FAUNA[face]) {
      const count = species === 'lezard' && many < 12 ? Math.ceil(n / 2) : n, from = SHADY.includes(species) && wild.length > 9 ? under : anywhere;
      if (near) band(species, count, near, from);
      else spawn(species, count, from);
    }
    else band('chevre', 3, 9);
    if (isle.id === 'grande') {
      band('chevre', 4, 10);
      spawn('sanglier', 5, under);
      band('sarcelle', 4, 8, () => [LAGOON.x + (this.rand() - 0.5) * 80, LAGOON.z - this.rand() * 26]);
      band('sarcelle', 3, 6);
      spawn('heron', 3, anywhere);
      const damp = (): [number, number] => { const q = anywhere(); return freshAt(q[0] + 3, q[1]) || freshAt(q[0] - 3, q[1]) || freshAt(q[0], q[1] + 3) ? q : [0, 9e3]; };
      for (let i = 0; i < 4; i++) band('grenouille', 3, 5, damp);
    } else if (!isle.far) {
      spawn('heron', 1, () => { const x = (this.rand() - 0.5) * 60; return [x, shoreZ(x) + this.rand() - 0.5]; });
      band('grenouille', 5, 12, under);
    }
    spawn('tortue', face === 'atoll' ? 5 : 2, () => { const x = (this.rand() - 0.5) * 60; return [x, shoreZ(x) + 0.4 + this.rand()]; });
    // Les derniers venus : tirés après les autres, ils ne déplacent personne.
    const meadow = (): [number, number] => (isle.id === 'grande' ? [PLAIN.x + (this.rand() - 0.5) * 100, PLAIN.z + (this.rand() - 0.5) * 90] : isle.far ? anywhere() : (() => { const x = (this.rand() - 0.5) * 54; return [x, shoreZ(x) - 12 - this.rand() * 26]; })());
    const strand = (): [number, number] => { const x = (this.rand() - 0.5) * 70; return [x, shoreZ(x) - this.rand() * (isle.far ? 17 : 5) + 1]; };
    if (isle.id === 'grande') {
      band('cerf', 4, 12, meadow);
      band('cerf', 3, 12);
      spawn('renard', 2, meadow);
    }
    if (!isle.far) spawn('faisan', isle.id === 'grande' ? 7 : 4, meadow);
    if (!isle.far) spawn('iguane', isle.id === 'grande' ? 6 : 3, anywhere);
    if (face !== 'marais' && face !== 'foret') band('phoque', 3, 7, () => { const [x, z] = strand(); return heightAt(x, z + 9) < -0.75 ? [x, z] : [0, 9e3]; });
    spawn('bernard', face === 'atoll' ? 13 : 7, strand);
    // Où se poser après l'envol.
    for (const s of ['sarcelle', 'heron', 'faisan'] as const) for (let i = 0; i < 1400 && this.haunts[s].length < 40; i++) {
      const [x, z] = s === 'heron' && isle.id === 'epave' ? (() => { const x = (this.rand() - 0.5) * 70; return [x, shoreZ(x) + this.rand() - 0.5]; })() : s === 'faisan' ? meadow() : anywhere();
      if (KINDS[s].lives(x, z) && !this.rock(x, z)) this.haunts[s].push([x, z]);
    }
    const back = dolphin();
    for (let i = 0; i < 3; i++) {
      const object = posed(back, wet);
      object.visible = false;
      object.scale.setScalar(1.5 - i * 0.14);
      this.group.add(object);
      this.pod.push(object);
    }
    this.giant = posed(whale(), wet);
    this.giant.visible = false;
    this.giant.scale.setScalar(WHALE);
    this.group.add(this.giant);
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
      const radius = 14 + i * 5, height = 13 + i * 2.5, x = (i - 2) * 12, z = (isle.id === 'grande' ? 84 : isle.far ? shoreZ(0) - 6 : 52) + i * 9;
      this.gulls.push({ object, phase: i * 1.7, radius, height, x, z, ring: [x, z, radius, height], turn: i * 1.7 });
    }
    const tops = forest.trunks.flatMap((t, i) => (t.species === 'geant' ? [i] : [])), parrot = macaw();
    for (let f = 0; f < (isle.id === 'grande' ? 2 : 1) && tops.length > 3; f++) {
      const tree = tops[Math.floor(this.rand() * tops.length)], at = this.perch(tree), birds = [0, 1].map(() => {
        const object = posed(parrot, feather);
        object.scale.setScalar(0.72);
        this.group.add(object);
        return object;
      });
      this.flocks.push({ birds, tree, from: at.clone(), to: at, t: 1, rest: 8 + this.rand() * 20, ara: true });
    }
  }

  /** Une bête de plus, sans matière nouvelle. */
  private readonly body: (species: Species) => THREE.Mesh;
  /** Enclos debout, et ce que l'on tend : une plante en main, sans courir. */
  pens: () => readonly Pen[] = () => [];
  bait = false;
  /** Elle est entrée dans un enclos. */
  onPenned: (pen: Pen, species: Stock) => void = () => {};

  /** Bête que l'on peut nourrir à la main : tout près, devant soi, ni enfuie ni enfermée. */
  tameable(eye: THREE.Vector3, forward: THREE.Vector3, reach = 2.3): Animal | null {
    const a = this.within(eye, forward, reach);
    return a && isStock(a.species) && !a.tame && a.falling <= 0 ? a : null;
  }
  /** Une bouchée ; vrai si, désormais, elle suit. */
  offer(a: Animal): boolean {
    a.bites = (a.bites ?? 0) + 1;
    a.state = 'repos';
    a.mood = 3;
    a.tame = a.bites >= STOCK[a.species as Stock].shy;
    return a.tame;
  }
  /** Celle qui suit, s'il y en a une. */
  get follower(): Animal | null {
    return this.list.find((a) => a.tame) ?? null;
  }
  /** Les bêtes d'un enclos passent dans un autre, ou sur le chemin, sans disparaître. */
  shift(from: Pen, to: Pen, n = Infinity): void {
    for (const a of this.list) if (a.pen === from && a.falling <= 0 && n-- > 0) {
      a.pen = to;
      a.home.x += to.x - from.x;
      a.home.y += to.z - from.z;
    }
  }
  /** On en prend une dans l'enclos : elle tombe sur place. */
  cull(pen: Pen): THREE.Vector3 | null {
    const a = this.list.find((b) => b.pen === pen && b.falling <= 0);
    if (!a) return null;
    a.falling = FALL;
    a.gone = 9e9;
    return a.object.position;
  }

  private tally = 0;
  /** Autant de bêtes dans chaque enclos que sa bande en compte. */
  private muster(dt: number): void {
    if ((this.tally -= dt) > 0) return;
    this.tally = 0.7;
    const pens = this.pens();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      if (!a.pen || a.falling > 0 || (pens.includes(a.pen) && a.pen.herd?.species === a.species && a.gone <= 0)) continue;
      this.group.remove(a.object);
      this.list.splice(i, 1);
    }
    for (const pen of pens) {
      const { herd } = pen, here = this.list.filter((a) => a.pen === pen && a.falling <= 0);
      if (!herd) continue;
      for (let i = here.length; i < herd.n; i++) this.shut(pen, herd.species, null);
      for (const a of here.slice(herd.n)) a.gone = 9e9;
      // Le dernier venu, s'il est né ici, est encore petit.
      const young = here.length > 2 ? here[here.length - 1] : null;
      for (const a of here) a.size = a === young ? Math.min(1, 0.55 + 0.45 * Math.max(0, this.days - herd.grow)) : 1;
    }
  }
  private shut(pen: Pen, species: Stock, from: THREE.Vector3 | null): void {
    const object = this.body(species), t = this.whim() * 6.28, r = this.whim() * 1.1, to = new THREE.Vector3(pen.x + Math.sin(t) * r, 0, pen.z + Math.cos(t) * r);
    to.y = heightAt(to.x, to.z);
    object.castShadow = true;
    object.position.copy(from ?? to);
    this.group.add(object);
    this.list.push({ rank: 0, species, kind: KINDS[species], object, home: new THREE.Vector2(to.x + this.whim(), to.z), yaw: this.whim() * 6.28, heading: 0, pace: 0, alert: 0, falling: 0, hp: 9, mood: this.whim() * 4, nerve: 0.7 + this.whim() * 0.5, state: 'repos', stride: 0, gone: 0, owed: 0, dash: 1, fly: null, pen, ...(from && { leap: { from: from.clone(), to, t: 0 } }) });
  }

  /** Celle qui suit marche dans tes pas ; près d'un enclos où il reste de la place, elle y entre. */
  private follow(a: Animal, dx: number, dz: number, d: number): number {
    const p = a.object.position, species = a.species as Stock;
    const pen = this.pens().find((q) => !q.loose && room(q.herd, species) && Math.hypot(q.x - p.x, q.z - p.z) < PEN.r + 2.4);
    if (pen) {
      a.tame = false;
      a.bites = 0;
      a.gone = RETURN;
      a.object.visible = false;
      this.shut(pen, species, p);
      this.onPenned(pen, species);
      return 0;
    }
    if (d > 34) a.tame = false;
    a.yaw = Math.atan2(-dx, -dz);
    a.state = d > 2.3 ? 'marche' : 'repos';
    return d > 7 ? a.kind.flee * 0.85 : d > 2.3 ? Math.max(1.5, d * 0.62) : 0;
  }

  /** Une bête menée rejoint sa bande, chacune à sa place ; une fois rendue, elle broute. Null : elle fait ce qu'elle veut. */
  private join(a: Animal, pen: Pen): number | null {
    const p = a.object.position, turn = a.nerve * 47, wide = pen.loose ? 1.5 : 0.8, x = pen.x + Math.sin(turn) * wide - p.x, z = pen.z + Math.cos(turn) * wide - p.z, d = Math.hypot(x, z);
    if (d < (pen.loose ? 1.3 : 0.5)) return null;
    a.yaw = Math.atan2(x, z);
    a.state = 'marche';
    return Math.min(a.kind.flee * 0.85, Math.max(0.9, d * 0.8));
  }

  private readonly haunts: Record<'sarcelle' | 'heron' | 'faisan', [number, number][]> = { sarcelle: [], heron: [], faisan: [] };
  private readonly giant: THREE.Mesh;
  private roam = { wait: 200 + Math.random() * 320, x: 0, z: 0, dx: 1, t: -1, blown: 0 };
  /** La baleine souffle ; une dernière fois, elle plonge. */
  onBlow: (at: THREE.Vector3, dive: boolean) => void = () => {};
  private readonly pod: THREE.Mesh[] = [];
  /** Passage des dauphins : attente, départ, direction, temps écoulé. */
  private pass = { wait: 60 + Math.random() * 120, x: 0, z: 0, dx: 1, dz: 0, t: -1, leapt: [0, 0, 0] };
  /** Ils percent la surface : de l'écume et un souffle. */
  onSplash: (at: THREE.Vector3) => void = () => {};
  /** Elle prévient, bouscule, bêle. */
  onCall: (a: Animal, what: 'grogne' | 'bouscule' | 'bele' | 'envol' | 'plonge') => void = () => {};
  /** Ceux qui vivent ici : les bêtes s'en méfient un peu moins que de toi. */
  folk: () => Iterable<{ x: number; z: number }> = () => [];

  /** De temps en temps, par beau jour, trois dauphins longent la côte ; un radeau au large les attire. */
  private cruise(dt: number, now: number, eye: THREE.Vector3, fair: boolean): void {
    const s = this.pass, afloat = heightAt(eye.x, eye.z) < -2;
    if (s.t < 0) {
      if (!fair || (s.wait -= dt * (afloat ? 3 : 1)) > 0) return;
      const way = this.whim() < 0.5 ? 1 : -1;
      // Une ligne droite au large, sans jamais frôler le fond.
      for (let k = 0; k < 18; k++) {
        const z = afloat ? eye.z + 10 + k * 3 : shoreZ(eye.x) + 17 + k * 5;
        if (![-26, -13, 0, 13, 26].every((d) => heightAt(eye.x + d, z) < -1.35)) continue;
        Object.assign(s, { x: eye.x - way * 62, z, dx: way, t: 0, leapt: [0, 0, 0] });
        break;
      }
      s.wait = 150 + this.whim() * 260;
      if (s.t < 0) return;
    }
    s.t += dt;
    const done = s.t > 34;
    this.pod.forEach((d, i) => {
      const u = s.t * 3.9 - i * 2.6, x = s.x + s.dx * u, z = s.z + (i - 1) * 2.4 + Math.sin(s.t * 0.4 + i) * 1.2;
      // Une respiration sur trois devient un saut.
      const beat = (s.t + i * 1.13) / 3.1, n = Math.floor(beat), k = beat - n, leap = (n + i) % 3 === 0, high = leap ? 1.7 : 0.35, up = Math.max(0, Math.sin((k - 0.3) * Math.PI / 0.4)) * (k > 0.3 && k < 0.7 ? 1 : 0);
      d.position.set(x, seaAt(x, z) - 0.62 + up * (high + 0.45), z);
      const slope = k > 0.3 && k < 0.7 ? Math.cos((k - 0.3) * Math.PI / 0.4) : 0;
      d.rotation.set(-slope * (leap ? 0.75 : 0.28), s.dx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ');
      d.userData.pose.set(now * 7 + i, 1 - up * 0.6, 0, 0);
      d.visible = !done && u > 0 && heightAt(x, z) < -1.2;
      if (d.visible && s.leapt[i] !== n && k > (leap ? 0.68 : 0.32)) {
        s.leapt[i] = n;
        this.onSplash(d.position);
      }
    });
    if (done) s.t = -1;
  }

  /** Bien plus rare : une baleine passe au grand large, souffle quatre fois, puis lève la queue et s'enfonce. */
  private breach(dt: number, now: number, eye: THREE.Vector3, fair: boolean): void {
    const s = this.roam, w = this.giant, BREATH = 9;
    if (s.t < 0) {
      if (!fair || (s.wait -= dt) > 0) return;
      const way = this.whim() < 0.5 ? 1 : -1, x = eye.x - way * 44;
      s.wait = 420 + this.whim() * 500;
      for (let z = shoreZ(eye.x) + 44; z < shoreZ(eye.x) + 135; z += 5) {
        if (![0, 22, 44, 66, 88].every((d) => heightAt(x + way * d, z) < -2.7)) continue;
        Object.assign(s, { x, z, dx: way, t: 0, blown: -1 });
        break;
      }
      if (s.t < 0) return;
    }
    s.t += dt;
    const n = Math.floor(s.t / BREATH), k = s.t / BREATH - n, last = n === 3, x = s.x + s.dx * s.t * 2.1, sea = seaAt(x, s.z), up = Math.sin(Math.min(1, k / 0.62) * Math.PI) ** 1.3;
    const dive = last ? Math.max(0, Math.min(1, (k - 0.3) / 0.3)) : 0, sunk = last ? Math.max(0, (k - 0.62) / 0.38) : 0;
    w.position.set(x, sea - 3 + up * 2.3 + dive * 0.5 - sunk * 9, s.z);
    w.rotation.set((k < 0.62 ? -Math.cos((k / 0.62) * Math.PI) * 0.16 : 0.16 * (1 - (k - 0.62) / 0.38)) + dive * 0.62, s.dx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ');
    w.userData.pose.set(now * 1.3, 0.45, 0, 0);
    w.visible = n < 4;
    if (w.visible && s.blown < n && k > 0.17) {
      s.blown = n;
      this.onBlow(LOOK.set(x + s.dx * 3, sea + 0.4, s.z).clone(), last);
    }
    if (n >= 4) s.t = -1;
  }

  /** Prend l'air, seul ou avec toute la bande, et se repose plus loin. */
  private takeOff(a: Animal, eye: THREE.Vector3): void {
    const spots = this.haunts[a.species as 'sarcelle' | 'heron' | 'faisan'], p = a.object.position;
    let to: [number, number] | null = null, top = -Infinity;
    for (let k = 0; k < 12 && spots.length; k++) {
      const q = spots[Math.floor(this.whim() * spots.length)], far = Math.hypot(q[0] - eye.x, q[1] - eye.z), long = Math.hypot(q[0] - p.x, q[1] - p.z);
      if (far < 22 || long < 14) continue;
      const score = Math.min(far, 45) - long * 0.4 + this.whim() * 10;
      if (score > top) [top, to] = [score, q];
    }
    if (!to) return;
    const go = (b: Animal, dx: number, dz: number) => {
      const x = to[0] + dx, z = to[1] + dz, ok = b.kind.lives(x, z);
      const end = new THREE.Vector3(ok ? x : to[0], 0, ok ? z : to[1]);
      end.y = this.level(b, end.x, end.z);
      b.fly = { from: b.object.position.clone(), to: end, t: 0, long: Math.max(3, b.object.position.distanceTo(end) / (b.species === 'heron' ? 6.5 : 10)) };
      b.home.set(end.x, end.z);
      b.yaw = Math.atan2(end.x - b.object.position.x, end.z - b.object.position.z);
      b.state = 'repos';
      b.mood = 4 + this.whim() * 6;
    };
    go(a, 0, 0);
    if (a.kind.herd) for (const b of this.list) {
      if (b === a || b.species !== a.species || b.gone > 0 || b.fly || b.object.position.distanceTo(p) > 14) continue;
      go(b, (this.whim() - 0.5) * 6, (this.whim() - 0.5) * 6);
      b.fly!.t = -0.05 - this.whim() * 0.12;
    }
    if (a.object.visible) this.onCall(a, 'envol');
  }

  /** Hauteur à laquelle elle se tient : au sol, ou posée sur l'eau. */
  private level(a: Animal, x: number, z: number): number {
    const ground = heightAt(x, z);
    return a.species === 'faisan' ? ground + PHEASANT_LEGS : a.species === 'phoque' ? Math.max(ground, seaAt(x, z) - 0.16) : a.species === 'sarcelle' ? Math.max(ground, seaAt(x, z)) + 0.035 : a.species === 'heron' ? Math.max(ground, seaAt(x, z) - 0.3) + HERON_LEGS : ground;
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
          if (!canPerch(t) || (f.ara && t.species !== 'geant') || d < 12 || d > 45) continue;
          const score = Math.hypot(t.x - eye.x, t.z - eye.z) - d * 0.3 + this.rand() * 8;
          if (score > best) [best, next] = [score, i];
        }
        f.rest = 18 + this.rand() * 40;
        if (next === f.tree) return;
        f.tree = next;
        f.from.copy(f.to);
        f.to = this.perch(next);
        f.t = 0;
        if (scared || f.ara) this.onFlush(f.from, !!f.ara);
      }
    } else f.t = Math.min(1, f.t + (dt * 7.5) / Math.max(10, f.from.distanceTo(f.to)));
    f.birds.forEach((b, i) => {
      // Ils partent l'un après l'autre et ne suivent pas tout à fait la même route.
      const t = Math.max(0, Math.min(1, f.t * 1.25 - i * 0.05)), fly = t > 0 && t < 1 ? 1 : 0, ease = t * t * (3 - 2 * t), a = i * 2.4, arc = Math.sin(t * Math.PI);
      const hop = fly ? 0 : Math.max(0, Math.sin(now * 1.1 + i * 2.7) - 0.96) * 2.5;
      b.position.lerpVectors(f.from, f.to, ease).add(new THREE.Vector3(Math.cos(a) * (0.9 + arc * 1.4), 0.25 * Math.sin(a * 3) + arc * (3.5 + i * 0.3) + hop, Math.sin(a) * (0.9 + arc * 1.4)));
      const dir = Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z), rate = f.ara ? 13 : 23, beat = Math.sin(now * rate + i * 1.7);
      b.rotation.set(fly ? -0.25 * Math.cos(t * Math.PI) : -0.35, fly ? dir : a + Math.sin(now * 0.3 + i) * 0.8, 0, 'YXZ');
      b.userData.pose.set(fly * (beat * 0.75 + 0.1), fly * Math.sin(now * rate + i * 1.7 - 1) * 0.6, 1 - fly, 0);
      b.visible = Math.hypot(b.position.x - eye.x, b.position.z - eye.z) < this.range * lean.life * (f.ara ? 1.7 : 1.2);
    });
  }

  /** Le plus proche devant `eye`, à portée d'arme. */
  within(eye: THREE.Vector3, forward: THREE.Vector3, reach: number): Animal | null {
    let best: Animal | null = null;
    const flat = Math.hypot(forward.x, forward.z) || 1;
    for (const a of this.list) {
      const x = a.object.position.x - eye.x, z = a.object.position.z - eye.z, d = Math.hypot(x, z);
      if (a.gone > 0 || a.pen || a.kind.tiny || a.kind.spared || d > reach + a.kind.radius * 0.6 || (x * forward.x + z * forward.z) / (d * flat) < 0.7) continue;
      best = a;
      reach = d;
    }
    return best;
  }

  /** Animal touché par un projectile en `p`. */
  hitBy(p: THREE.Vector3): Animal | null {
    return this.list.find((a) => a.gone <= 0 && !a.pen && !a.kind.tiny && Math.hypot(a.object.position.x - p.x, a.object.position.y + (a.kind.heart ?? 0.14) - p.y, a.object.position.z - p.z) < a.kind.radius) ?? null;
  }

  /** Renvoie vrai si la bête tombe. */
  hurt(a: Animal, damage: number): boolean {
    // Celles que l'on ne chasse pas n'en souffrent pas : elles s'écartent, c'est tout.
    if (!a.kind.spared) a.hp -= damage;
    a.state = 'fuite';
    a.tame = false;
    a.bites = 0;
    a.mood = 5;
    if (a.hp > 0 && a.kind.herd) this.alarm(a);
    if (a.hp > 0) return false;
    a.gone = RETURN;
    a.falling = FALL;
    return true;
  }

  /** Que l'une détale, et toute la bande la suit. */
  private alarm(a: Animal): void {
    for (const b of this.list) {
      if (b === a || b.pen || b.tame || b.species !== a.species || b.gone > 0 || b.state === 'fuite' || b.object.position.distanceTo(a.object.position) > 13) continue;
      b.state = 'fuite';
      b.yaw = a.yaw + (this.whim() - 0.5) * 0.7;
      b.mood = 2 + this.whim() * 2;
    }
  }

  /** Ce qu'on voit assez bien pour le reconnaître. `far` : la longue-vue rapproche tout, mais ne montre que son rond. */
  sighted(eye: THREE.Vector3, forward: THREE.Vector3, far: boolean): BeastId[] {
    const out = new Set<BeastId>(), sees = (p: THREE.Vector3, reach: number) => {
      const d = LOOK.copy(p).sub(eye).length();
      return d < reach * (far ? 6 : 1) && LOOK.dot(forward) > d * (far ? 0.985 : 0.86);
    };
    for (const a of this.list) if (a.gone <= 0 && a.object.visible && sees(a.object.position, a.kind.tiny ? 4 : a.kind.large ? 16 : a.kind.wings ? 12 : 8)) out.add(a.species);
    if (this.pod.some((d) => d.visible && d.position.y > seaAt(d.position.x, d.position.z) - 0.4 && sees(d.position, 55))) out.add('dauphin');
    if (this.gulls.some((g) => g.object.visible && sees(g.object.position, 26))) out.add('mouette');
    if (this.giant.visible && this.giant.position.y > seaAt(this.giant.position.x, this.giant.position.z) - 1.8 && sees(this.giant.position, 135)) out.add('baleine');
    for (const f of this.flocks) if (f.birds.some((b) => b.visible && sees(b.position, f.ara ? 20 : 11))) out.add(f.ara ? 'ara' : 'passereau');
    return [...out];
  }

  /** Une bête immobile, pour son portrait. */
  portrait(id: BeastId): THREE.Object3D | null {
    const like = id === 'mouette' ? this.gulls[0]?.object : id === 'passereau' ? this.flocks.find((f) => !f.ara)?.birds[0] : id === 'ara' ? this.flocks.find((f) => f.ara)?.birds[0] : id === 'dauphin' ? this.pod[0] : id === 'baleine' ? this.giant : this.list.find((a) => a.species === id)?.object as THREE.Mesh | undefined;
    if (like) {
      const m = posed(like.geometry, like.material as THREE.Material);
      if (id === 'heron' || id === 'sarcelle' || id === 'faisan' || id === 'ara') m.userData.pose.z = 1;
      return m;
    }
    // Celles d'une autre île n'ont pas de bête ici, mais gardent leur portrait.
    if ((GAME as readonly string[]).includes(id)) return this.body(id as Species);
    const shape = { papillon: butterfly, luciole: firefly, chauvesouris: bat, ara: macaw }[id as string];
    return shape ? posed(shape(), this.feather) : null;
  }
  private readonly feather: THREE.Material;

  /** Celles que l'on peut voir en ce moment. */
  readonly about: THREE.Vector3[] = [];
  /** Distance à laquelle elles s'alarment, selon la façon de marcher du joueur. */
  hush = 1;
  /** Ce que le vent leur porte de toi, selon l'endroit où elles sont : au-dessus de 1, elles te sentent. */
  scent: (dx: number, dz: number) => number = () => 1;
  /** Banc qui attire les mouettes, s'il y en a un. */
  lure: { x: number; z: number } | null = null;

  update(dt: number, now: number, eye: THREE.Vector3, running: boolean, gullsOut: boolean, days: number): void {
    // Après un somme ou une traversée, chacune est déjà à sa place.
    this.leapt = Math.abs(days - this.days) > 0.03;
    this.days = days;
    this.night = sunAt(days)[1] < -0.02;
    this.cruise(dt, now, eye, gullsOut);
    this.breach(dt, now, eye, gullsOut);
    this.about.length = 0;
    this.muster(dt);
    this.turn = (this.turn + 1) % UNSEEN;
    this.list.forEach((a, i) => {
      // Hors de vue, elle vit au même train, mais par plus grands pas, chacune à son tour : son chemin coûte cher à chercher.
      a.owed += dt;
      if (!a.object.visible && !a.pen && !a.tame && !a.falling && !this.leapt && i % UNSEEN !== this.turn) return;
      this.live(a, Math.min(a.owed, 0.2), now, eye, running);
      a.owed = 0;
      if (a.object.visible && !a.kind.tiny) this.about.push(a.object.position);
    });
    this.bed(dt, eye);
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

  /** Les trois bêtes les plus proches couchent l'herbe où elles sont ; à l'affût, on les voit mieux encore. */
  private readonly beds: (Animal | null)[] = dens.map(() => null);
  private bed(dt: number, eye: THREE.Vector3): void {
    const far = (a: Animal) => Math.hypot(a.object.position.x - eye.x, a.object.position.z - eye.z), near: Animal[] = [];
    for (const a of this.list) {
      if (!a.object.visible || a.fly || a.kind.tiny || a.kind.radius > 0.45 || far(a) > 24) continue;
      near.push(a);
    }
    near.sort((a, b) => far(a) - far(b)).length = Math.min(near.length, dens.length);
    dens.forEach((den, i) => {
      const v = den.value as THREE.Vector4, held = this.beds[i], stay = held && near.includes(held);
      // Une place se libère en douceur : l'herbe se relève avant de se coucher ailleurs.
      v.w += ((stay ? 1 : 0) - v.w) * (1 - Math.exp(-dt * (stay ? 5 : 9)));
      if (stay) {
        v.set(held.object.position.x, held.object.position.z, 0.9 + 1.5 * Math.min(1, sense.value * 3), v.w);
      } else if (v.w < 0.04) {
        v.w = 0;
        this.beds[i] = near.find((a) => !this.beds.includes(a)) ?? null;
      }
    });
  }

  /** La bête que l'on peut chasser la plus proche, dans tout le tour ou dans l'axe du regard (`aim`). */
  quarry(eye: THREE.Vector3, reach: number, aim?: THREE.Vector3): Animal | null {
    let best: Animal | null = null, near = reach;
    for (const a of this.list) {
      if (a.kind.spared || a.kind.tiny || a.pen || a.tame || a.gone > 0 || a.falling > 0 || !a.object.visible) continue;
      const to = LOOK.copy(a.object.position).sub(eye), d = to.length();
      if (d < near && (!aim || to.dot(aim) / d > 0.985)) [near, best] = [d, a];
    }
    return best;
  }

  private night = false;
  private turn = 0;
  /** Part de chaque espèce que l'on voit vraiment, selon la chasse et les jours. */
  plenty: (s: Species) => number = () => 1;
  private asleep(a: Animal): boolean {
    if (a.kind.hours && (a.kind.hours === 'nuit') !== this.night) return true;
    return a.rank > ASTIR[a.species](this.days) * this.plenty(a.species);
  }

  /** En l'air : une montée brusque, un long glissé, les pattes devant pour finir. */
  private soar(a: Animal, dt: number, now: number): void {
    const f = a.fly!, p = a.object.position, big = a.species === 'heron';
    f.t += dt / f.long;
    const t = Math.max(0, Math.min(1, f.t)), away = Math.min(1, t * 1.15), high = (big ? 7 : 5.5) * Math.min(1, f.long / 5), arc = Math.sin(Math.min(1, t * 2.6) * Math.PI / 2) * Math.cos(Math.max(0, (t - 0.45) / 0.55) * Math.PI / 2);
    p.lerpVectors(f.from, f.to, away * away * (3 - 2 * away));
    p.y = Math.max(p.y + arc * high, heightAt(p.x, p.z) + (t > 0.05 && t < 0.95 ? 0.6 : 0));
    a.heading += turnTo(a.heading, a.yaw) * (1 - Math.exp(-dt * 5));
    const up = t > 0 && t < 1 ? 1 : 0, rate = big ? 8.5 : 24, beat = Math.sin(now * rate + a.rank * 9), glide = big && t > 0.6 ? 0.35 : 1;
    a.object.rotation.set(-0.35 * Math.cos(t * Math.PI) * up, a.heading, 0, 'YXZ');
    a.object.userData.pose.set(up * (beat * 0.62 * glide + 0.12), up * Math.sin(now * rate + a.rank * 9 - 1) * 0.55 * glide, 1 - up * Math.min(1, t * 9, (1 - t) * 9), big ? up * -0.25 : 0);
    if (f.t >= 1) a.fly = null;
  }

  /** Le renard piste, se tapit, bondit, manque, et se couche. Rend son allure, ou rien s'il n'a pas de proie. */
  private prowl(a: Animal, dt: number): number | null {
    if ((a.tired = (a.tired ?? 5) - dt) > 0) return null;
    const p = a.object.position;
    let prey: Animal | null = null, near = 22;
    for (const q of this.list) {
      const g = HARES.includes(q.species) && q.gone <= 0 && !q.pen && !q.fly ? q.object.position.distanceTo(p) : 99;
      if (g < near) [near, prey] = [g, q];
    }
    if (!prey) {
      a.tired = 5;
      return null;
    }
    a.yaw = Math.atan2(prey.object.position.x - p.x, prey.object.position.z - p.z);
    a.state = 'marche';
    a.mood = 1;
    if (near > 5.2 && !a.chase) return near > 9 ? 1.5 : 0.5;
    if ((a.chase = (a.chase ?? 0) + dt) < 2.4) return 4.6;
    a.chase = 0;
    a.tired = 25 + this.whim() * 40;
    a.state = 'repos';
    a.mood = 6;
    return 0;
  }

  private live(a: Animal, dt: number, now: number, eye: THREE.Vector3, running: boolean): void {
    const p = a.object.position, k = a.kind;
    if (a.falling > 0) {
      a.falling -= dt;
      const t = 1 - Math.max(0, a.falling) / FALL, over = Math.min(1, t * 1.9);
      p.y = Math.max(this.level(a, p.x, p.z) - (LEGS[a.species] ?? 0) + Math.sin(over * Math.PI) * 0.1 + 0.03 * over, a.fly ? p.y - dt * 7 : -9);
      a.object.rotation.set(0, a.heading + (a.species === 'crabe' ? Math.PI / 2 : 0), over * over * (a.species === 'crabe' || a.species === 'sarcelle' ? 2.9 : 1.45), 'YXZ');
      a.object.userData.pose.multiplyScalar(Math.exp(-dt * 6));
      a.object.visible = a.falling > 0;
      if (a.falling <= 0) a.fly = null;
      return;
    }
    if (a.gone > 0) {
      a.gone -= dt;
      if (a.gone > 0) return;
      if (this.asleep(a)) { a.gone = 8; return; }
      if (Math.hypot(a.home.x - eye.x, a.home.y - eye.z) < (k.large ? 38 : 14)) { a.gone = 10; return; }
      p.set(a.home.x, this.level(a, a.home.x, a.home.y), a.home.y);
      a.hp = k.hp;
      a.gone = 0;
      a.object.visible = true;
    }
    const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz);
    a.object.visible = d < this.range * lean.life * (k.tiny ? 0.4 : k.large ? 1.7 : 1);
    // Elle s'en va hors de vue, et revient avec la belle saison.
    if ((d > 60 || this.leapt) && !a.pen && !a.tame && this.asleep(a)) {
      a.gone = 8;
      a.object.visible = false;
      return;
    }
    if (a.fly) return this.soar(a, dt, now);
    if (a.leap) {
      const l = a.leap, t = (l.t = Math.min(1, l.t + dt * 1.3));
      p.lerpVectors(l.from, l.to, t).y += Math.sin(t * Math.PI) * 1.25;
      a.heading = a.yaw = Math.atan2(l.to.x - l.from.x, l.to.z - l.from.z);
      a.object.rotation.set(-0.5 * Math.cos(t * Math.PI), a.heading, 0, 'YXZ');
      if (t >= 1) delete a.leap;
      return;
    }
    if (d > 110) return;
    a.mood -= dt;
    // De qui se garder : toi d'abord ; un habitant qui passe, un peu moins.
    let [tx, tz, gap] = [dx, dz, d], ease = 1;
    if (!k.tiny) for (const q of this.folk()) {
      const g = Math.hypot(p.x - q.x, p.z - q.z) * 1.8;
      if (g < gap) [tx, tz, gap, ease] = [p.x - q.x, p.z - q.z, g, 0.6];
    }
    // Le renard aussi : on le laisse venir, mais pas trop.
    if (HARES.includes(a.species) && !a.pen) for (const q of this.list) {
      if (q.species !== 'renard' || q.gone > 0) continue;
      const g = Math.hypot(p.x - q.object.position.x, p.z - q.object.position.z) * 1.35;
      if (g < gap) [tx, tz, gap, ease] = [p.x - q.object.position.x, p.z - q.object.position.z, g, 0.6];
    }
    // Une plante tendue par qui marche doucement : la faim l'emporte sur la peur.
    const lured = this.bait && ease === 1 && isStock(a.species), own = !!a.pen || !!a.tame;
    const wary = own ? 0 : k.wary * a.nerve * (ease === 1 ? this.hush * this.scent(dx, dz) : 1) * (running && ease === 1 ? 2 : 1) * (lured ? 0.22 : 1) * (a.bites ? 0.6 : 1), hunted = ease === 1 && charges(k, a.hp, d / wary, a.nerve) && eye.y - p.y < 3.4;
    // Il a entendu quelque chose : il se fige avant de détaler.
    const busy = a.state === 'fuite' || a.state === 'charge', wake = !busy && gap < wary * 1.7;
    if (wake && a.alert < 0.05 && k.fierce && a.object.visible) this.onCall(a, 'grogne');
    a.alert += ((wake || (k.placid && gap < wary) ? 1 : 0) - a.alert) * (1 - Math.exp(-dt * 7));
    if (a.state === 'charge') {
      // Il fonce presque droit : un pas de côté, et il passe.
      a.yaw += Math.max(-dt * 0.9, Math.min(dt * 0.9, turnTo(a.yaw, Math.atan2(-dx, -dz))));
      if (d < 1.15 && eye.y - p.y < 3) {
        this.onCall(a, 'bouscule');
        a.mood = 0;
      }
      if (a.mood <= 0) {
        a.state = 'fuite';
        a.mood = 4;
        a.tired = 14;
      }
    } else if (hunted && (a.tired = (a.tired ?? 0) - dt) <= 0) {
      a.state = 'charge';
      a.yaw = Math.atan2(-dx, -dz);
      a.mood = 2.6;
      this.onCall(a, 'grogne');
    } else if (gap < wary && !k.placid && !own) {
      if (k.wings) return this.takeOff(a, eye);
      const first = a.state !== 'fuite';
      if (first) a.yaw = Math.atan2(tx, tz) + (this.whim() - 0.5) * 1.7;
      a.state = 'fuite';
      a.mood = Math.max(a.mood, 1.2);
      if (first && k.herd) {
        this.alarm(a);
        if (a.object.visible) this.onCall(a, 'bele');
      }
    } else if (a.mood <= 0) {
      // Un oiseau d'eau change parfois de rive, sans raison.
      if (k.wings && this.whim() < 0.012) return this.takeOff(a, eye);
      a.state = a.state === 'repos' ? 'marche' : 'repos';
      a.mood = a.state === 'repos' ? 1.2 + this.whim() ** 2 * 11 / a.nerve : 0.6 + this.whim() * 3.4;
      // Une envolée sans raison, de temps en temps.
      a.dash = this.whim() < 0.18 * a.nerve ? 2.2 : 0.7 + this.whim() * 0.6;
      const back = Math.atan2(a.home.x - p.x, a.home.y - p.z);
      a.yaw = Math.hypot(a.home.x - p.x, a.home.y - p.z) > 9 ? back + (this.whim() - 0.5) : this.whim() * 6.28;
      if (a.species === 'tortue') {
        // Elle monte vers le sable sec tant que la nuit s'avance, et redescend avant l'aube.
        const e = 1.5, way = sunAt(this.days)[1] < sunAt(this.days - 0.01)[1] ? 1 : -1;
        a.yaw = Math.atan2(way * (heightAt(p.x + e, p.z) - heightAt(p.x - e, p.z)), way * (heightAt(p.x, p.z + e) - heightAt(p.x, p.z - e))) + (this.whim() - 0.5) * 0.7;
        a.mood = a.state === 'repos' ? 2 + this.whim() * 5 : 12 + this.whim() * 20;
      }
    }
    // Le phoque ne connaît qu'un refuge : il descend la pente, et la mer le prend.
    if (a.species === 'phoque' && a.state === 'fuite') {
      let low = Infinity;
      for (let k = 0; k < 10; k++) {
        const way = k * 0.628, h = heightAt(p.x + Math.sin(way) * 4, p.z + Math.cos(way) * 4);
        if (h < low) [low, a.yaw] = [h, way];
      }
      a.mood = 1;
      if (heightAt(p.x, p.z) < seaAt(p.x, p.z) - 0.6) {
        if (a.object.visible) this.onCall(a, 'plonge');
        a.gone = 45 + this.whim() * 60;
        a.object.visible = false;
        a.state = 'repos';
        return;
      }
    }
    const led = a.tame ? this.follow(a, dx, dz, d) : a.pen && (a.pen.loose || Math.hypot(p.x - a.pen.x, p.z - a.pen.z) > PEN.r - 0.4) ? this.join(a, a.pen) : a.species === 'renard' && !wake && !busy ? this.prowl(a, dt) : null;
    if (a.gone > 0) return;
    const wanted = led !== null ? led : a.state === 'repos' || (wake && a.state === 'marche') ? 0 : a.state === 'marche' ? k.walk * a.dash : k.flee * (0.85 + a.nerve * 0.2) * (a.state === 'charge' ? 1.05 : 1);
    a.pace += (wanted - a.pace) * (1 - Math.exp(-dt * (busy ? 9 : 5)));
    const speed = a.pace < 0.04 ? 0 : a.pace;
    if (speed) {
      const step = speed * dt, look = (k.large ? 0.6 : 0.35) + step;
      let clear = false;
      // Contourne : le premier cap libre, du plus droit au plus détourné.
      for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8, 2.6]) {
        const yaw = a.yaw + turn, x = p.x + Math.sin(yaw) * look, z = p.z + Math.cos(yaw) * look;
        // Dans l'enclos, on n'en sort pas ; d'où que l'on vienne, on y rentre.
        const patch = Math.round(x * 2) * 4096 + Math.round(z * 2), out = a.pen && !a.pen.loose ? Math.hypot(x - a.pen.x, z - a.pen.z) : 0;
        if (out > PEN.r - 0.5 ? out > Math.hypot(p.x - a.pen!.x, p.z - a.pen!.z) : a.pen ? a.pen.loose && (heightAt(x, z) < seaAt(x, z) - 0.3 || this.rock(x, z)) : patch !== a.trod && ((!a.tame && !k.lives(x, z)) || (a.tame && heightAt(x, z) < seaAt(x, z) - 0.3) || this.rock(x, z))) continue;
        // Un demi-mètre de sol déjà jugé bon n'a pas à l'être à chaque pas : lire le relief coûte.
        a.trod = patch;
        a.yaw = yaw;
        clear = true;
        break;
      }
      if (clear) {
        p.x += Math.sin(a.yaw) * step;
        p.z += Math.cos(a.yaw) * step;
      } else if (a.state === 'marche' && led === null) {
        // Rien d'ouvert devant : elle souffle un peu, puis repart d'un autre côté.
        a.state = 'repos';
        a.mood = 0.4 + this.whim();
      }
    }
    a.stride += speed * dt;
    a.heading += turnTo(a.heading, a.yaw) * (1 - Math.exp(-dt * (busy ? 12 : k.placid ? 0.8 : 4)));
    const ground = this.level(a, p.x, p.z), limbs: THREE.Vector4 = a.object.userData.pose;
    // Chaque bête à son rythme.
    const beat = now + a.home.x * 3.7;
    if (a.species === 'sanglier' || a.species === 'chevre' || a.species === 'cerf' || a.species === 'renard') {
      const deer = a.species === 'cerf', sly = a.species === 'renard', goat = a.species === 'chevre' || deer, run = Math.min(1, Math.max(0, speed - 1.4) / 2), going = Math.min(1, speed * 2.4), phase = a.stride * (deer ? 3.9 : sly ? 8.6 : goat ? 5.6 : 6.4) * (1 - run * (sly ? 0.42 : 0.52));
      // Au repos, l'une broute et relève la tête, l'autre laboure du groin ; aux aguets, tête haute, ou basse s'il menace.
      const calm = (1 - going) * (1 - a.alert), feed = Math.max(0, Math.min(1, Math.sin(beat * 0.37) * 3 + 1)) * calm, chew = Math.sin(beat * (goat ? 7 : 4.6)) * 0.05 * feed;
      p.y = ground + Math.abs(Math.sin(phase)) * going * (0.012 + (deer ? 0.15 : 0.075) * run);
      const e = deer ? 0.5 : 0.32, sx = Math.sin(a.heading) * e, sz = Math.cos(a.heading) * e, tilt = Math.atan2(heightAt(p.x + sx, p.z + sz) - heightAt(p.x - sx, p.z - sz), e * 2);
      a.object.rotation.set(-tilt * 0.8 - Math.sin(phase + 0.6) * 0.11 * run, a.heading, Math.sin(phase) * 0.025 * going * (1 - run), 'YXZ');
      limbs.set((deer ? 1.62 : goat ? 1.25 : sly ? 0.7 : 0.42) * feed + chew + (goat || sly ? -0.12 : 0.28) * a.alert + (sly && speed > 0.3 && speed < 0.9 ? 0.3 : 0) + (goat ? 0.25 : a.state === 'charge' ? 0.36 : 0.08) * run + Math.sin(phase * 2) * 0.05 * going, phase, going * (0.34 + 0.4 * run), run);
      if (a.alert > 0.6 && k.fierce) limbs.z = 0.22 * Math.max(0, Math.sin(beat * 6)); // Il gratte le sol.
    } else if (a.species === 'sarcelle') {
      const bob = Math.sin(beat * 1.5) * 0.012, dip = Math.max(0, Math.sin(beat * 0.31) - 0.82) * 5.5 * (1 - a.alert);
      p.y = ground + bob;
      a.object.rotation.set(Math.sin(beat * 1.2) * 0.03 + Math.min(1, dip) * 0.95, a.heading, Math.sin(beat * 1.7) * 0.03, 'YXZ');
      limbs.set(0, 0, 1, Math.min(1, dip) * 0.6 + Math.sin(a.stride * 14) * 0.07 * Math.min(1, speed * 4) - a.alert * 0.12);
    } else if (a.species === 'heron') {
      // Immobile, puis un coup de bec, vif, dans l'eau.
      const hunt = Math.max(0, Math.sin(beat * 0.23)) ** 6 * (1 - a.alert), stab = hunt > 0.86 ? Math.sin(((hunt - 0.86) / 0.14) * Math.PI) : 0;
      p.y = ground;
      a.object.rotation.set(0.1 * hunt, a.heading, Math.sin(a.stride * 9) * 0.03, 'YXZ');
      limbs.set(0, 0, 1, hunt * 0.55 + stab * 1.05 + Math.sin(a.stride * 9) * 0.09 - a.alert * 0.1);
    } else if (a.species === 'faisan') {
      // Il picore, trois coups et l'on regarde ; le cou suit chaque pas.
      const going = Math.min(1, speed * 4), peck = Math.max(0, Math.sin(beat * 0.7)) * (0.55 + 0.45 * Math.sin(beat * 8)) * (1 - going) * (1 - a.alert);
      p.y = ground + Math.abs(Math.sin(a.stride * 16)) * 0.012 * going;
      a.object.rotation.set(peck * 0.42 - a.alert * 0.12, a.heading, Math.sin(a.stride * 16) * 0.05 * going, 'YXZ');
      limbs.set(0, 0, 1, peck * 1.25 + Math.sin(a.stride * 32) * 0.12 * going - a.alert * 0.1);
    } else if (a.species === 'phoque') {
      // Il se hisse par à-coups ; couché, il souffle, se tourne à demi, lève la tête.
      const going = Math.min(1, speed * 6), phase = a.stride * (speed > 0.6 ? 6 : 11), e = 0.6, sx = Math.sin(a.heading) * e, sz = Math.cos(a.heading) * e, lazy = Math.max(0, Math.sin(beat * 0.17)) ** 2 * (1 - a.alert) * (1 - going);
      p.y = ground - 0.03 + Math.max(0, Math.sin(phase)) * 0.07 * going;
      a.object.rotation.set(-Math.atan2(this.level(a, p.x + sx, p.z + sz) - this.level(a, p.x - sx, p.z - sz), e * 2) + Math.sin(phase + 0.8) * 0.09 * going, a.heading, lazy * 0.55 + Math.sin(beat * 1.1) * 0.01, 'YXZ');
      limbs.set(phase, going * 0.7 + 0.12 * Math.sin(beat * 1.1), -0.5 * a.alert - going * 0.25 + lazy * 0.12, 0);
    } else if (a.species === 'bernard') {
      // Une ombre, et tout rentre dans la coquille.
      const going = Math.min(1, speed * 9) * (1 - a.alert);
      p.y = ground - a.alert * 0.022 + going * Math.abs(Math.sin(a.stride * 60)) * 0.004;
      a.object.rotation.set(a.alert * 0.25, a.heading, going * Math.sin(a.stride * 60) * 0.07, 'YXZ');
      limbs.set(a.stride * 75, going, 0, 0);
    } else if (a.species === 'tortue') {
      const going = Math.min(1, speed * 14), phase = a.stride * 17, e = 0.4, sx = Math.sin(a.heading) * e, sz = Math.cos(a.heading) * e;
      p.y = ground - 0.03 + Math.max(0, Math.sin(phase)) * 0.018 * going;
      a.object.rotation.set(-Math.atan2(heightAt(p.x + sx, p.z + sz) - heightAt(p.x - sx, p.z - sz), e * 2) + Math.sin(phase) * 0.03 * going, a.heading, 0, 'YXZ');
      limbs.set(phase, going, a.alert, 0);
    } else if (a.species === 'grenouille') {
      const hop = Math.abs(Math.sin(a.stride * 5.5)) * Math.min(1, speed * 4);
      p.y = ground + hop * 0.11;
      a.object.rotation.set(-0.3 * Math.cos(a.stride * 5.5) * Math.sign(Math.sin(a.stride * 5.5)) * Math.min(1, hop * 3), a.heading, 0, 'YXZ');
      limbs.set(0, 0, hop * 0.7, hop * 1.7);
    } else if (a.species === 'lapin') {
      const run = a.state === 'fuite' ? 1 : 0.45, phase = a.stride * (a.state === 'fuite' ? 3.2 : 5), going = Math.min(1, speed * 3);
      const lift = Math.abs(Math.sin(phase)) * going, push = Math.cos(phase) * Math.sign(Math.sin(phase)) * going;
      p.y = ground + lift * 0.16 * run;
      // Au repos : il broute par à-coups, une oreille tourne. Aux aguets : il se dresse.
      const calm = (1 - going) * (1 - a.alert), graze = Math.max(0, Math.sin(beat * 0.6)) ** 0.5 * calm;
      a.object.rotation.set(-push * 0.55 * run - a.alert * 0.42, a.heading, 0, 'YXZ');
      const twitch = Math.max(0, Math.sin(beat * 1.7) - 0.93) * 6 * Math.sin(beat * 40);
      limbs.set(
        graze * (0.75 + 0.07 * Math.sin(beat * 13)) + push * 0.3 + a.alert * 0.3,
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
      const calm = (1 - going) * (1 - a.alert), peck = Math.max(0, Math.sin(beat * 0.9)) * Math.max(0, Math.sin(beat * 6.5)) ** 2 * calm;
      a.object.rotation.set((a.state === 'fuite' ? 0.3 : 0) * going + peck * 0.55 - a.alert * (1 - going) * 0.2, a.heading, swing * 0.05, 'YXZ');
      limbs.set(peck * 1.1 + (a.state === 'fuite' ? -0.15 : Math.sin(phase * 2) * 0.16) * going, 0, swing * 0.85 - peck * 0.55, -swing * 0.85 - peck * 0.55);
    } else if (a.species === 'lezard' || a.species === 'iguane') {
      const rate = a.species === 'iguane' ? 9 : 34;
      p.y = ground;
      a.object.rotation.set(-Math.max(0, Math.sin(beat * 1.1) - 0.7) * 0.5 * (1 - Math.min(1, speed * 5)), a.heading, 0, 'YXZ');
      limbs.set(a.stride * rate, Math.min(1, speed * 5), 0, 0);
    } else {
      // Le crabe file de côté, les pinces hautes s'il se sent menacé.
      const going = Math.min(1, speed * 4);
      p.y = ground + going * Math.abs(Math.sin(a.stride * 40)) * 0.006;
      a.object.rotation.set(0, a.heading + Math.PI / 2, going * Math.sin(a.stride * 40) * 0.04, 'YXZ');
      const feed = Math.max(0, Math.sin(beat * 0.8)) * (0.5 + 0.5 * Math.sin(beat * 5));
      limbs.set(a.stride * 46, going, a.state === 'fuite' ? 1.1 : Math.max(a.alert * 1.3, feed * 0.5), 0);
    }
    if (a.size && a.size !== 1) a.species === 'lapin' ? a.object.scale.multiplyScalar(a.size) : a.object.scale.setScalar(a.size);
    else if (a.pen && a.species !== 'lapin') a.object.scale.setScalar(1);
  }
}
