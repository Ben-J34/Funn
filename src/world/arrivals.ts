import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, cross, exp, float, floor, fract, hash, instanceIndex, mix, positionGeometry, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { FISH } from '../craft/fish';
import { BASES } from '../craft/matter';
import { EVENTS, HOLES, LOGS, STREWN, ebbAt, eventAt, flowing, landing, lot, showerAt, type EventId, type Happening, type WreckId } from '../survival/events';
import type { Camp } from './camp';
import type { Effects } from './effects';
import { UPRIGHT } from './fishes';
import { BARREL, CRATE, HOOPS, MOUND, WASHED } from './finds';
import type { Forest } from './forest';
import { stall } from '../survival/barter';
import type { Matter } from '../craft/matter';
import { Stall } from './stall';
import { HEARTH, RUINS } from './grande';
import { isle } from './isle';
import type { Items, Pickup } from './items';
import { wetSand, woodMaterial } from './materials';
import { board, moved, rod } from './solids';
import { heightAt, jungle, shoreZ, slopeAt } from './terrain';
import type { Textures } from './textures';
import { EBB, seaAt, setEbb } from './tide';
import { SLAB } from './traces';
import type { N } from './tsl';

/** Ce que l'île amène, tel qu'on le voit : épaves poussées à la côte, fonds découverts, banc sous les oiseaux, étoiles. */
interface Wreck { what: WreckId; object: THREE.Group; x: number; z: number; yaw: number; side: number; landed: boolean }
interface Mark { key: string; rank: number; object: THREE.Mesh; x: number; z: number }

/** Nom d'une épave, et ce qu'on y fait. */
export const WRECKAGE: Record<WreckId, string> = { caisse: 'Fouiller la caisse', tonneau: 'Fouiller le tonneau', voile: 'Découper la voile' };
/** D'où les épaves dérivent, au large de leur place, en mètres. */
const OFFING = 38;
/** Ce que la plage porte déjà : troncs, planches et caisse du premier jour. */
const TAKEN = [-8.5, 9.5, 17, -5.2, 5.5];
const CLAMS = 8;
/** Durée de la chute d'une étoile, en secondes et en jours. */
const DROP = 1.7, DAY = 1200;
/** Taille de l'arbre couché : près de cinq mètres. */
const GIANT = 1.2;
/** Portée du banc autour de son centre. */
export const SHOAL = 5;

export class Arrivals {
  readonly group = new THREE.Group();
  /** Ce qui reste caché au départ, à montrer une fois avant de commencer. */
  readonly shy: THREE.Object3D[];
  /** Ce qui a déjà été pris ou fouillé, par nom. */
  readonly found = new Set<string>();
  /** Le banc du moment ; `strong` : de 0 (il s'annonce) à 1. */
  /** Hauteur de l'eau, vagues comprises. */
  sea = seaAt;
  shoal: { x: number; z: number; strong: number } | null = null;

  /** La natte de passage, et ce qui décide de ce qu'elle porte ; personne ne vient tant que `trade` est nul. */
  readonly stall: Stall;
  trade: { seed: number; era: number; far?: readonly Matter[] } | null = null;

  onOmen: (id: EventId) => void = () => {};
  onFlood: () => void = () => {};
  /** La mer a repris sa place. */
  onHigh: () => void = () => {};
  onFall: (x: number, z: number) => void = () => {};

  private readonly now: Partial<Record<EventId, Happening>> = {};
  private readonly told = new Set<string>();
  private days = -1;
  private look = 0;
  private wrecks: Wreck[] = [];
  private ashore: Happening | null = null;
  private marks: Mark[] = [];
  private readonly bodies: Record<WreckId, THREE.Group>;
  private readonly mounds: THREE.Mesh[];
  private readonly trunk: THREE.Mesh;
  /** L'arbre que le vent a couché. */
  private down: { h: Happening; x: number; z: number; yaw: number } | null = null;
  private readonly leapers: { object: THREE.Object3D; t: number; x: number; z: number; yaw: number; high: number }[];
  private readonly sparks: THREE.InstancedMesh;
  private readonly rate: N = uniform(0);
  private readonly comet: THREE.Mesh;
  private readonly head: N = uniform(new THREE.Vector3());
  private readonly along: N = uniform(new THREE.Vector3(0, -1, 0));
  private readonly beam: THREE.Mesh;
  private readonly shine: N = uniform(0);
  private readonly crater: THREE.Mesh;
  private star: Pickup | null = null;
  private lit = false;
  private spot: [number, number] | null = null;

  constructor(q: Quality, tex: Textures, private readonly items: Items, private readonly effects: Effects, private readonly camp: Camp, private readonly forest: Forest, log: THREE.Mesh | null = null) {
    const wood = woodMaterial(tex, 0x4c3f33, 0.5), mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      return o;
    };
    const barrel = new THREE.Group(), lying = new THREE.Group();
    barrel.add(mesh(BARREL, wood), mesh(HOOPS, items.looks.fer.mat));
    barrel.rotation.z = Math.PI / 2 - 0.12;
    barrel.position.y = 0.24;
    lying.add(barrel);
    this.bodies = { caisse: new THREE.Group().add(mesh(CRATE, wood)), tonneau: lying, voile: new THREE.Group().add(mesh(WASHED, items.looks.toile.mat), mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.6, 9).rotateZ(Math.PI / 2).translate(0, 0.07, -0.38), wood)) };
    this.trunk = mesh(log?.geometry ?? new THREE.CylinderGeometry(0.26, 0.36, 4, 12).rotateZ(Math.PI / 2).translate(0, 0.32, 0), (log?.material as THREE.Material | undefined) ?? wood);
    this.trunk.scale.setScalar(GIANT);
    const sand = wetSand(tex);
    this.mounds = Array.from({ length: HOLES }, () => mesh(MOUND, sand));
    this.crater = mesh(MOUND, items.works.terre);
    this.crater.scale.set(2.3, 1.7, 2.3);
    this.leapers = Array.from({ length: 10 }, (_, i) => ({ object: items.mesh(FISH.sardine), t: -i * 0.3, x: 0, z: 0, yaw: 0, high: 0.5 }));

    // Traînées : un quad étiré le long de sa course, qui regarde l'œil.
    const streak = (at: N, dir: N, wide: N, long: N): N => {
      const p: N = positionGeometry, side: N = cross(dir, at.sub(cameraPosition)).normalize();
      return at.sub(dir.mul(float(0.5).sub(p.y).mul(long))).add(side.mul(p.x.mul(wide)));
    };
    const quad = new THREE.PlaneGeometry(1, 1), tail: N = positionGeometry.y.add(0.5) as N, lean: N = smoothstep(0.5, 0, (positionGeometry as N).x.abs());
    const light = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });
    const many = q.smallShadows ? 34 : 22, rain = light(), id: N = float(instanceIndex);
    const PERIOD = 11, FLIGHT = 0.8, turn: N = time.div(PERIOD).add(hash(id.add(3))).toVar(), k: N = fract(turn).mul(PERIOD / FLIGHT).toVar();
    const seed = (n: number): N => hash(id.mul(17).add(floor(turn).mul(131)).add(n * 977));
    rain.positionNode = Fn(() => {
      // Toutes semblent venir du même point du ciel.
      const a: N = seed(1).mul(Math.PI * 2).toVar(), up: N = seed(2).mul(0.75).add(0.32).toVar();
      const from: N = vec3(a.sin().mul(up.cos()), up.sin(), a.cos().mul(up.cos())).toVar();
      const dir: N = from.sub(vec3(0.35, 0.86, -0.36)).add(vec3(0, -0.12, 0)).normalize().toVar();
      return streak((cameraPosition as N).add(from.mul(520)).add(dir.mul(k.mul(120))), dir, float(1.5).add(seed(3).mul(1.6)), float(46).add(seed(4).mul(44)));
    })() as N;
    rain.colorNode = mix(vec3(0.5, 0.75, 1), vec3(1.6, 1.7, 1.75), tail.pow(5)) as N;
    const alive: N = smoothstep(0, 0.12, k).mul(smoothstep(1, 0.55, k)).mul(smoothstep(this.rate.add(0.001), this.rate, seed(5))) as N;
    rain.opacityNode = tail.pow(2.2).mul(lean).mul(alive.toVertexStage()) as N;
    this.sparks = new THREE.InstancedMesh(quad, rain, many);

    const fall = light();
    fall.positionNode = streak(this.head, this.along, float(1.5), float(34));
    fall.colorNode = mix(vec3(0.7, 1.1, 1.6), vec3(4, 3.9, 3.6), tail.pow(4)) as N;
    fall.opacityNode = tail.pow(1.8).mul(lean) as N;
    this.comet = new THREE.Mesh(quad, fall);

    // Clarté qui monte de la pierre : on la devine de l'autre bout de l'île, la nuit seulement.
    const glow = light(), q2: N = positionGeometry, rise: N = q2.y.add(0.5);
    glow.colorNode = vec3(0.42, 0.72, 1) as N;
    glow.opacityNode = exp(q2.x.mul(q2.x).mul(-34)).mul(rise.oneMinus().pow(1.6)).mul(smoothstep(0, 0.04, rise)).mul(sin(time.mul(1.9)).mul(sin(time.mul(0.73))).mul(0.22).add(0.78)).mul(this.shine) as N;
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow);
    this.beam.scale.set(3.4, 17, 1);
    for (const m of [this.sparks, this.comet, this.beam]) {
      m.frustumCulled = false;
      m.layers.set(DETAIL);
      m.renderOrder = 2;
    }
    for (const l of this.leapers) l.object.scale.setScalar(2.1);
    this.stall = new Stall(tex, items);
    this.shy = [this.sparks, this.comet, this.beam, this.crater, this.trunk, ...this.mounds, ...Object.values(this.bodies), ...this.leapers.map((l) => l.object), ...this.stall.shy];
    for (const o of this.shy) o.visible = false;
    this.group.add(...this.shy);
  }

  /** Épave échouée devant soi, encore pleine. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): { what: WreckId; from: Happening } | null {
    const w = this.wrecks.find((o) => o.landed && o.object.visible && !this.found.has(this.key(this.ashore!, o.what)) && ahead(o, eye, forward, 2.4));
    return w ? { what: w.what, from: this.ashore! } : null;
  }

  /** Bosse découverte devant soi. */
  mark(eye: THREE.Vector3, forward: THREE.Vector3): Mark | null {
    return this.marks.find((m) => seaAt(m.x, m.z) < heightAt(m.x, m.z) + 0.05 && ahead(m, eye, forward, 2.3)) ?? null;
  }

  /** Vide une épave ; une voile s'emporte tout entière. */
  empty(what: WreckId): void {
    this.found.add(this.key(this.ashore!, what));
    if (what === 'voile') this.bodies.voile.visible = false;
  }

  dig(m: Mark): Happening {
    this.found.add(m.key);
    m.object.visible = false;
    this.marks.splice(this.marks.indexOf(m), 1);
    return this.now.maree!;
  }

  private key(h: Happening, what: string | number): string {
    return `${h.id}:${h.n}:${what}`;
  }

  update(dt: number, clock: number, days: number, eye: THREE.Vector3, forward: THREE.Vector3): void {
    const jumped = Math.abs(days - this.days) > 0.004;
    this.days = days;
    setEbb(ebbAt(days));
    if ((this.look -= dt) <= 0 || jumped) {
      this.look = 0.4;
      this.review(days);
    }
    this.drift(clock, days, eye, forward, jumped);
    this.leap(dt, days, eye);
    this.topple(days, eye, forward, jumped);
    this.shower(days, eye, jumped);
    this.stall.update(dt, clock, days, eye, forward);
  }

  /** Ce qui commence, ce qui finit. */
  private review(days: number): void {
    const live = new Set<string>();
    for (const id of EVENTS) {
      const h = id === 'natte' && !this.trade ? null : eventAt(id, days), was = this.now[id];
      if (h) live.add(`${id}:${h.n}:`);
      if (h?.n !== was?.n) {
        if (was) this.close(was);
        if (h) this.now[id] = h;
        else delete this.now[id];
        if (h) this.open(h);
      }
      const name = h && this.key(h, 'signe');
      if (h && !this.told.has(name!)) {
        this.told.add(name!);
        if (days - h.omen < 0.05) this.onOmen(id);
      }
      if (h && id === 'maree' && flowing(h, days) && !this.told.has(this.key(h, 'flot'))) {
        this.told.add(this.key(h, 'flot'));
        if (days < h.to - 0.03) this.onFlood();
      }
    }
    if (this.ashore) live.add(`echouage:${this.ashore.n}:`);
    if (this.down) live.add(`chablis:${this.down.h.n}:`);
    for (const k of this.found) if (![...live].some((p) => k.startsWith(p))) this.found.delete(k);
  }

  private open(h: Happening): void {
    if (h.id === 'maree') this.uncover(h);
    if (h.id === 'banc') {
      const x = -15 + 30 * lot(h, 3);
      this.shoal = { x, z: this.deep(x, 0.95), strong: 0 };
    }
    if (h.id === 'etoiles') this.spot = this.clearing(h);
    if (h.id === 'natte') this.spread(h);
  }

  /** Déroule la natte sur le sable sec, à l'écart des arbres et des ouvrages. */
  private spread(h: Happening): void {
    const { seed, era, far } = this.trade!;
    for (let t = 0; t < 40; t++) {
      const x = -17 + 34 * lot(h, 90 + t);
      let z = shoreZ(x);
      for (let i = 0; i < 80 && heightAt(x, z) < 0.95; i++) z -= 0.25;
      if (heightAt(x, z) < 0.6 || slopeAt(x, z) > 0.35 || !this.free(x, z, 1.1)) continue;
      this.camp.bare('natte', [{ x, z, radius: 1.5 }]);
      return this.stall.open(h, [x, z], stall(h, seed, era, far).map((g, i) => (this.found.has(this.key(h, i)) ? null : g)));
    }
  }
  /** Ombre de contact sous la natte. */
  *feet(): Generator<{ x: number; z: number; w: number; d: number; yaw: number }> {
    if (this.stall.place) yield { ...this.stall.place, w: 1, d: 0.6, yaw: 0 };
  }
  /** Un échange s'est fait. */
  traded(i: number): void {
    this.found.add(this.key(this.stall.current!, i));
    this.stall.take(i);
  }

  private close(h: Happening): void {
    if (h.id === 'banc') this.shoal = null;
    if (h.id === 'maree') {
      for (const m of this.marks) m.object.visible = false;
      this.marks = [];
      for (const p of this.items.pickups.filter((o) => o.tag?.startsWith('maree:'))) this.items.collect(p);
      this.onHigh();
    }
  }

  /** Où, en descendant la plage à cette abscisse, le fond passe sous `depth`. */
  private deep(x: number, depth: number): number {
    let z = shoreZ(x) - 6;
    for (let i = 0; i < 180 && heightAt(x, z) > -depth; i++) z += 0.25;
    return z;
  }
  private free(x: number, z: number, wide: number): boolean {
    return this.items.groundAt(x, z) < heightAt(x, z) + 0.06 && !this.forest.near(x, z, wide) && !this.camp.closed(x, z, wide) && Math.hypot(x - SLAB.x, z - SLAB.z) > (isle.id === 'grande' ? 4 : 0);
  }

  private uncover(h: Happening): void {
    const rand = rng(h.n * 7 + 3), taken: [number, number][] = [];
    const place = (low: number, high: number, apart: number): [number, number] | null => {
      for (let i = 0; i < 40; i++) {
        const x = (rand() - 0.5) * 40, z = this.deep(x, low + rand() * (high - low));
        if (!this.free(x, z, 0.4) || heightAt(x, z) < -EBB + 0.12 || taken.some(([a, b]) => Math.hypot(a - x, b - z) < apart)) continue;
        taken.push([x, z]);
        return [x, z];
      }
      return null;
    };
    for (let i = 0; i < HOLES; i++) {
      const at = place(0.45, 0.95, 3.5), key = this.key(h, `trou${i}`);
      if (!at || this.found.has(key)) continue;
      const o = this.mounds[i];
      this.lay(o, ...at, rand() * 6.28);
      o.visible = true;
      this.marks.push({ key, rank: i, object: o, x: at[0], z: at[1] });
    }
    for (let i = 0; i < CLAMS; i++) {
      const at = place(0.35, 1, 1.4), tag = this.key(h, `palourde${i}`);
      if (at && !this.found.has(tag)) this.items.drop(BASES.palourde, ...at).tag = tag;
    }
  }

  /** Couché sur la pente. */
  private lay(o: THREE.Object3D, x: number, z: number, yaw: number): void {
    const e = 0.4, n = NORMAL.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
    o.position.set(x, heightAt(x, z), z);
    o.quaternion.setFromUnitVectors(UP, n).multiply(TURN.setFromAxisAngle(UP, yaw));
  }

  /** Les épaves dérivent, touchent terre, puis la mer les reprend quand on a le dos tourné. */
  private drift(clock: number, days: number, eye: THREE.Vector3, forward: THREE.Vector3, jumped: boolean): void {
    const h = this.now.echouage ?? null;
    if (this.ashore && this.ashore.n !== h?.n) {
      for (const w of [...this.wrecks]) {
        const x = w.x - eye.x, z = w.z - eye.z, d = Math.hypot(x, z);
        if (!jumped && w.object.visible && (d < 9 || (d < 45 && x * forward.x + z * forward.z > 0))) continue;
        w.object.visible = false;
        this.wrecks.splice(this.wrecks.indexOf(w), 1);
      }
      if (this.wrecks.length) return;
      this.ashore = null;
      this.harden();
    }
    if (!h) return;
    if (!this.ashore) {
      this.ashore = h;
      const spots: number[] = [];
      for (const [i, what] of (['caisse', 'tonneau', 'voile'] as const).entries()) for (let t = 0; t < 30; t++) {
        const x = -21 + 42 * lot(h, 5 + i * 31 + t), z = this.deep(x, what === 'voile' ? -0.22 : -0.34);
        if (spots.some((s) => Math.abs(s - x) < 5) || TAKEN.some((s) => Math.abs(s - x) < 2.3) || !this.free(x, z, 0.7)) continue;
        spots.push(x);
        this.wrecks.push({ what, object: this.bodies[what], x, z, yaw: lot(h, 60 + i) * 6.28, side: (lot(h, 70 + i) - 0.5) * 14, landed: false });
        this.bodies[what].visible = what !== 'voile' || !this.found.has(this.key(h, what));
        break;
      }
    }
    const k = Math.min(1, Math.max(0, (days - h.omen) / (h.from - h.omen)));
    for (const [i, w] of this.wrecks.entries()) {
      if (w.landed) continue;
      if (k >= 1) {
        w.landed = true;
        this.lay(w.object, w.x, w.z, w.yaw);
        w.object.position.y -= w.what === 'voile' ? 0 : 0.07;
        this.harden();
        continue;
      }
      const x = w.x + w.side * (1 - k), z = w.z + OFFING * (1 - k), bed = heightAt(x, z), sea = seaAt(x, z);
      // Loin de l'œil, la houle exacte ne se voit pas.
      const rock = Math.min(1, Math.max(0, sea - bed) / 0.5), swell = 0.16 * Math.sin(clock * 0.9 + i * 2 + x * 0.2);
      w.object.position.set(x, Math.max(bed - 0.05, sea - 0.2 + swell * rock), z);
      w.object.rotation.set(0.16 * rock * Math.sin(clock * 0.8 + i), w.yaw + 0.5 * (1 - k) * Math.sin(clock * 0.11 + i * 3), 0.13 * rock * Math.sin(clock * 0.67 + i * 2));
    }
  }

  /** Le vent couche un arbre là où l'on n'est pas ; débité ou recouvert, il s'en va quand on a le dos tourné. */
  private topple(days: number, eye: THREE.Vector3, forward: THREE.Vector3, jumped: boolean): void {
    const h = this.now.chablis ?? null, seen = (x: number, z: number, near: number) => {
      const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
      return !jumped && (d < near || (d < 45 && dx * forward.x + dz * forward.z > 0));
    };
    const { down } = this;
    if (down && down.h.n !== h?.n && !seen(down.x, down.z, 9)) {
      this.trunk.visible = false;
      this.down = null;
      for (const p of this.items.pickups.filter((o) => o.tag?.startsWith('chablis:'))) this.items.collect(p);
      this.harden();
    }
    if (!h || this.down || days < h.from) return;
    const at = this.lair(h, (x, z) => seen(x, z, 12));
    if (!at) return;
    this.down = { h, ...at };
    if (this.cuts() < LOGS) {
      this.lay(this.trunk, at.x, at.z, at.yaw);
      this.trunk.position.y -= 0.12 * GIANT;
      this.trunk.visible = true;
    }
    STREWN.forEach((id, i) => {
      const tag = this.key(h, `branche${i}`), a = lot(h, 200 + i) * 6.283, r = 1.3 + 1.6 * lot(h, 220 + i), x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
      if (!this.found.has(tag) && this.free(x, z, 0.2)) this.items.drop(BASES[id], x, z).tag = tag;
    });
    this.harden();
  }
  /** Sous les arbres, là où cinq mètres de tronc tiennent sans rien écraser. */
  private lair(h: Happening, seen: (x: number, z: number) => boolean): { x: number; z: number; yaw: number } | null {
    const wide = isle.id === 'grande' ? 95 : isle.far ? isle.far.radius * 0.8 : 46;
    for (let i = 0; i < 260; i++) {
      const a = lot(h, 300 + i * 3) * 6.283, r = Math.sqrt(lot(h, 301 + i * 3)) * wide, x = Math.sin(a) * r, z = Math.cos(a) * r, y = heightAt(x, z);
      if (y < 1 || slopeAt(x, z) > 0.34 || jungle(x, z, y) < (i < 170 ? 0.35 : 0.05) || seen(x, z) || this.camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      if (isle.id === 'grande' && (Math.hypot(x - HEARTH.x, z - HEARTH.z) < 9 || Math.hypot(x - RUINS.x, z - RUINS.z) < 13)) continue;
      const yaw = lot(h, 302 + i * 3) * 6.283;
      if ([-2, -1, 0, 1, 2].every((k) => this.free(x + Math.cos(yaw) * k * GIANT, z - Math.sin(yaw) * k * GIANT, 0.6))) return { x, z, yaw };
    }
    return null;
  }
  private cuts(): number {
    return this.down ? Array.from({ length: LOGS }, (_, i) => this.found.has(this.key(this.down!.h, `coup${i}`))).filter(Boolean).length : LOGS;
  }
  /** Le tronc couché devant soi, et ce qu'il en reste. */
  fallen(eye: THREE.Vector3, forward: THREE.Vector3): { x: number; z: number; left: number } | null {
    const d = this.down;
    if (!d || !this.trunk.visible) return null;
    const c = Math.cos(d.yaw), s = Math.sin(d.yaw), t = Math.min(2, Math.max(-2, ((eye.x - d.x) * c - (eye.z - d.z) * s) / GIANT)) * GIANT, at = { x: d.x + c * t, z: d.z - s * t };
    return ahead(at, eye, forward, 2.1) ? { ...at, left: LOGS - this.cuts() } : null;
  }
  /** Un morceau de moins ; au dernier, il ne reste que des copeaux. */
  split(): void {
    const n = this.cuts();
    this.found.add(this.key(this.down!.h, `coup${n}`));
    if (n + 1 < LOGS) return;
    this.trunk.visible = false;
    this.harden();
  }

  /** Ce que ni le joueur ni un objet lancé ne traverse. */
  private harden(): void {
    const { asides } = this.camp;
    for (const s of this.shells.splice(0)) asides.splice(asides.indexOf(s), 1);
    for (const w of this.wrecks) {
      if (!w.landed || w.what === 'voile') continue;
      const y = heightAt(w.x, w.z) - 0.05, s = w.what === 'caisse' ? board([0, 0, 0], [0, 0.6, 0], [1, 0, 0], 0.9, 0.6) : rod([-0.3, 0.22, 0], [0.3, 0.22, 0], 0.3);
      const shell = { x: w.x, z: w.z, solids: [moved(s, w.x, y, w.z, w.yaw)] };
      asides.push(shell);
      this.shells.push(shell);
    }
    if (!this.down || !this.trunk.visible) return;
    const { x, z, yaw } = this.down, c = Math.cos(yaw) * 1.8 * GIANT, k = Math.sin(yaw) * 1.8 * GIANT, r = 0.36 * GIANT;
    const shell = { x, z, solids: [rod([x - c, heightAt(x - c, z + k) + r * 0.7, z + k], [x + c, heightAt(x + c, z - k) + r * 0.7, z - k], r)] };
    asides.push(shell);
    this.shells.push(shell);
  }
  private readonly shells: Camp['asides'] = [];

  /** Le banc : des poissons sautent, l'eau crépite. */
  private leap(dt: number, days: number, eye: THREE.Vector3): void {
    const h = this.now.banc, s = this.shoal, near = !!s && Math.hypot(s.x - eye.x, s.z - eye.z) < 60;
    if (h && s) s.strong = Math.max(0, Math.min(1, (days - h.from) / 0.006 + 0.15, (h.to - days) / 0.008));
    for (const l of this.leapers) {
      if (!h || !s || !near || s.strong < 0.1) {
        l.object.visible = false;
        continue;
      }
      l.t += dt / 0.75;
      if (l.t > 1) {
        const a = Math.random() * 6.28, r = Math.random() * 2.8;
        Object.assign(l, { t: -Math.random() * (2.4 - 1.8 * s.strong), x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r, yaw: Math.random() * 6.28, high: 0.5 + Math.random() * 0.7 });
        this.splash(l.x, l.z, 9);
      }
      l.object.visible = l.t > 0;
      if (l.t <= 0) continue;
      const go = (l.t - 0.5) * 0.9;
      l.object.position.set(l.x + Math.cos(l.yaw) * go, this.sea(l.x, l.z) - 0.1 + l.high * 4 * l.t * (1 - l.t), l.z - Math.sin(l.yaw) * go);
      l.object.rotation.set(0, l.yaw, 1.1 * (1 - 2 * l.t), 'YXZ');
      l.object.children[0].rotation.x = UPRIGHT;
    }
    if (s && near && Math.random() < dt * 14 * s.strong) this.splash(s.x + (Math.random() - 0.5) * 6, s.z + (Math.random() - 0.5) * 6, 7);
  }
  private splash(x: number, z: number, n: number): void {
    this.effects.particles.burst('embrun', new THREE.Vector3(x, this.sea(x, z) + 0.05, z), n);
  }

  /** Un sol dégagé où la pierre peut tomber, toujours le même pour une même nuit. */
  private clearing(h: Happening): [number, number] | null {
    const wide = isle.id === 'grande' ? 95 : isle.far ? isle.far.radius * 0.8 : 46;
    for (let i = 0; i < 160; i++) {
      const a = lot(h, 100 + i * 2) * 6.283, r = Math.sqrt(lot(h, 101 + i * 2)) * wide, x = Math.sin(a) * r, z = Math.cos(a) * r, y = heightAt(x, z);
      if (y < 0.9 || y > 9 || slopeAt(x, z) > 0.3 || jungle(x, z, y) > 0.15 || this.camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < 5) || !this.free(x, z, 1.2)) continue;
      if (isle.id === 'grande' && (Math.hypot(x - HEARTH.x, z - HEARTH.z) < 9 || Math.hypot(x - RUINS.x, z - RUINS.z) < 13)) continue;
      return [x, z];
    }
    return null;
  }

  private shower(days: number, eye: THREE.Vector3, jumped: boolean): void {
    this.rate.value = showerAt(days);
    this.sparks.visible = this.rate.value > 0.01;
    const h = this.now.etoiles, at = this.spot, hit = h ? landing(h) : 0, left = h ? (hit - days) * DAY : 1e9, tag = h && this.key(h, 'pierre');
    const falling = !!h && !!at && left > 0 && left < DROP && !jumped;
    this.comet.visible = falling;
    if (falling && at) {
      const k = left / DROP, ground = heightAt(...at);
      this.along.value.set(0.5, -0.82, 0.28).normalize();
      this.head.value.set(at[0], ground, at[1]).addScaledVector(this.along.value, -190 * k);
    }
    if (h && at && tag && left <= 0 && !this.star && !this.found.has(tag)) {
      this.star = this.items.drop(BASES.etoile, ...at);
      this.star.tag = tag;
      this.lay(this.crater, ...at, 1);
      this.crater.visible = true;
      if (!jumped && left > -2) {
        const p = this.star.home.clone();
        p.y += 0.3;
        this.effects.particles.burst('motte', p, 26);
        this.effects.particles.burst('etincelle', p, 24);
        this.effects.particles.burst('fumee', p, 6);
        this.onFall(...at);
      }
    }
    const { star } = this;
    if (star && !this.items.pickups.includes(star)) {
      // Ramassée : la clarté s'en va avec elle.
      this.star = null;
      this.lit = false;
    } else if (star && (!h || star.tag !== tag) && star.home.distanceTo(eye) > 14) {
      this.effects.unglow(star.object);
      this.items.collect(star);
      this.star = null;
      this.crater.visible = false;
    }
    if (!this.star && !h) this.crater.visible = false;
    // Une lampe n'est prise à la réserve que lorsqu'elle se verrait.
    const close = !!this.star && this.star.home.distanceTo(eye) < 32;
    if (this.star && close !== this.lit) {
      if (close) this.effects.glow(this.star.object, 0x9fd0ff, 9, Infinity, 0.1);
      else this.effects.unglow(this.star.object);
      this.lit = close;
    }
    this.beam.visible = !!this.star;
    if (this.star) {
      this.beam.position.copy(this.star.home).y += 8.3;
      this.beam.rotation.y = Math.atan2(eye.x - this.star.home.x, eye.z - this.star.home.z);
      this.shine.value = 0.3 * NIGHT(days);
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0), NORMAL = new THREE.Vector3(), TURN = new THREE.Quaternion();
/** 1 la nuit, presque rien le jour. */
const NIGHT = (days: number): number => {
  const t = days % 1, dusk = Math.min(1, Math.max(0, (t - 0.68) / 0.06)), dawn = Math.min(1, Math.max(0, (0.06 - t) / 0.05));
  return 0.12 + 0.88 * Math.max(dusk, dawn);
};

function ahead(o: { x: number; z: number }, eye: THREE.Vector3, forward: THREE.Vector3, reach: number): boolean {
  const x = o.x - eye.x, z = o.z - eye.z, d = Math.hypot(x, z);
  return d < reach && (d < 0.7 || (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z) || 1) > 0.6);
}
