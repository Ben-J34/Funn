import * as THREE from 'three/webgpu';
import type { Foot } from './contact';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import { Bag, type Stack } from '../craft/bag';
import type { BaseId, Matter } from '../craft/matter';
import { CELL, DIRS, Frame, LAYER, type Piece } from '../craft/frame';
import { kindOf, placeFor, shelterState, slotOf, type Part, type ShelterKind, type ShelterState, type Slot } from '../craft/shelter';
import { OVENS } from '../craft/kiln';
import { PLOT, damp, growth, irrigate, readCrop, type Crop } from '../survival/garden';
import { breedOn, hungry, readHerd, type Herd } from '../survival/herd';
import { holds, running, watered, type Duct } from '../survival/water';
import { HOMES, PEN, homestead, homesteadSolids } from './homestead';
import { float, mix, normalView, uniform, vec3 } from 'three/tsl';
import { Building, fill, looksOf, shapeOf, stance } from './building';
import { daub, lattice, type Items } from './items';
import { Packs } from './pack';
import { plotGroup } from './plot';
import { kilnGeometry } from './pottery';
import { quayAt, quayFoot, quaySide, quayTaken, type Quay } from './quay';
import { JETTY, SHOWN, STEADS, plankAt, pole as perch, steading, steadingSolids } from './steading';
import { finery, type Livery } from './livery';
import { board, moved, rod, shove, type Solid } from './solids';
import { heightAt } from './terrain';
import { seaAt } from './tide';
import type { Bare } from './zones';

export interface Structure {
  matter: Matter;
  x: number;
  z: number;
  yaw: number;
  /** Pièces ajoutées sur place, dans l'ordre. */
  parts?: Part[];
  /** Porte ouverte. */
  ajar?: boolean;
  /** Contenu d'un coffre, d'un grenier ou d'un établi. */
  stash?: Bag;
  /** Jour où une nasse a été mise à l'eau ou relevée, où l'on a versé un pot dans une citerne. */
  since?: number;
  /** Fournée en cours : chaque pièce, et le jour où elle a été enfournée. */
  batch?: { matter: Matter; since: number }[];
  /** Soufflet fixé à un four : sa chaleur monte. */
  blown?: Matter;
  /** Ce qui pousse sur une parcelle. */
  crop?: Crop;
  /** Hauteur de l'eau aux deux bouts d'une conduite. */
  flow?: [number, number];
  /** Bêtes d'un enclos. */
  herd?: Herd;
  /** Hauteur où un toit s'appuie au rocher. */
  high?: number;
  /** Pièces d'une construction libre. */
  frame?: Frame;
  /** Hauteur du plancher où il est posé ; absent : sur la terre. */
  y?: number;
  /** Bâti par d'autres, sur une île où ils vivent : on n'y prend rien, on ne le démonte pas. */
  theirs?: true;
  /** Couleurs que le village y a accrochées : celles d'une époque. */
  livery?: Livery;
}

/** Une construction libre n'est faite que de ses pièces : elle n'a pas de matière à elle. */
export const WORKS: Matter = { key: 'construction', name: 'Construction', mass: 0, content: {}, props: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 } };

/** Chez les autres, on boit ; le reste est à eux. */
const SHARED = new Set<Matter['plan']>(['puits', 'citerne']);
/** Ouvrages où l'on range. */
const STASHES: Matter['plan'][] = ['coffre', 'grenier', 'atelier'];

/** Demi-largeur et demi-profondeur au sol, et hauteur des murs. */
const SIZE: Record<ShelterKind, [number, number, number]> = { roche: [1.35, 1, 1.75], tente: [1.35, 0.9, 1.55], cabane: [1.45, 1.35, 2.05] };
const RIDGE = 2.75;
/** Épaisseur d'épaule : on ne traverse pas un mur, on ne s'y colle pas non plus. */
const SHOULDER = 0.34;

type N = any;
/** Pièces que l'on foule. */
const WALKED: Piece['form'][] = ['sol', 'escalier', 'pan', 'faite'];
/** 1 quand la pièce montrée ira là, 0 sinon. */
const welcome = uniform(1);
/** Matière de l'aperçu : claire et translucide, ou rousse quand rien ne tiendrait. */
function ghostly(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const rim: N = float(1).sub((normalView as N).z.abs());
  m.colorNode = mix(vec3(0.85, 0.24, 0.08), vec3(0.72, 0.86, 0.8), welcome);
  m.opacityNode = rim.mul(0.35).add(0.24);
  return m;
}
/** Jusqu'où s'étend une construction, de part et d'autre de sa première pièce, en mètres. */
const SPREAD = 48;
const FOOT = 0.55;

/** Demi-largeur du passage, dans la façade d'une cabane. */
const GAP = 0.52;
/** Four : son encombrement, et le fond de sa gueule, où l'on pose les pièces. */
const KILN = 0.62, HOB = 0.3;
const KILN_SHAPE = kilnGeometry();
/** Fumoir : demi-largeur et demi-profondeur entre ses perches, hauteur de sa claie. */
const SMOKER = { w: 0.52, d: 0.42, rack: 1.02 };
/** Paliers de croissance : une plante est redessinée quand elle en passe un. */
const STAGES = 14;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Murs dans l'ordre de pose, en (x, z) locaux ; l'entrée (+z) reste ouverte. */
function sides(kind: ShelterKind): [THREE.Vector2, THREE.Vector2][] {
  const [w, d] = SIZE[kind], p = (x: number, z: number) => new THREE.Vector2(x, z);
  const left: [THREE.Vector2, THREE.Vector2] = [p(-w, -d), p(-w, d)], right: [THREE.Vector2, THREE.Vector2] = [p(w, d), p(w, -d)];
  return kind === 'cabane' ? [[p(w, -d), p(-w, -d)], left, right] : [left, right];
}

/** Ce que le naufragé a bâti : foyers et abris, conservés d'une partie à l'autre. */
export class Camp {
  readonly group = new THREE.Group();
  readonly built: Structure[] = [];
  private readonly bodies = new Map<Structure, THREE.Group>();
  private readonly fixtures: Structure[] = [];
  private days = 0;
  /** Battants et couvercles : ce qui pivote, son angle ouvert, et sur quel axe. */
  /** Ce que montre chaque parcelle : palier de croissance, terre humide. */
  private readonly shown = new Map<Structure, string>();
  private glance = 0;
  private readonly hinges = new Map<Structure, { leaf: THREE.Object3D; wide: number; axis: 'x' | 'y' }>();

  /** `clear` reçoit le sol occupé, à chaque changement. */
  constructor(private readonly items: Items, private readonly clear: (ground: Bare[]) => void) {
    this.ghost.visible = false;
    this.ghost.renderOrder = 6;
    this.ghost.frustumCulled = false;
    this.group.add(this.ghost);
  }

  place(s: Structure): void {
    // Anciennes sauvegardes : les pièces étaient des matières nues, les murs dans l'ordre des côtés.
    let wall = 0;
    if (s.frame) {
      const frame = Frame.read(s.x, s.z, s.yaw, s.frame, heightAt);
      if (!frame) return;
      s = { ...s, matter: WORKS, frame };
    }
    if (!Number.isFinite(s.y)) delete s.y;
    s.parts = (s.parts as (Part | Matter)[] | undefined)?.map((p) => ('matter' in p ? p : { matter: p, ...(slotOf(p) === 'mur' && { side: wall++ }) }));
    if (STASHES.includes(s.matter.plan)) s.stash = Bag.of((s.stash as unknown as Stack[] | undefined) ?? []);
    if (s.matter.plan === 'parcelle') {
      s.matter = PLOT;
      s.crop = readCrop(s.crop);
    }
    if (s.herd) s.herd = readHerd(s.herd);
    if (s.livery && !Number.isFinite(s.livery.era)) delete s.livery;
    if (s.flow && !(Array.isArray(s.flow) && s.flow.length === 2 && s.flow.every((h) => Number.isFinite(h)))) delete s.flow;
    if (s.batch) s.batch = Array.isArray(s.batch) ? s.batch.filter((b) => b?.matter?.content && Number.isFinite(b.since)) : [];
    this.built.push(s);
    this.raise(s);
    this.settle();
  }

  /** Ouvrage du décor, que d'autres ont bâti : on s'y cogne, on n'y touche pas. */
  scenery(s: Structure): void {
    this.fixtures.push(s);
    this.raise(s);
  }

  private jetties: Structure[] = [];
  /** Prévenu quand un ponton naît ou disparaît : le contrôleur du joueur a ses propres maillages. */
  onJetty: (all: readonly Structure[]) => void = () => {};

  /** Hauteur du tablier d'un ponton, ou null à côté. */
  deckAt(x: number, z: number, margin = 0): number | null {
    for (const q of this.quays) {
      const y = quayAt(q, x, z, margin);
      if (y !== null) return y;
    }
    for (const s of this.jetties) {
      const dx = x - s.x, dz = z - s.z;
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const [a, b] = this.local(s, dx, dz);
      if (Math.abs(a) < JETTY.half - margin && b > -JETTY.ramp && b < JETTY.long - margin) return plankAt(s, b);
    }
    return null;
  }

  /** Le port du village, quand ses planches sont posées. `boat` : le passeur y a sa coque. */
  readonly quays: (Quay & { boat: boolean })[] = [];
  /** Le port vient de changer. */
  moor(all: (Quay & { boat: boolean })[]): void {
    const same = all.length === this.quays.length && all.every((q, i) => q.x === this.quays[i].x && q.z === this.quays[i].z && q.yaw === this.quays[i].yaw);
    this.quays.splice(0, Infinity, ...all);
    if (!same) this.onJetty(this.jetties);
  }
  /** Où débarquer depuis une coque à couple d'un quai ou d'un ponton ; null si rien n'est à portée de pas. */
  alongside(x: number, z: number, reach: number): [number, number] | null {
    for (const q of this.quays) {
      const at = quaySide(q, x, z, reach);
      if (at) return at;
    }
    for (const s of this.jetties) {
      const [a, b] = this.local(s, x - s.x, z - s.z), pa = Math.max(0.3 - JETTY.half, Math.min(JETTY.half - 0.3, a)), pb = Math.max(1, Math.min(JETTY.long - 0.35, b));
      if (Math.hypot(a - pa, b - pb) < reach) return this.from(s, pa, pb);
    }
    return null;
  }
  /** Une coque de demi-largeur `half` toucherait-elle des planches, ou celle du passeur ? */
  scrapes(x: number, z: number, half: number): boolean {
    return this.deckAt(x, z, -half) !== null || this.quays.some((q) => q.boat && quayTaken(q, x, z, half));
  }

  /** Juste devant la rampe d'un ponton. */
  landing(x: number, z: number): boolean {
    return this.quays.some((q) => quayFoot(q, x, z)) || this.jetties.some((s) => {
      const [a, b] = this.local(s, x - s.x, z - s.z);
      return Math.abs(a) < 0.6 && b <= -JETTY.ramp && b > -JETTY.ramp - 1.4;
    });
  }

  /** Point du monde, d'après sa place dans le repère d'un ouvrage. */
  from(s: Structure, x: number, z: number): [number, number] {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    return [s.x + x * c + z * n, s.z - x * n + z * c];
  }

  private readonly bared = new Map<string, Bare[]>();
  /** Sol à dégager pour autre chose qu'un ouvrage : filons, natte. */
  bare(what: string, ground: Bare[]): void {
    this.bared.set(what, ground);
    this.settle();
  }

  /** `soil` : l'emprise au sol a changé ; `boards` : ce que l'on foule aussi. Refaire l'un ou l'autre pour rien se sentirait. */
  private settle(soil = true, boards = true): void {
    if (soil) this.clear([...this.bared.values()].flat().concat(this.trodden()).concat(this.built.filter((s) => !s.frame && s.y === undefined && HOMES[s.matter.plan!]?.bare !== 0).map((s) => ({ x: s.x, z: s.z, radius: kindOf(s.matter) ? 1.75 : s.matter.plan === 'parcelle' ? 1.15 : s.matter.plan === 'four' || s.matter.plan === 'fumoir' ? 0.95 : (s.matter.plan && (STEADS[s.matter.plan] ?? HOMES[s.matter.plan]?.bare)) ?? 0.7 }))));
    this.pens = this.built.filter((s) => s.matter.plan === 'enclos');
    this.jetties = this.built.filter((s) => s.matter.plan === 'ponton');
    if (boards) this.onJetty(this.jetties);
  }

  private readonly raised = new Map<Structure, Building>();
  /** Aperçu de la pièce qu'on s'apprête à poser. */
  readonly ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostly());
  private shape = '';

  /** (Re)bâtit une construction libre : seuls les quartiers touchés sont refaits. */
  private erect(s: Structure): void {
    const had = this.raised.get(s);
    if (had) return had.refresh();
    const b = new Building(s.frame!, this.items);
    this.raised.set(s, b);
    this.group.add(b.group);
  }
  /** Ce que foule le joueur dans les constructions. */
  get decks(): THREE.Object3D[] {
    return [...this.raised.values()].filter((b) => b.walkable).map((b) => b.deck);
  }
  get frames(): IterableIterator<[Structure, Building]> {
    return this.raised.entries();
  }
  /** Sol foulé sous les constructions : au ras de la terre seulement, l'herbe pousse sous les pilotis. */
  private trodden(): Bare[] {
    const out = new Map<string, Bare>();
    for (const [s] of this.raised) for (const p of s.frame!.all) {
      if (p.k > 0 || s.frame!.y - s.frame!.lay(p)[0] > 1.4) continue;
      const bord = LAYER[p.form] === 'bord', [x, z] = s.frame!.out(p.i * CELL + (bord ? DIRS[p.d][0] : 0), p.j * CELL + (bord ? DIRS[p.d][1] : 0)), key = `${x.toFixed(1)},${z.toFixed(1)}`;
      const radius = bord ? 0.7 : 1.5;
      if ((out.get(key)?.radius ?? 0) < radius) out.set(key, { x, z, radius });
    }
    return [...out.values()];
  }

  /** Montre où ira la pièce ; `null` : plus rien à montrer. */
  preview(at: { frame: Frame; piece: Omit<Piece, 'ajar'>; ok: boolean } | null): void {
    this.ghost.visible = !!at;
    if (!at) return;
    welcome.value = at.ok ? 1 : 0;
    const { frame, piece } = at, key = `${piece.form} ${piece.matter.key}`;
    if (key !== this.shape) {
      this.ghost.geometry.dispose();
      this.ghost.geometry = shapeOf(piece.form, piece.matter);
      this.shape = key;
    }
    this.ghost.position.set(frame.x, frame.y, frame.z);
    this.ghost.rotation.set(0, frame.yaw, 0);
    this.ghost.scale.setScalar(1);
    this.ghost.updateMatrix();
    this.ghost.matrix.multiply(stance(piece)).decompose(this.ghost.position, this.ghost.quaternion, this.ghost.scale);
  }

  /** Accroche une pièce à une construction, ou en commence une ; rend celle qu'elle remplace. */
  join(frame: Frame, piece: Omit<Piece, 'ajar'>): Matter | null {
    const old = frame.put(piece, piece.matter), s = this.built.find((o) => o.frame === frame);
    if (s) this.erect(s);
    else {
      const fresh: Structure = { matter: WORKS, x: frame.x, z: frame.z, yaw: frame.yaw, frame };
      this.built.push(fresh);
      this.erect(fresh);
    }
    this.settle(piece.k <= 0, WALKED.includes(piece.form));
    return old?.matter ?? null;
  }
  /** Reprend une pièce ; ou dit pourquoi elle reste. */
  part(s: Structure, p: Piece): string | null {
    const f = s.frame!, [x, z] = f.out(p.i * CELL, p.j * CELL);
    if (p.form === 'sol' && this.built.some((o) => o.y !== undefined && Math.abs(o.y - f.level(p.k)) < 0.3 && Math.hypot(o.x - x, o.z - z) < 1.4)) return 'Quelque chose est encore posé dessus.';
    if (!f.take(p)) return 'Elle en porte d’autres : commence par le haut.';
    if (f.size) this.erect(s);
    else {
      const b = this.raised.get(s)!;
      this.group.remove(b.group);
      b.dispose();
      this.raised.delete(s);
      this.built.splice(this.built.indexOf(s), 1);
    }
    this.settle(p.k <= 0, WALKED.includes(p.form));
    return null;
  }

  /** Plancher, marche ou table sous un point, sans monter plus haut que `step` au-dessus de `feet`. */
  floorAt(x: number, z: number, feet: number, step = 0.5, things = false): number | null {
    let best: number | null = null;
    for (const [s] of this.raised) {
      if (Math.abs(s.x - x) > SPREAD || Math.abs(s.z - z) > SPREAD) continue;
      const y = s.frame!.floorAt(x, z, feet, step, things);
      if (y !== null && y > (best ?? -Infinity)) best = y;
    }
    return best;
  }
  /** Où poser le pied en venant de la terre : le plancher s'il en est tout proche. */
  stepAt(x: number, z: number): number | null {
    return this.raised.size ? this.floorAt(x, z, heightAt(x, z), 0.45) : null;
  }
  /** Où se tenir en arrivant là : près de la litière, sinon au premier plancher ; null si c'est la terre. */
  standAt(x: number, z: number): number | null {
    for (const [s] of this.raised) for (const p of s.frame!.all) if (p.form === 'couche') {
      const [a, b] = s.frame!.out(p.i * CELL, p.j * CELL);
      if (Math.hypot(a - x, b - z) < 0.3) return s.frame!.level(p.k);
    }
    return this.floorAt(x, z, heightAt(x, z), 0.6) ?? this.floorAt(x, z, heightAt(x, z), 3.4);
  }
  /** Plancher assez plat, sous un meuble que l'on pose ; null : la terre. */
  shelfAt(x: number, z: number, feet: number): number | null {
    const all = [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]].map(([a, b]) => this.floorAt(x + a, z + b, feet));
    return all.every((y) => y !== null && Math.abs(y - all[0]!) < 0.02) ? all[0] : null;
  }
  /** Une construction occupe-t-elle déjà ce point ? */
  framed(x: number, z: number, but?: Frame): boolean {
    for (const [{ frame }] of this.raised) {
      if (frame === but) continue;
      const [a, b] = frame!.into(x, z), i = Frame.cell(a), j = Frame.cell(b);
      if (Math.abs(i) < 20 && Math.abs(j) < 20 && [0, 1, 2].some((k) => frame!.at('bas', i, j, k) || frame!.at('dedans', i, j, k - 1) || frame!.at('haut', i, j, k + 1) || DIRS.some((_, d) => frame!.side(i, j, k, d)))) return true;
    }
    return false;
  }
  /** La pièce couverte où l'on se tient, dans une construction. */
  roomAt(x: number, z: number, feet?: number): ReturnType<Frame['room']> {
    for (const [s] of this.raised) {
      if (Math.abs(s.x - x) > SPREAD || Math.abs(s.z - z) > SPREAD) continue;
      const room = s.frame!.room(x, z, feet ?? heightAt(x, z));
      if (room) return room;
    }
    return null;
  }
  /** Litière d'une construction, à portée et à couvert. */
  couchNear(x: number, z: number, feet: number, reach = 1.7): { x: number; z: number; y: number } | null {
    for (const [s] of this.raised) for (const p of s.frame!.all) if (p.form === 'couche') {
      const [a, b] = s.frame!.out(p.i * CELL, p.j * CELL), y = s.frame!.level(p.k);
      if (Math.abs(y - feet) < 0.8 && Math.hypot(a - x, b - z) < reach && s.frame!.room(a, b, y)) return { x: a, z: b, y };
    }
    return null;
  }
  /** Porte d'une construction que l'on regarde. */
  hatchNear(eye: THREE.Vector3, forward: THREE.Vector3): { s: Structure; piece: Piece } | null {
    let best: { s: Structure; piece: Piece } | null = null, least = 2.3;
    for (const [s] of this.raised) for (const p of s.frame!.all) {
      if (p.form !== 'porte') continue;
      const [a, b] = s.frame!.out(p.i * CELL + DIRS[p.d][0], p.j * CELL + DIRS[p.d][1]), dx = a - eye.x, dz = b - eye.z, d = Math.hypot(dx, dz);
      if (d < least && Math.abs(eye.y - 1.5 - s.frame!.level(p.k)) < 1 && (d < 0.6 || (dx * forward.x + dz * forward.z) / (d * Math.hypot(forward.x, forward.z) || 1) > 0.6)) [best, least] = [{ s, piece: p }, d];
    }
    return best;
  }
  turnHatch(s: Structure, p: Piece): void {
    s.frame!.swing(p);
    this.erect(s);
  }
  /** Pièce que touche le regard. */
  piece(eye: THREE.Vector3, forward: THREE.Vector3, reach = 3.6): { s: Structure; piece: Piece } | null {
    let best: { s: Structure; piece: Piece } | null = null, least = reach;
    for (const [s, b] of this.raised) {
      if (Math.abs(s.x - eye.x) > SPREAD || Math.abs(s.z - eye.z) > SPREAD) continue;
      const hit = b.aimed(eye, forward, least);
      if (hit) [best, least] = [{ s, piece: hit.piece }, hit.far];
    }
    return best;
  }
  /** Au même étage que celui qui regarde. */
  private abreast(s: Structure, eye: THREE.Vector3): boolean {
    return !this.raised.size || !eye.y || Math.abs((s.y ?? heightAt(s.x, s.z)) - (eye.y - 1.5)) < 1.5;
  }

  /** (Re)construit l'image d'un ouvrage. */
  private raise(s: Structure): void {
    this.fell(s);
    if (s.frame) return this.erect(s);
    const o = kindOf(s.matter) ? this.shelter(s) : s.matter.plan && STEADS[s.matter.plan] ? this.stead(s) : s.matter.plan && HOMES[s.matter.plan] ? this.home(s) : s.stash ? this.chest(s) : s.matter.plan === 'nasse' ? this.items.mesh(s.matter) : s.matter.plan === 'parcelle' ? this.plot(s) : s.matter.plan === 'four' ? this.kiln(s) : s.matter.plan === 'fumoir' ? this.smoker(s) : this.hearth(s.matter);
    o.position.set(s.x, s.y ?? heightAt(s.x, s.z), s.z);
    o.rotation.y = s.yaw;
    o.traverse((c) => (c.castShadow = c.receiveShadow = true));
    this.group.add(o);
    this.bodies.set(s, o);
    this.packs.add(o, [this.hinges.get(s)?.leaf, this.wheels.get(s)].filter((m) => !!m));
  }

  /** Les ouvrages, fondus par matière et allégés de loin (`main.ts` les montre à chaque image). */
  readonly packs = new Packs();

  private fell(s: Structure): void {
    const o = this.bodies.get(s);
    if (!o) return;
    this.group.remove(o);
    // Les matériaux sont partagés avec les objets ; seules les géométries bâties ici s'effacent.
    o.traverse((c) => c.userData.own && (c as THREE.Mesh).geometry.dispose());
    this.packs.drop(o);
    this.bodies.delete(s);
    this.hinges.delete(s);
    this.hard.delete(s);
    this.shown.delete(s);
    this.wheels.delete(s);
  }

  /** Foyer, four ou fumoir : ce qui protège une flamme. */
  hearthNear(x: number, z: number, reach: number): Structure | null {
    return this.built.find((s) => (s.matter.plan === 'foyer' || s.matter.plan === 'four' || s.matter.plan === 'fumoir') && Math.hypot(s.x - x, s.z - z) < reach) ?? null;
  }

  /** Abri le plus proche, même inachevé. */
  shelterNear(x: number, z: number, reach: number): Structure | null {
    let best: Structure | null = null, least = reach;
    for (const s of this.built) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (kindOf(s.matter) && d < least) [best, least] = [s, d];
    }
    return best;
  }

  /** Coffre à portée, devant soi ; sans direction, le plus proche. */
  chestNear(eye: THREE.Vector3, reach: number, forward?: THREE.Vector3): Structure | null {
    return this.built.find((s) => {
      const x = s.x - eye.x, z = s.z - eye.z, d = Math.hypot(x, z);
      return !!s.stash && !s.theirs && d < reach && this.abreast(s, eye) && (!forward || (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z) || 1) > 0.6);
    }) ?? null;
  }

  trapNear(eye: THREE.Vector3, reach: number, forward?: THREE.Vector3): Structure | null {
    return this.near('nasse', eye, reach, forward);
  }

  /** Ouvrage d'une sorte, à portée et devant soi. */
  near(plan: Matter['plan'], eye: THREE.Vector3, reach: number, forward?: THREE.Vector3): Structure | null {
    return this.built.find((s) => {
      const x = s.x - eye.x, z = s.z - eye.z, d = Math.hypot(x, z);
      return s.matter.plan === plan && (!s.theirs || SHARED.has(plan)) && d < reach && this.abreast(s, eye) && (!forward || d < 0.5 || (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z) || 1) > 0.6);
    }) ?? null;
  }

  /** Ce que la nasse a pris depuis qu'on l'a relevée : une prise tous les quarts de jour, trois au plus. */
  caught(s: Structure, days: number): number {
    return Math.max(0, Math.min(3, Math.floor((days - (s.since ?? days)) / 0.22)));
  }

  /** Où brûle le feu d'un four : un peu en retrait de la gueule. */
  mouth(s: Structure): [number, number] {
    return [s.x + Math.sin(s.yaw) * 0.06, s.z + Math.cos(s.yaw) * 0.06];
  }

  /** Chaleur d'un four : 1, ou 2 quand un soufflet l'attise. */
  heat(s: Structure): number {
    return s.blown ? 2 : 1;
  }
  /** Fixe un soufflet à un four, ou l'en retire. */
  blow(s: Structure, m?: Matter): void {
    s.blown = m;
    this.raise(s);
  }

  /** Part du temps qu'il faut à une fournée : une oreille exercée la sort plus tôt. */
  haste = 1;
  /** Pièces que la chaleur ou la fumée a fini de changer. */
  baked(s: Structure, days: number): Matter[] {
    const time = OVENS[s.matter.plan!]!.time * this.haste;
    return (s.batch ?? []).filter((b) => days - b.since >= time).map((b) => b.matter);
  }

  /** Places libres dans un four ou un fumoir. */
  spare(s: Structure): number {
    return Math.max(0, OVENS[s.matter.plan!]!.room - (s.batch?.length ?? 0));
  }
  /** Enfourne ou suspend une pièce ; faux s'il n'y a plus de place. */
  load(s: Structure, m: Matter, days: number): boolean {
    if (!this.spare(s)) return false;
    (s.batch ??= []).push({ matter: m, since: days });
    this.raise(s);
    return true;
  }

  /** Sort ce qui est cuit, avec ce que le feu a libéré : un moule, une lame. */
  unload(s: Structure, days: number): Matter[] {
    const out = this.baked(s, days), { turn } = OVENS[s.matter.plan!]!, time = OVENS[s.matter.plan!]!.time * this.haste;
    s.batch = s.batch?.filter((b) => days - b.since < time);
    this.raise(s);
    return out.flatMap((m) => [turn(m) ?? m, ...(m.keeps ? [m.keeps] : [])]);
  }

  /** Croissance de ce qui pousse là, de 0 à 1 ; -1 si rien n'est planté. */
  ripe(s: Structure, days: number): number {
    return s.crop ? growth(s.crop, days) : -1;
  }

  /** La terre a-t-elle bu ? */
  moist(s: Structure, days: number): boolean {
    return damp(s.crop ?? { water: [] }, days);
  }

  sow(s: Structure, crop: Crop | undefined): void {
    s.crop = crop;
    this.shown.delete(s);
    this.glance = 0;
  }

  /** Enclos debout. */
  pens: Structure[] = [];
  /** Un petit est né. */
  onBorn: (s: Structure) => void = () => {};
  /** Ce qui tourne : les roues à eau. */
  private readonly wheels = new Map<Structure, THREE.Object3D>();
  /** Conduites où l'eau court, avec leur rang depuis la source. */
  private flowing = new Map<Duct, number>();
  /** L'eau passe-t-elle dans cette conduite, ou reste-t-il de quoi dans cette citerne ? */
  wet(s: Structure): boolean {
    return s.matter.plan === 'conduite' ? this.flowing.has(s) : holds(s, this.days);
  }
  /** Une parcelle reçoit-elle l'eau d'une conduite ? */
  irrigated(s: Structure): boolean {
    return watered(s.x, s.z, this.flowing.keys());
  }
  /** Enclos que l'on peut atteindre par-dessus sa clôture. */
  penNear(eye: THREE.Vector3, reach = 1.5, forward?: THREE.Vector3): Structure | null {
    return this.near('enclos', eye, PEN.r + reach, forward);
  }
  /** Ce que montre un ouvrage : plein ou vide. */
  private full(s: Structure): boolean {
    return s.matter.plan === 'enclos' ? !!s.herd && !hungry(s.herd, this.days) : this.wet(s);
  }
  private home(s: Structure): THREE.Group {
    const full = this.full(s);
    this.shown.set(s, String(full));
    return homestead(this.kit, s.matter, s, full, (o) => this.wheels.set(s, o));
  }
  /** L'eau descend de proche en proche, les bêtes mangent : revu de temps en temps, et dès qu'on y touche. */
  settleWater(): void {
    this.flowing = running(this.built, this.days);
    for (const s of this.built) if (s.crop) irrigate(s.crop, this.irrigated(s), this.days);
    for (const s of this.pens) if (s.herd && breedOn(s.herd, this.days)) this.onBorn(s);
    this.glance = 0;
  }

  get kit() {
    return { items: this.items, own: (g: THREE.BufferGeometry, k: BaseId) => this.own(g, k), pick: (m: Matter, ids: BaseId[]) => this.pick(m, ids), cover: (...a: Parameters<Camp['cover']>) => this.cover(...a) };
  }
  /** Ouvrages du village ; ce qu'on y range se voit. */
  private stead(s: Structure): THREE.Group {
    const goods = this.goods(s);
    if (s.stash) this.shown.set(s, goods.map((m) => m.key).join());
    return steading(this.kit, s.matter, s, goods);
  }
  private goods(s: Structure): Matter[] {
    return s.stash?.list().slice(0, SHOWN).map((x) => x.matter) ?? [];
  }

  private kiln(s: Structure): THREE.Group {
    const g = new THREE.Group(), stone = this.items.looks[this.pick(s.matter, ['pierre', 'silex', 'argile'])];
    const dome = new THREE.Mesh(KILN_SHAPE, this.items.works.suie);
    const ring = Array.from({ length: 13 }, (_, i) => {
      const a = ((i + 1.4) / 14.8) * Math.PI * 2, k = 0.85 + (i % 4) * 0.12;
      return stone.geo.clone().scale(k, k, k).rotateY(i * 2.3).translate(Math.sin(a) * 0.68, -0.05, Math.cos(a) * 0.68);
    });
    const base = new THREE.Mesh(mergeGeometries(ring), stone.mat);
    base.userData.own = true;
    g.add(dome, base);
    // Le soufflet, posé sur deux pierres, souffle par le flanc.
    if (s.blown) {
      const bag = this.items.mesh(s.blown);
      bag.position.set(1.02, 0.12, 0.1);
      bag.rotation.y = Math.PI;
      const rest = new THREE.Mesh(mergeGeometries([-0.12, 0.42].map((x) => stone.geo.clone().scale(0.95, 0.8, 0.95).translate(0.95 + x, -0.05, 0.1))), stone.mat);
      rest.userData.own = true;
      g.add(bag, rest);
    }
    // Ce qui cuit se voit par la gueule, de part et d'autre du feu.
    s.batch?.forEach((b, i) => {
      const o = this.items.mesh(b.matter);
      o.position.set((i % 2 ? 1 : -1) * (0.13 + 0.05 * (i >> 1)), 0.03, HOB - (i >> 1) * 0.22);
      o.rotation.y = i * 1.3;
      o.scale.setScalar(0.72);
      g.add(o);
    });
    return g;
  }

  /** Quatre perches, un toit penché, et la claie où l'on suspend, juste au-dessus de la fumée. */
  private smoker(s: Structure): THREE.Group {
    const g = new THREE.Group(), { w, d, rack } = SMOKER, wood: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        wood.push(perch(v(x * (w + 0.04), -0.5, z * (d + 0.03)), v(x * w, z > 0 ? 1.76 : 1.46, z * d), 0.034));
        cords.push(new THREE.TorusGeometry(0.043, 0.01, 5, 12).rotateX(Math.PI / 2).translate(x * (w + 0.01), rack - 0.02, z * (d + 0.01)));
      }
      wood.push(perch(v(x * (w + 0.02), 1.48, -d - 0.12), v(x * (w + 0.02), 1.78, d + 0.12), 0.024), perch(v(x * (w + 0.02), rack - 0.03, -d - 0.1), v(x * (w + 0.02), rack - 0.03, d + 0.1), 0.022));
    }
    wood.push(lattice(w * 2 + 0.16, d * 2, 10, 8, 0.011).rotateX(-Math.PI / 2).translate(0, rack, d));
    g.add(this.own(mergeGeometries(wood), 'bois'), this.own(mergeGeometries(cords), this.pick(s.matter, ['liane', 'peau', 'toile'])));
    this.cover(g, { ...s.matter, plan: 'toit' }, v(0, 1.82, d + 0.2), v(0, 1.47, -d - 0.2), w * 2 + 0.42);
    // Un lit de cendres et quelques pierres, pour que le feu ne coure pas.
    const stone = this.items.looks.pierre, ring = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2, k = 0.8 + (i % 3) * 0.14;
      return stone.geo.clone().scale(k, k, k).rotateY(i * 2.3).translate(Math.sin(a) * 0.36, -0.03, Math.cos(a) * 0.33);
    });
    const base = new THREE.Mesh(mergeGeometries(ring), stone.mat);
    base.userData.own = true;
    g.add(base);
    s.batch?.forEach((b, i) => {
      const o = this.items.mesh(b.matter);
      o.position.set(((i % 3) - 1) * 0.34, rack + 0.015, i < 3 ? 0.18 : -0.2);
      o.rotation.y = i * 1.3 + 0.4;
      o.scale.setScalar(0.8);
      g.add(o);
    });
    return g;
  }

  private plot(s: Structure): THREE.Group {
    const days = this.days, g = this.ripe(s, days), wet = this.moist(s, days);
    this.shown.set(s, `${Math.floor(g * STAGES)}${wet}`);
    return plotGroup(this.items, s, s.crop?.matter ?? null, Math.max(0, g), wet);
  }

  /** Cabane dont on regarde la porte, de dedans ou de dehors. */
  doorNear(eye: THREE.Vector3, forward: THREE.Vector3): Structure | null {
    const s = this.shelterNear(eye.x, eye.z, 4);
    if (!s?.parts?.some((p) => p.matter.plan === 'porte')) return null;
    const [x, z] = this.local(s, eye.x - s.x, eye.z - s.z), [fx, fz] = this.local(s, forward.x, forward.z);
    const dx = -x, dz = SIZE.cabane[1] - z, d = Math.hypot(dx, dz);
    return d < 2.2 && (d < 0.6 || (dx * fx + dz * fz) / (d * Math.hypot(fx, fz) || 1) > 0.6) ? s : null;
  }

  /** Direction du monde dans le repère de l'ouvrage. */
  private local(s: { yaw: number }, x: number, z: number): [number, number] {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    return [x * c - z * n, x * n + z * c];
  }

  /** Côté vers lequel on regarde : rang d'un mur, ou -1 pour l'entrée. */
  faced(s: Structure, eye: THREE.Vector3, forward: THREE.Vector3): number {
    const kind = kindOf(s.matter)!, [w, d] = SIZE[kind], walls = sides(kind);
    const [x, z] = this.local(s, eye.x - s.x, eye.z - s.z), [fx, fz] = this.local(s, forward.x, forward.z);
    let best = -1, least = Infinity;
    const all: [THREE.Vector2, THREE.Vector2][] = [...walls, [new THREE.Vector2(-w, d), new THREE.Vector2(w, d)]];
    all.forEach(([a, b], i) => {
      const ex = b.x - a.x, ez = b.y - a.y, det = fx * ez - fz * ex;
      if (Math.abs(det) < 1e-6) return;
      const t = ((a.x - x) * ez - (a.y - z) * ex) / det, u = ((a.x - x) * fz - (a.y - z) * fx) / det;
      if (t > 0 && u > -0.05 && u < 1.05 && t < least) [best, least] = [i < walls.length ? i : -1, t];
    });
    return best;
  }

  /** Pièce que l'on regarde, à défaut la dernière posée ; -1 s'il ne reste que l'ouvrage. */
  aimed(s: Structure, eye: THREE.Vector3, forward: THREE.Vector3): number {
    const parts = s.parts ?? [], pitch = forward.y / Math.hypot(forward.x, forward.y, forward.z);
    const slot = (k: Slot) => parts.findIndex((p) => slotOf(p.matter) === k);
    const side = this.faced(s, eye, forward);
    const hit = pitch > 0.32 ? slot('toit') : pitch < -0.62 ? slot('litiere') : side < 0 ? slot('porte') : parts.findIndex((p) => p.side === side);
    return hit >= 0 ? hit : parts.length - 1;
  }

  /** Ouvre ou ferme une porte. */
  swing(s: Structure): void {
    s.ajar = !s.ajar;
    this.hard.delete(s);
  }

  /** `open` : coffre dont on regarde le contenu. */
  update(dt: number, open: Structure | null, days: number): void {
    this.days = days;
    for (const b of this.raised.values()) b.update(dt);
    for (const w of this.wheels.values()) w.rotation.z -= dt * 0.5;
    if ((this.glance -= dt) <= 0) {
      this.settleWater();
      this.glance = 1.5;
      // Un seul ouvrage redessiné à la fois.
      const due = this.built.find((s) => (s.matter.plan === 'grenier' || s.matter.plan === 'atelier') && this.shown.get(s) !== this.goods(s).map((m) => m.key).join()) ?? this.built.find((s) => s.matter.plan === 'parcelle' && this.shown.get(s) !== `${Math.floor(this.ripe(s, days) * STAGES)}${this.moist(s, days)}`);
      if (due) this.raise(due);
      // L'eau se voit tout de suite, d'un bout à l'autre.
      for (const s of this.built) if (HOMES[s.matter.plan!] && this.shown.get(s) !== String(this.full(s))) this.raise(s);
    }
    for (const [s, { leaf, wide, axis }] of this.hinges) {
      const to = (s.stash ? s === open : s.ajar) ? wide : 0, from = leaf.rotation[axis];
      if (Math.abs(to - from) > 1e-3) leaf.rotation[axis] = to + (from - to) * Math.exp(-dt * 6);
    }
  }

  state(s: Structure): ShelterState {
    return shelterState(s.matter, s.parts ?? [], s.ajar);
  }

  /** Sous un toit, à (x, z) : l'état de cet abri, sinon null. */
  roofOver(x: number, z: number, reach: number, feet?: number): ShelterState | null {
    const room = this.roomAt(x, z, feet);
    if (room) return room;
    const s = this.shelterNear(x, z, reach), state = s && this.state(s);
    return state?.roof ? state : this.underHall(x, z);
  }

  /** Ajoute une pièce ; rend celle qu'elle remplace. */
  fit(s: Structure, m: Matter, faced?: number): Matter | null {
    const parts = (s.parts ??= []), at = placeFor(s.matter, parts, m, faced);
    if (!at) return null;
    const part: Part = { matter: m, ...(at.side !== undefined && { side: at.side }) }, old = parts[at.index];
    if (old) parts[at.index] = part;
    else parts.push(part);
    this.raise(s);
    return old?.matter ?? null;
  }

  /** Accroche à une maison les couleurs de l'époque, à la place des anciennes. */
  adorn(s: Structure, livery: Livery): void {
    s.livery = livery;
    this.raise(s);
  }

  /** Reprend la pièce de rang `index`, ou l'ouvrage lui-même s'il est nu ; rend ce qui a été repris. */
  undo(s: Structure, index: number): Matter {
    const [part] = s.parts?.splice(index, 1) ?? [];
    if (part) {
      this.raise(s);
      return part.matter;
    }
    this.fell(s);
    this.built.splice(this.built.indexOf(s), 1);
    this.settle();
    return s.matter;
  }

  private readonly hard = new Map<Structure, Solid[]>();
  /** Ce qui arrête un corps dans un ouvrage : perches, pans, murs, porte, coffre. */
  private solids(s: Structure): Solid[] {
    const known = this.hard.get(s);
    if (known) return known;
    const kind = kindOf(s.matter), parts = s.parts ?? [], out: Solid[] = [];
    if (s.matter.plan && STEADS[s.matter.plan]) out.push(...steadingSolids(s.matter.plan));
    else if (s.matter.plan && HOMES[s.matter.plan]) out.push(...homesteadSolids(s.matter.plan, heightAt(s.x, s.z), seaAt(s.x, s.z)));
    else if (s.stash) out.push(board([0, 0, 0], [0, 0.44, 0], [1, 0, 0], 0.88, 0.58));
    else if (s.matter.plan === 'four') out.push(rod([0, 0, 0], [0, 0.35, 0], KILN));
    else if (s.matter.plan === 'fumoir') {
      const { w, d, rack } = SMOKER;
      for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(rod([x * (w + 0.04), -0.5, z * d], [x * w, z > 0 ? 1.76 : 1.46, z * d], 0.034));
      out.push(board([0, rack, -d], [0, rack, d], [1, 0, 0], w * 2 + 0.16, 0.06), rod([0, 0, 0], [0, 0.3, 0], 0.36));
    } else if (s.matter.plan === 'foyer') out.push(rod([0, 0, 0], [0, 0.1, 0], 0.3));
    else if (s.matter.plan === 'nasse') out.push(rod([0, 0.1, 0], [0, 0.2, 0], 0.22));
    if (kind) {
      const [w, d, h] = SIZE[kind], high = s.high ?? 2.05, roof = kind !== 'cabane' || parts.some((p) => slotOf(p.matter) === 'toit');
      if (kind === 'roche') {
        for (const x of [-1, 1]) out.push(rod([x * (w - 0.1), -0.5, d], [x * (w - 0.13), 1.62, d - 0.04], 0.042));
        out.push(board([0, high, -d - 0.15], [0, 1.5, d + 0.25], [1, 0, 0], w * 2 + 0.15, 0.08));
      } else if (kind === 'tente') {
        for (const x of [-1, 1]) for (const [z, r] of [[0.75, 0.045], [-1.5, 0.04]]) out.push(rod([x * 1.25, -0.2, z], [x * 1.2, 1.85, 0], r));
        out.push(rod([-1.45, 1.78, 0], [1.45, 1.78, 0], 0.045), board([0, 1.82, 0], [0, -0.05, -1.5], [1, 0, 0], 2.7, 0.1));
      } else {
        for (const x of [-1, 1]) {
          for (const z of [-1, 1]) out.push(rod([x * w, -0.6, z * d], [x * w, h, z * d], 0.06));
          out.push(rod([x * w, h, -d], [x * w, h, d], 0.05));
          if (roof) out.push(board([0, RIDGE + 0.05, 0], [x * (w + 0.35), h - 0.12, 0], [0, 0, 1], d * 2 + 0.55, 0.1));
        }
      }
      const upright = (ax: number, az: number, bx: number, bz: number) => out.push(board([(ax + bx) / 2, -FOOT, (az + bz) / 2], [(ax + bx) / 2, h, (az + bz) / 2], [bx - ax, 0, bz - az], Math.hypot(bx - ax, bz - az), 0.09));
      for (const p of parts) {
        if (p.side !== undefined) {
          const [a, b] = sides(kind)[p.side];
          upright(a.x, a.y, b.x, b.y);
        } else if (p.matter.plan === 'porte') {
          upright(-w, d, -GAP, d);
          upright(GAP, d, w, d);
          if (s.ajar) upright(-GAP + 0.02, d, -GAP + 0.02 - 0.32, d + 0.94);
          else upright(-GAP, d, GAP, d);
        }
      }
    }
    const placed = out.map((o) => moved(o, s.x, s.y ?? heightAt(s.x, s.z), s.z, s.yaw));
    this.hard.set(s, placed);
    return placed;
  }

  /** Corps durs du décor, par lieu : meubles d'un foyer, épaves échouées. */
  readonly asides: { x: number; z: number; solids: Solid[] }[] = [];
  /** Grands ouvrages du village : leurs corps durs, et le toit de ceux qui en ont un. */
  readonly landmarks: { x: number; z: number; reach: number; solids: Solid[]; roof?: ShelterState; yaw?: number; half?: [number, number] }[] = [];
  private underHall(x: number, z: number): ShelterState | null {
    for (const l of this.landmarks) {
      if (!l.roof) continue;
      const [a, b] = this.local({ yaw: l.yaw! }, x - l.x, z - l.z);
      if (Math.abs(a) < l.half![0] && Math.abs(b) < l.half![1]) return l.roof;
    }
    return null;
  }

  /** Corps durs à portée d'un point. */
  around(x: number, z: number, reach = 0, walker = false): Solid[] {
    const near: Solid[] = [];
    for (const [s, b] of this.raised) if (Math.abs(s.x - x) < SPREAD && Math.abs(s.z - z) < SPREAD) near.push(...b.near(x, z, reach, walker));
    for (const s of this.landmarks) if (Math.hypot(s.x - x, s.z - z) < s.reach + reach) near.push(...s.solids);
    for (const s of this.asides) if (Math.abs(s.x - x) < 6 && Math.hypot(s.x - x, s.z - z) < 6) near.push(...s.solids);
    for (const list of [this.built, this.fixtures]) for (const s of list) {
      if (s.frame) continue;
      const dx = Math.abs(s.x - x), dz = Math.abs(s.z - z);
      if (dx > 3 + reach || dz > 3 + reach) continue;
      if (Math.hypot(dx, dz) < (kindOf(s.matter) ? 2.6 : s.matter.plan && STEADS[s.matter.plan] ? 1.5 : HOMES[s.matter.plan!]?.reach ?? 0.8) + reach) near.push(...this.solids(s));
    }
    return near;
  }

  /** Ce que chaque ouvrage couvre au sol, pour l'ombre qui l'y attache. */
  *feet(): Generator<Foot> {
    for (const s of this.built) {
      if (s.frame) {
        for (const p of s.frame.all) if (p.k === 0 && LAYER[p.form] !== 'bord' && p.form !== 'couche') yield { x: s.frame.out(p.i * CELL, p.j * CELL)[0], z: s.frame.out(p.i * CELL, p.j * CELL)[1], w: p.form === 'sol' ? 1.15 : 0.9, d: p.form === 'sol' ? 1.15 : 0.9, yaw: s.yaw };
        continue;
      }
      if (s.y !== undefined) continue;
      const kind = kindOf(s.matter), big = s.matter.plan ? STEADS[s.matter.plan] : undefined;
      if (s.crop || s.matter.plan === 'ponton' || s.matter.plan === 'parcelle' || s.matter.plan === 'conduite' || s.matter.plan === 'enclos' || s.matter.plan === 'roue') continue;
      const [w, d] = kind ? [SIZE[kind][0] + 0.5, SIZE[kind][1] + 0.6] : big ? [big, big] : s.stash ? [0.62, 0.46] : s.matter.plan === 'four' ? [KILN + 0.25, KILN + 0.25] : [0.5, 0.5];
      yield { x: s.x, z: s.z, w, d, yaw: s.yaw };
    }
  }

  /** Repousse un corps debout hors des ouvrages. `feet` : hauteur de ses pieds, s'il est à l'étage. Modifie `p`. */
  block(p: THREE.Vector3, feet?: number): void {
    const soil = heightAt(p.x, p.z), foot = feet !== undefined && this.raised.size && feet > soil + 0.1 ? feet : soil;
    const by = this.around(p.x, p.z, SHOULDER), off = by.length ? shove(p.x, p.z, foot, by, SHOULDER) : null;
    if (off) [p.x, p.z] = [p.x + off[0], p.z + off[1]];
  }

  /** Un corps de rayon `radius` ne peut pas se tenir là. */
  closed(x: number, z: number, radius: number, high?: number): boolean {
    const by = this.around(x, z, radius, true);
    return by.length > 0 && shove(x, z, heightAt(x, z), by, radius, high) !== null;
  }

  /** Matière du contenu qui tient un rôle, à défaut la première de la liste. */
  private pick(m: Matter, ids: BaseId[]): BaseId {
    return ids.find((id) => m.content[id]) ?? ids[0];
  }

  private hearth(m: Matter): THREE.Group {
    const g = new THREE.Group(), stone = this.items.looks[this.pick(m, ['pierre', 'silex', 'cuivre'])];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, s = new THREE.Mesh(stone.geo, stone.mat);
      s.position.set(Math.cos(a) * 0.5, -0.02, Math.sin(a) * 0.5);
      s.rotation.y = i * 2.1;
      s.scale.setScalar(1.15 + (i % 3) * 0.16);
      g.add(s);
    }
    g.add(this.own(new THREE.SphereGeometry(0.46, 18, 8).scale(1, 0.12, 1), 'argile'));
    return g;
  }

  /** Panier rectangulaire à couvercle, doublé de sa nappe. */
  private chest(s: Structure): THREE.Group {
    const g = new THREE.Group(), [w, d, h] = [0.42, 0.27, 0.42], lid = new THREE.Group();
    const faces = [0, 1, 2, 3].map((i) => lattice(i % 2 ? d * 2 : w * 2, h, i % 2 ? 6 : 8, 9, 0.012).translate(0, 0, i % 2 ? w : d).rotateY((i * Math.PI) / 2));
    g.add(this.own(mergeGeometries(faces), 'bois'));
    const lining = this.pick(s.matter, ['toile', 'peau', 'fougere', 'plume']);
    g.add(this.own(new THREE.BoxGeometry(w * 1.92, h * 0.94, d * 1.9).translate(0, h * 0.47, 0), lining));
    lid.position.set(0, h + 0.015, -d);
    lid.add(this.own(lattice(w * 2.06, d * 2.06, 8, 7, 0.012).rotateX(Math.PI / 2), 'bois'));
    lid.add(this.own(new THREE.BoxGeometry(w * 2, 0.012, d * 2).translate(0, -0.012, d), lining));
    g.add(lid);
    this.hinges.set(s, { leaf: lid, wide: -1.75, axis: 'x' });
    return g;
  }

  /** Façade d'une cabane : deux pans fixes, et un battant qui pivote vers l'extérieur. */
  private front(s: Structure, m: Matter, w: number, d: number, h: number): THREE.Group {
    const g = new THREE.Group(), side = w - GAP - 0.04, leaf = new THREE.Group();
    const fixed = [-1, 1].flatMap((k) => [
      lattice(side, h + FOOT, 5, 21, 0.018, true).translate(k * (GAP + 0.04 + side / 2), -FOOT, d),
      new THREE.CylinderGeometry(0.036, 0.042, h + FOOT, 7).translate(k * (GAP + 0.03), (h - FOOT) / 2, d),
    ]);
    g.add(this.own(mergeGeometries(fixed), 'bois'));
    const lining = this.pick(m, ['toile', 'peau', 'fougere', 'plume']);
    g.add(this.own(mergeGeometries([-1, 1].map((k) => new THREE.BoxGeometry(side, h + FOOT - 0.05, 0.014).translate(k * (GAP + 0.04 + side / 2), (h - FOOT) / 2, d - 0.045))), lining));
    const tall = h - 0.12, wide = GAP * 2 - 0.04;
    const frame = [0.03, wide - 0.03].map((x) => new THREE.CylinderGeometry(0.026, 0.03, tall, 7).translate(x, tall / 2, 0));
    const bars = [0.12, 0.5, 0.88].map((t) => new THREE.CylinderGeometry(0.02, 0.02, wide, 6).rotateZ(Math.PI / 2).translate(wide / 2, tall * t, 0.03));
    leaf.position.set(-GAP + 0.02, 0.06, d);
    leaf.add(this.own(mergeGeometries([lattice(wide - 0.05, tall, 7, 24, 0.014, true).translate(wide / 2, 0, 0), ...frame, ...bars]), 'bois'));
    leaf.add(this.own(new THREE.BoxGeometry(wide - 0.06, tall - 0.06, 0.014).translate(wide / 2, tall / 2, -0.04), lining));
    leaf.rotation.y = s.ajar ? -1.9 : 0;
    g.add(leaf);
    this.hinges.set(s, { leaf, wide: -1.9, axis: 'y' });
    return g;
  }

  private own(geometry: THREE.BufferGeometry, look: BaseId): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.items.looks[look].mat);
    mesh.userData.own = true;
    return mesh;
  }

  private shelter(s: Structure): THREE.Group {
    const g = new THREE.Group(), kind = kindOf(s.matter)!, parts = s.parts ?? [];
    const [w, d, h] = SIZE[kind], high = s.high ?? 2.05;
    const roof = parts.find((p) => slotOf(p.matter) === 'toit')?.matter ?? (kind === 'cabane' ? null : s.matter);
    const poles: THREE.BufferGeometry[] = [];
    const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number) => void poles.push(perch(a, b, r));
    if (kind === 'roche') {
      for (const x of [-1, 1]) pole(v(x * (w - 0.1), -0.5, d), v(x * (w - 0.13), 1.62, d - 0.04), 0.042);
      pole(v(-w - 0.1, 1.6, d - 0.04), v(w + 0.1, 1.58, d - 0.04), 0.04);
      for (const x of [-1, 0, 1]) pole(v(x * (w - 0.15), high, -d - 0.15), v(x * (w - 0.12), 1.52, d + 0.22), 0.032);
      this.cover(g, roof!, v(0, high + 0.03, -d - 0.15), v(0, 1.55, d + 0.25), w * 2 + 0.15);
    } else if (kind === 'tente') {
      for (const x of [-1, 1]) {
        pole(v(x * 1.25, -0.2, 0.75), v(x * 1.2, 1.85, -0.05), 0.045);
        pole(v(x * 1.25, -0.2, -1.5), v(x * 1.2, 1.85, 0.05), 0.04);
      }
      pole(v(-1.45, 1.78, 0), v(1.45, 1.78, 0), 0.045);
      this.cover(g, roof!, v(0, 1.84, 0.02), v(0, -0.01, -1.5), 2.7);
    } else {
      for (const x of [-1, 1]) {
        for (const z of [-1, 1]) pole(v(x * w, -0.6, z * d), v(x * w, h + 0.06, z * d), 0.06);
        pole(v(x * w, h, -d - 0.12), v(x * w, h, d + 0.12), 0.05);
        // Contrevents de l'ossature.
        pole(v(x * w, 0.05, -d), v(x * w, h * 0.75, -d + 0.75), 0.03);
        pole(v(x * w, h, 0), v(0, RIDGE, 0), 0.035);
      }
      for (const z of [-1, 1]) {
        pole(v(-w - 0.12, h, z * d), v(w + 0.12, h, z * d), 0.05);
        for (const x of [-1, 1]) pole(v(x * (w + 0.18), h - 0.08, z * d), v(-x * 0.05, RIDGE + 0.05, z * d), 0.038);
      }
      pole(v(0, RIDGE, -d - 0.25), v(0, RIDGE, d + 0.25), 0.05);
      if (roof) for (const x of [-1, 1]) this.cover(g, roof, v(0, RIDGE + 0.05, 0), v(x * (w + 0.35), h - 0.12, 0), d * 2 + 0.55);
      if (roof) {
        // Pignons, fermés de la même matière.
        const gable = new THREE.PlaneGeometry(1, 1, 16, 8), p = gable.attributes.position, tall = RIDGE - h + 0.02;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i), y = p.getY(i) + 0.5;
          p.setXYZ(i, u * 2 * (w + 0.12) * (1 - y), h - 0.04 + y * tall, 0.02 * Math.sin(u * 23 + y * 7));
        }
        gable.computeVertexNormals();
        g.add(this.own(mergeGeometries([-d - 0.04, d + 0.04].map((z) => gable.clone().translate(0, 0, z))), this.pick(roof, ['toile', 'peau', 'fougere', 'plume'])));
      }
    }
    if (kind === 'cabane' && roof && s.livery) g.add(finery(s.livery, w, d, h, RIDGE, this.items));
    g.add(this.own(mergeGeometries(poles), 'bois'));

    const places = sides(kind);
    for (const { matter: m, side } of parts) {
      if (m.plan === 'porte') g.add(this.front(s, m, w, d, h));
      if (side === undefined) continue;
      const [a, b] = places[side], long = a.distanceTo(b) - 0.1, panel = new THREE.Group();
      // Le pied s'enfonce assez pour suivre un sol en pente.
      panel.position.set((a.x + b.x) / 2, -FOOT, (a.y + b.y) / 2);
      panel.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      // Planches et moellons ferment aussi un abri ordinaire.
      if (m.plan === 'bordage' || m.plan === 'moellon') for (const [look, g] of fill(m, looksOf(m), -long / 2, long / 2, 0, h + FOOT)) panel.add(this.own(g, look));
      else panel.add(this.own(lattice(long, h + FOOT, 8, 21, 0.02, true), 'bois'));
      if (m.plan === 'mur') panel.add(this.own(daub(long, h + FOOT), 'argile'));
      g.add(panel);
    }
    const bed = parts.find((p) => p.matter.plan === 'litiere')?.matter;
    if (bed || kind === 'tente') {
      const thick = bed ? 0.17 : 0.09, look = this.pick(bed ?? s.matter, ['fougere', 'peau', 'toile', 'plume']);
      const pad = new THREE.SphereGeometry(1, 24, 9).scale(0.98, thick, 0.5).translate(0, 0.02, kind === 'tente' ? -0.45 : -d + 0.62);
      // Épouse la pente du sol.
      const p = pad.attributes.position, c = Math.cos(s.yaw), n = Math.sin(s.yaw), base = heightAt(s.x, s.z);
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + heightAt(s.x + p.getX(i) * c + p.getZ(i) * n, s.z - p.getX(i) * n + p.getZ(i) * c) - base);
      pad.computeVertexNormals();
      g.add(this.own(pad, bed ? look : 'fougere'));
    }
    return g;
  }

  /** Couverture tendue de `a` à `b`, large de `wide` : une épaisseur, deux, puis scellée de poix. */
  private cover(g: THREE.Group, roof: Matter, a: THREE.Vector3, b: THREE.Vector3, wide: number): void {
    const look = this.pick(roof, ['toile', 'peau', 'fougere', 'plume']), down = b.clone().sub(a);
    const across = Math.abs(down.x) > Math.abs(down.z) ? v(0, 0, 1) : v(1, 0, 0);
    const up = across.clone().cross(down).normalize();
    if (up.y < 0) up.negate();
    const layer = (from: number, to: number, lift: number, spread: number, seed: number, mat: BaseId) => {
      const geo = new THREE.PlaneGeometry(1, 1, 26, 20), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), t = from + (0.5 - p.getY(i)) * (to - from);
        const sag = -Math.sin(t * Math.PI) * 0.09 + Math.sin(u * 19 + t * 5 + seed) * 0.018 + Math.sin(t * 23 + seed) * 0.013;
        const ragged = mat !== 'resine' && t > to - 0.03 ? 0.05 * Math.sin(u * 41 + seed) : 0;
        const at = a.clone().addScaledVector(down, t + ragged).addScaledVector(across, u * wide * spread * (1 + 0.025 * Math.sin(t * 31))).addScaledVector(up, lift + sag);
        p.setXYZ(i, at.x, at.y, at.z);
      }
      geo.computeVertexNormals();
      g.add(this.own(geo, mat));
    };
    layer(0, 1, 0, 1, 0, look);
    if (roof.plan === 'toitepais' || roof.plan === 'toitetanche') {
      // Deux rangs qui se chevauchent, comme des tuiles.
      layer(0.42, 1.05, 0.055, 1.03, 2, look);
      layer(-0.03, 0.55, 0.095, 1.03, 4, look);
    }
    if (roof.plan === 'toitetanche') {
      for (const [t, lift, seed] of [[0.03, 0.12, 4], [0.5, 0.12, 4], [0.96, 0.08, 2]]) layer(t - 0.03, t + 0.03, lift, 1.03, seed, 'resine');
    }
    if (look === 'fougere') {
      // Chaume : des brins par rangs, chacun d'une teinte, qui débordent du rang du dessous.
      const rand = rng(Math.round(wide * 97)), ROWS = 9, ACROSS = Math.round(wide * 34), thick = roof.plan === 'toit' || roof.plan === 'abri' ? 0.03 : 0.13;
      const pos: number[] = [], uvs: number[] = [], index: number[] = [];
      for (let r = 0; r < ROWS; r++) {
        for (let i = 0; i < ACROSS; i++) {
          const t0 = (r + rand() * 0.7) / ROWS - 0.05, t1 = Math.min(1.09, t0 + (1.5 + rand() * 0.7) / ROWS), u = ((i + rand()) / ACROSS - 0.5) * wide * 1.03;
          const slant = (rand() - 0.5) * 0.12, half = 0.012 + rand() * 0.016, base = pos.length / 3, tone = [rand() * 4, rand() * 4];
          for (const [t, k, lift] of [[t0, 0.6, 0.015], [(t0 + t1) / 2, 1, 0.045], [t1, 0.25, 0.02 + rand() * 0.05]]) {
            const drop = -Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 0.09;
            const mid = a.clone().addScaledVector(down, t).addScaledVector(across, u + slant * (t - t0) * 4).addScaledVector(up, thick + lift + drop);
            for (const e of [-1, 1]) {
              pos.push(...mid.clone().addScaledVector(across, e * half * k).toArray());
              uvs.push(tone[0], tone[1]);
            }
          }
          for (const q of [0, 2]) index.push(base + q, base + q + 1, base + q + 2, base + q + 1, base + q + 3, base + q + 2);
        }
      }
      const straw = new THREE.BufferGeometry();
      straw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      straw.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      straw.setIndex(index);
      straw.computeVertexNormals();
      g.add(this.own(straw, 'fougere'));
    }
    // Lattes qui plaquent la couverture.
    const slats = [0.3, 0.75].map((t) => {
      const c = a.clone().addScaledVector(down, t).addScaledVector(up, (roof.plan === 'toit' || roof.plan === 'abri' ? 0.03 : 0.12) - Math.sin(t * Math.PI) * 0.09);
      return new THREE.CylinderGeometry(0.017, 0.02, wide * 0.98, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), across)).translate(c.x, c.y, c.z);
    });
    g.add(this.own(mergeGeometries(slats), 'bois'));
  }
}
