import type * as THREE from 'three/webgpu';
import { assemble } from '../craft/assemble';
import { bake } from '../craft/kiln';
import { BASES, type Matter } from '../craft/matter';
import { kindOf, shelterBeds, shelterState, SIDES } from '../craft/shelter';
import { isDread, isGift, type Sign } from '../survival/meeting';
import { visitAt } from '../survival/ties';
import { COSY, GUESTS, HAMLET, Hamlet, comforts, isShe, REACH, stores, type Guest, type Piece, type Site, type Village } from '../survival/village';
import type { Camp, Structure } from './camp';
import type { Chore, Step } from './agenda';
import { Company, type Anyone, type Mind, type Solid, type Visitor } from './company';
import type { Folk } from './folk';
import type { Items } from './items';
import type { Person } from './people';
import { JETTY } from './steading';
import { PEN } from './homestead';
import { heightAt, slopeAt } from './terrain';
import { between, dice, hello } from './whims';

/**
 * Ceux qui se sont installés chez toi, mis en scène : arriver à pied, tenir son poste, revenir au feu le soir.
 * Les règles (qui vient, ce que chacun produit) sont dans `survival/village.ts`.
 */
type Spot = { x: number; z: number; yaw: number };
/** Au-delà, personne n'est dessiné ni animé. */
const FAR = 62;
/** Un coup reçu : le temps qu'il faut pour revenir, en secondes. */
const HURT = 80;

/** Ce que le jeu doit savoir. */
export type Word = 'voisin' | 'bourg' | 'village' | 'vient' | 'feu' | 'maison' | 'foule' | 'pose';
export interface Answer { text: string; taken: boolean }

export class Settlers extends Company<Anyone> {
  readonly rules: Hamlet;
  private site: Site | null = null;
  private heart: Structure | null = null;
  private around: Structure[] = [];
  private look = 0;
  private fresh = true;
  private summoned = false;
  private sulk = 0;
  /** Ce que le joueur vient de bâtir : on viendra voir. */
  private novel: { s: Structure; until: number } | null = null;
  private standing: Set<Structure> | null = null;
  /** Ceux du foyer, avec qui l'on se rend visite. */
  friends: Folk | null = null;
  /** La natte des gens du large, quand il y en a une. */
  mat: () => { x: number; z: number } | null = () => null;
  onWord: (w: Word, at?: { x: number; z: number }) => void = () => {};

  /** `summon` charge les personnes, seulement quand un village commence. */
  constructor(items: Items, solid: Solid, private readonly camp: Camp, private readonly summon: (who: readonly Guest[]) => Promise<Person<Anyone>[]>, village: Village | undefined, days: number) {
    super(items, solid);
    this.rules = new Hamlet(village, days);
    // La rampe descend sur un sable parfois mouillé : on y passe quand même.
    this.planks = (x, z) => camp.deckAt(x, z, 0.1) !== null || camp.landing(x, z);
  }

  /** Un grenier est debout : ceux qui pourraient venir se chargent. */
  async prepare(): Promise<void> {
    if (this.summoned || !this.camp.built.some((s) => s.matter.plan === 'grenier')) return;
    this.summoned = true;
    await this.fetch(GUESTS.slice(0, HAMLET));
  }
  /** Les suivants ne se chargent que lorsque le village vit déjà. */
  private more = false;
  private async fetch(who: readonly Guest[]): Promise<void> {
    const came = await this.summon(who);
    this.crew = [...this.crew, ...came];
    for (const p of came) this.hide(this.join(p));
  }

  private crew: Person<Anyone>[] = [];
  /** Ceux du village, où qu'ils soient. */
  get guests(): Person<Anyone>[] {
    return this.crew;
  }

  /** Relève les ouvrages autour du grenier. */
  private survey(friend: boolean): void {
    const { built } = this.camp;
    this.heart = built.find((s) => s.matter.plan === 'grenier') ?? null;
    const near = (this.around = this.heart ? built.filter((s) => Math.hypot(s.x - this.heart!.x, s.z - this.heart!.z) < REACH) : []);
    const of = (plan: Matter['plan']) => near.find((s) => s.matter.plan === plan);
    this.site = {
      beds: bedsOf(near),
      store: this.heart?.stash ?? null, bench: of('atelier')?.stash ?? null, jetty: !!of('ponton'), well: !!of('puits') || near.some((s) => (s.matter.plan === 'citerne' || s.matter.plan === 'conduite') && this.camp.wet(s)),
      plots: near.filter((s) => s.matter.plan === 'parcelle'), friend, fire: !!of('foyer') || !!of('four'), lamp: !!of('reverbere'),
      herds: near.flatMap((s) => (s.herd ? [s.herd] : [])), piped: near.some((s) => s.crop && this.camp.irrigated(s)),
      kiln: !!of('four'), smoke: !!of('fumoir'), pen: !!of('enclos'),
      yard: (short) => this.yard(short), lay: (m) => this.lay(m),
      mend: (panel) => {
        const s = near.find((c) => kindOf(c.matter) === 'cabane' && shelterState(c.matter, c.parts ?? []).walls < SIDES.cabane);
        if (s) this.camp.fit(s, panel);
        return !!s;
      },
    };
    // Un ouvrage neuf attire l'œil : quelqu'un passera le voir.
    const fresh = this.standing && near.find((s) => !this.standing!.has(s) && s.matter.plan !== 'parcelle');
    if (fresh) this.novel = { s: fresh, until: this.time + 120 };
    this.standing = new Set(near);
    this.tread(near);
  }

  /** La maison commencée, s'il y en a une, et la pièce qu'elle attend. */
  private works(): { s: Structure; next: Piece } | null {
    for (const s of this.around) {
      if (kindOf(s.matter) !== 'cabane') continue;
      const t = shelterState(s.matter, s.parts ?? []), next = !t.roof ? 'toit' : t.walls < SIDES.cabane ? 'mur' : t.bed ? null : 'litiere';
      if (next) return { s, next };
    }
    return null;
  }
  private yard(short: boolean): Piece | null {
    return this.works()?.next ?? (short && this.lot() ? 'ossature' : null) ?? this.finish()?.next ?? null;
  }
  /** Les lits d'abord ; ensuite une porte, et de la terre sur les claies. */
  private finish(): { s: Structure; next: Piece } | null {
    for (const s of this.around) {
      if (kindOf(s.matter) !== 'cabane') continue;
      const t = shelterState(s.matter, s.parts ?? []);
      if (t.whole && (!t.door || t.closed < 1)) return { s, next: t.door ? 'torchis' : 'porte' };
    }
    return null;
  }
  /** Le charpentier pose sa pièce. Une carcasse ne se dresse pas sous tes yeux d'un seul coup. */
  private lay(m: Matter): boolean {
    const on = m.plan === 'ossature' ? null : (this.works() ?? this.finish())?.s, fresh = !!this.works();
    if (on) {
      const old = this.camp.fit(on, m);
      if (old) this.site?.bench?.add(old);
      this.onWord('pose', on);
      // Compté tout de suite : loin de l'île, plusieurs jours se jouent d'un trait.
      if (this.site) this.site.beds = bedsOf(this.around);
      if (fresh && !this.works()) this.onWord('maison', on);
      return true;
    }
    const at = this.lot(), v = this.view;
    if (!at || (v && Math.hypot(at.x - v.eye.x, at.z - v.eye.z) < 30 && (Math.hypot(at.x - v.eye.x, at.z - v.eye.z) < 5 || this.seen(v, at.x, at.z)))) return false;
    const s: Structure = { matter: m, ...at };
    this.camp.place(s);
    this.around.push(s);
    this.onWord('pose', s);
    return true;
  }

  /** Où bâtir : un sol plat et libre près du grenier, l'entrée tournée vers lui. Retenu tant que rien ne bouge autour. */
  private plot: { key: number; at: Spot | null } = { key: -1, at: null };
  private lot(): Spot | null {
    const { built } = this.camp;
    const key = built.reduce((n, s) => n + (s.frame ? s.frame.age : 0), built.length);
    if (this.plot.key === key) return this.plot.at;
    this.plot = { key, at: null };
    const { x: hx, z: hz } = this.heart!;
    for (let i = 0; i < 170; i++) {
      const a = i * 2.39996 + 0.7, r = 7 + i * 0.17, x = hx + Math.sin(a) * r, z = hz + Math.cos(a) * r, h = heightAt(x, z);
      if (h < 1.3 || slopeAt(x, z) > 0.3 || built.some((s) => Math.hypot(s.x - x, s.z - z) < (kindOf(s.matter) ? 4.6 : s.matter.plan === 'enclos' ? 5 : 3.6))) continue;
      const ring = Array.from({ length: 16 }, (_, k): [number, number] => [x + Math.sin(k * 0.785) * (k < 8 ? 1 : 2.1), z + Math.cos(k * 0.785) * (k < 8 ? 1 : 2.1)]);
      if (this.closed(x, z, 0.4) || ring.some(([px, pz]) => Math.abs(heightAt(px, pz) - h) > 0.45 || this.closed(px, pz, 0.2))) continue;
      this.plot.at = { x, z, yaw: Math.atan2(hx - x, hz - z) };
      break;
    }
    return this.plot.at;
  }

  /** À force d'aller et venir, l'herbe s'use entre le grenier et chaque porte. */
  private trodden = '';
  private tread(near: Structure[]): void {
    const doors = this.rules.folk.length ? near.filter((s) => s !== this.heart && (kindOf(s.matter) || ['atelier', 'puits', 'four', 'foyer', 'enclos', 'ponton', 'fumoir'].includes(s.matter.plan ?? ''))) : [];
    const key = doors.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join();
    if (key === this.trodden) return;
    this.trodden = key;
    const { x, z } = this.heart ?? { x: 0, z: 0 };
    this.camp.bare('sentiers', doors.flatMap((s) => {
      const d = Math.hypot(s.x - x, s.z - z), n = Math.floor(d / 0.8);
      return Array.from({ length: Math.max(0, n - 1) }, (_, i) => {
        // Un sentier n'est jamais tout droit.
        const t = (i + 1) / n, off = Math.sin(t * Math.PI) * Math.sin(s.x * 3.1 + s.z) * Math.min(1.1, d * 0.09);
        return { x: x + (s.x - x) * t + ((s.z - z) / d) * off, z: z + (s.z - z) * t - ((s.x - x) / d) * off, radius: 0.55 };
      });
    }));
  }

  update(dt: number, v: Visitor, days: number, friend: boolean): void {
    this.time += dt;
    this.eye.copy(v.eye);
    this.view = v;
    if ((this.look -= dt) <= 0) {
      this.look = 1;
      void this.prepare();
      this.survey(friend);
      if (!this.heart) {
        // Plus de grenier : chacun rentre chez soi.
        this.minds.forEach((m) => this.hide(m));
        return this.exchange(v, -1);
      }
      // Au retour d'une traversée, des jours ont passé sans toi.
      this.rules.advance(this.site!, days, !this.fresh || this.rules.late(days) < 1);
      this.fresh = false;
      if (!this.more && this.rules.folk.length >= HAMLET && this.crew.length) {
        this.more = true;
        void this.fetch(GUESTS.slice(HAMLET));
      }
      if (this.rules.folk.length && comforts(this.site!, days).length >= COSY) this.onWord('bourg');
      this.invite(v, days);
    }
    if (!this.heart) return;
    this.wet = v.rain ?? 0;
    this.turnDay(v.night);
    const away = Math.hypot(v.eye.x - this.heart.x, v.eye.z - this.heart.z) > FAR;
    for (const m of this.minds) if (away || (!m.visit && !this.rules.has(m.person.who as Guest))) this.hide(m);
    else this.dwell(m, v);
    this.animate(dt, v);
    this.exchange(v, days);
  }
  private wet = 0;

  /** Les allées et venues entre le village et le foyer. Loin des yeux, elles se font sans marcher. */
  private exchange(v: Visitor, days: number): void {
    const { friends } = this;
    if (!friends?.present) return;
    const visit = this.site?.friend && friends.welcome ? visitAt(days, this.rules.folk) : null;
    for (const host of [this, friends]) for (const m of host.visitors) {
      if (visit?.who === m.person.who) continue;
      if (host.leave(m, v, null)) host.move(m, host === this ? friends : this, null);
    }
    if (!visit) return;
    const [from, to] = visit.to === 'village' ? [friends, this] : [this, friends], m = from.here(visit.who);
    if (m && from.leave(m, v, visit.gift)) from.move(m, to, visit);
  }


  /** Le prochain, s'il a une raison de venir : il arrive à pied, d'où l'on ne regarde pas. */
  private invite(v: Visitor, days: number): void {
    const who = this.rules.caller(this.site!, days), m = who && this.mind(who);
    if (!m) return;
    if (Math.hypot(v.eye.x - this.heart!.x, v.eye.z - this.heart!.z) < FAR) {
      const from = this.edge(v);
      if (!from) return;
      this.enter(m, from);
      m.person.pace = 0.95;
      m.chore = begun(task('arrivee', { ouvrage: 0.2 }, { ...this.porch(1), long: 14 }));
      this.onWord('vient', { x: from[0], z: from[1] });
    }
    this.rules.settle(who, days);
  }

  private enter(m: Mind<Anyone>, [x, z]: [number, number]): void {
    m.person.stand(x, z, Math.atan2(this.heart!.x - x, this.heart!.z - z));
    m.person.group.visible = true;
  }

  /** Une lisière cachée, d'où l'on peut marcher jusqu'au grenier. */
  protected gate(v: Visitor): [number, number] | null {
    return this.edge(v, dice.roll() * 3);
  }
  protected pole(): Matter {
    return ROD_ITEM();
  }
  /** Une lisière trouvée d'avance, et si l'on en cherche une. */
  private door: [number, number] | null = null;
  private scouting = false;
  private view: Visitor | null = null;
  private edge(v: Visitor, rank = 0): [number, number] | null {
    const { door } = this, fit = (q: [number, number]) => !this.seen(this.view ?? v, ...q) && Math.hypot(q[0] - this.eye.x, q[1] - this.eye.z) > 14;
    this.view = v;
    this.door = null;
    if (door && fit(door)) return door;
    if (this.scouting || !this.heart) return null;
    this.scouting = true;
    // Vérifier qu'on en vient à pied demande un vrai chemin : on y met plusieurs images.
    const scout = function* (this: Settlers): Generator<void, void> {
      for (let i = 0; i < 40 && this.heart; i++) {
        const { x, z } = this.heart, a = i * 2.4 + this.time + rank * 2.1, r = 18 + (i % 5) * 4, q: [number, number] = [x + Math.sin(a) * r, z + Math.cos(a) * r], p = this.porch(1);
        if (this.closed(...q) || !fit(q) || !(yield* this.path(...q, p.x, p.z, 900))) continue;
        this.door = q;
        break;
      }
      this.scouting = false;
    };
    this.ponder(scout.call(this));
    return null;
  }

  /** Devant le grenier, décalé pour ne pas gêner l'échelle. */
  private porch(rank: number): Spot {
    const s = this.heart!;
    for (const [a, b] of [[(rank - 1) * 1.1 || 0.9, 2], [1.9, 0.3], [-1.9, 0.3], [0.4, 2.8]]) {
      const [x, z] = this.camp.from(s, a, b);
      if (!this.closed(x, z)) return { x, z, yaw: Math.atan2(s.x - x, s.z - z) };
    }
    return { x: s.x, z: s.z + 3, yaw: 0 };
  }

  /** Le feu du village, s'il y en a un ; à défaut, le pied du grenier. */
  private home(who: Anyone): Spot {
    const rank = Math.max(0, GUESTS.indexOf(who as Guest)), fire = this.around.find((s) => s.matter.plan === 'foyer');
    if (fire) for (let k = 0; k < 8; k++) {
      const a = rank * 1.5 + k * 0.8 + 0.4 + (rank || GUESTS[0] === who ? 0 : 3), [x, z] = this.camp.from(fire, Math.sin(a) * 1.25, Math.cos(a) * 1.25);
      if (!this.closed(x, z) && !this.taken(x, z)) return { x, z, yaw: Math.atan2(fire.x - x, fire.z - z) };
    }
    return this.porch(rank);
  }

  /** Tout ce qui peut l'occuper : son métier, ce que tu viens de bâtir, le large, un repas, les autres. */
  private chores(m: Mind<Anyone>, night: boolean): Chore[] {
    const { who } = m.person, fire = this.home(who), chat: Chore = { id: 'causer', eases: { compagnie: 0.85 }, steps: [] };
    if (night) return [{ ...task('veillee', { fatigue: 0.5, faim: 0.2, ouvrage: 0.6 }, { ...fire, long: 45, squat: dice.roll() < 0.7 ? 1 : 0, acts: dice.roll() < 0.4 ? ['chauffe'] : undefined }), pull: 1.4 }, chat];
    const all: Chore[] = [chat], dry = this.wet > 0.35 ? 0.35 : 1, of = (plan: Matter['plan']) => this.around.filter((s) => s.matter.plan === plan), heart = this.heart!;
    const by = (s: Structure, a: number, b: number): Spot | null => {
      const [x, z] = this.camp.from(s, a, b);
      return this.closed(x, z) || this.taken(x, z, m) ? null : { x, z, yaw: Math.atan2(s.x - x, s.z - z) };
    };
    const add = (id: string, eases: Chore['eases'], pull: number, ...steps: ([Spot | null | undefined, Omit<Step, keyof Spot>])[]) => {
      if (steps.every(([s]) => s)) all.push({ ...task(id, eases, ...steps.map(([s, more]) => ({ ...s!, ...more }))), pull });
    };
    const store = this.porch(1), any = <T>(list: T[]): T | undefined => list[Math.floor(dice.roll() * list.length)];
    if (who === 'passeur') {
      const s = of('ponton')[0];
      if (s) {
        const far = dice.roll() < 0.6, [x, z] = this.camp.from(s, far ? 0.12 : -0.2, JETTY.long - (far ? 0.5 : 1.3));
        add('peche', { ouvrage: 0.9 }, dry * 1.2, [{ x, z, yaw: s.yaw + (far ? 0 : -1.2) }, { long: 60, rod: true, take: BASES.poisson }], [store, { long: 5, acts: ['ramasser'], take: null }]);
        add('amarres', { ouvrage: 0.7 }, 1, [{ x, z, yaw: s.yaw }, { long: 18, squat: 1, acts: ['noue'] }]);
      }
      const mat = this.mat(), spot = mat && Math.hypot(mat.x - heart.x, mat.z - heart.z) < REACH ? this.beside(mat.x, mat.z, 1.5) : null;
      if (spot) add('large', { curiosite: 1, compagnie: 0.4 }, 2.2, [spot, { long: 14, squat: 1, acts: ['tete', 'pince'] }], [{ ...spot, yaw: 0 }, { long: 8, acts: ['salut', 'designe', 'oui'] }]);
    } else if (who === 'semeuse') {
      const plot = any(of('parcelle')), well = of('puits')[0] ?? of('citerne')[0], pen = this.around.find((s) => s.herd), bed = plot && (by(plot, 0.45, 1.1) ?? by(plot, -0.5, -1.1));
      add('terre', { ouvrage: 0.8 }, dry * 1.1, [bed, { long: 26, squat: 0.6, acts: ['ramasser', 'petrit'] }]);
      if (pen) add('betes', { ouvrage: 0.8, compagnie: 0.4 }, dry * 1.3, [store, { long: 4, acts: ['ramasser'], take: BASES.epis }], [this.beside(pen.x, pen.z, PEN.r + 0.45), { long: 16, acts: ['tendre', 'ramasser', 'hanches'], take: null }]);
      if (well) add('eau', { ouvrage: 0.9 }, dry * 1.15, [by(well, 0, 1.15), { long: 9, acts: ['noue'], take: POT() }], [bed, { long: 9, acts: ['ramasser'], take: null }]);
      add('recolte', { ouvrage: 0.9 }, 1, [bed, { long: 14, acts: ['ramasser'], take: BASES.igname }], [store, { long: 5, acts: ['ramasser'], take: null }]);
    } else if (who === 'charpentier') {
      const bench = of('atelier')[0], at = bench && (by(bench, 0.35, 0.86) ?? by(bench, -0.45, 0.86));
      add('etabli', { ouvrage: 0.8 }, 1.1, [at, { long: 28, acts: ['tranche', 'noue', 'pince'] }]);
      const wood = this.corner(heart.x, heart.z, 9, 18, (x, z) => !this.taken(x, z, m)), house = any(this.around.filter((s) => kindOf(s.matter)));
      add('bois', { ouvrage: 0.9 }, dry, [wood && { ...wood, yaw: Math.atan2(wood.x - heart.x, wood.z - heart.z) }, { long: 9, acts: ['tranche', 'ramasser'], take: BASES.bois }], [at, { long: 12, acts: ['tranche'], take: null }]);
      const raw = (this.works() ?? this.finish())?.s;
      if (raw) add('chantier', { ouvrage: 1 }, dry * 1.5, [at, { long: 6, acts: ['ramasser'], take: BASES.bois }], [this.beside(raw.x, raw.z, 2.1), { long: 24, acts: ['tranche', 'dresse', 'noue'], take: null }]);
      if (house) add('toits', { ouvrage: 0.85 }, 0.9, [this.beside(house.x, house.z, 1.9), { long: 18, acts: ['tranche', 'dresse', 'visiere'] }]);
    }
    if (who === 'potiere') {
      const s = of('four')[0], at = s && (by(s, 0.35, 1.35) ?? by(s, -0.45, 1.35) ?? this.beside(s.x, s.z, 1.5));
      add('terre', { ouvrage: 0.85, compagnie: 0.1 }, 1.4, [at, { long: 30, squat: 1, acts: ['petrit', 'essuie', 'pince'] }]);
      add('fournee', { ouvrage: 0.9 }, 1, [at, { long: 10, squat: 0.6, acts: ['souffle'], take: POT() }], [store, { long: 6, acts: ['ramasser'], take: null }]);
      const pit = this.corner(heart.x, heart.z, 8, 17, (x, z) => !this.taken(x, z, m));
      add('argile', { ouvrage: 0.7, curiosite: 0.3 }, dry * 0.9, [pit && { ...pit, yaw: dice.roll() * 6.283 }, { long: 11, squat: 1, acts: ['ramasser'], take: BASES.argile }], [at, { long: 5, squat: 0.6, acts: ['ramasser'], take: null }]);
    } else if (who === 'pisteur') {
      const s = of('fumoir')[0], by_ = s && (by(s, 0.2, 1.4) ?? this.beside(s.x, s.z, 1.4)), trail = this.corner(heart.x, heart.z, 15, 28, (x, z) => !this.taken(x, z, m));
      const out = trail && { ...trail, yaw: Math.atan2(trail.x - heart.x, trail.z - heart.z) };
      add('piste', { ouvrage: 0.8, curiosite: 0.8 }, dry * 1.2, [out, { long: 12, squat: 1, acts: ['ramasser', 'visiere'] }], [out && { ...out, yaw: out.yaw + 0.8 }, { long: 14, acts: ['visiere', 'designe'], take: BASES.chair }], [by_ ?? store, { long: 6, acts: ['noue'], take: null }]);
      add('fumee', { ouvrage: 0.75 }, 1, [by_, { long: 20, squat: 0.5, acts: ['souffle', 'noue'] }]);
    } else if (who === 'tisseuse') {
      const pen = this.around.find((s) => s.matter.plan === 'enclos'), door = any(this.around.filter((s) => kindOf(s.matter)));
      add('tissage', { ouvrage: 0.85, compagnie: 0.15 }, 1.5, [(door && by(door, 1.2, 2.2)) ?? fire, { long: 34, squat: 1, acts: ['noue', 'pince', 'etend'] }]);
      add('liens', { ouvrage: 0.8 }, dry, [tie(this.corner(heart.x, heart.z, 8, 18, (x, z) => !this.taken(x, z, m))), { long: 10, acts: ['tranche', 'ramasser'], take: BASES.liane }], [store, { long: 7, acts: ['noue'], take: null }]);
      if (pen) add('betes', { ouvrage: 0.7, compagnie: 0.4 }, dry, [this.beside(pen.x, pen.z, PEN.r + 0.45), { long: 16, acts: ['tendre', 'hanches'] }]);
    }
    if (this.novel && this.time < this.novel.until) {
      const { s } = this.novel;
      add('voir', { curiosite: 1 }, 3, [this.beside(s.x, s.z, 1.6), { long: 12, acts: ['hanches', 'oui', 'tete'], done: () => (this.novel = null) }]);
    }
    if (this.wet > 0.35) {
      const roof = any(this.around.filter((s) => kindOf(s.matter)));
      if (roof) add('abri', { fatigue: 0.5, ouvrage: 0.3 }, 2.2, [this.beside(roof.x, roof.z, 1.4), { long: 35, acts: ['bras'] }]);
    }
    const tour = this.corner(heart.x, heart.z, 5, 15, (x, z) => !this.taken(x, z, m));
    add('tour', { curiosite: 0.9 }, dry, [tour && { ...tour, yaw: dice.roll() * 6.283 }, { long: 14, acts: ['visiere', 'hanches', 'designe'] }]);
    add('repas', { faim: 1, fatigue: 0.15 }, 1, [store, { long: 4, acts: ['ramasser'], take: BASES.poisson }], [fire, { long: 22, squat: 1, acts: ['mange'], take: null }]);
    add('repos', { fatigue: 0.9 }, 1, [fire, { long: 28, squat: dice.roll() < 0.6 ? 1 : 0 }]);
    return all;
  }

  private dwell(m: Mind<Anyone>, v: Visitor): void {
    const p = m.person, { at, who } = p;
    if (!p.group.visible) {
      if (m.leaving) return;
      const home = this.home(who), hidden = !m.visit && (!this.seen(v, home.x, home.z) || Math.hypot(home.x - v.eye.x, home.z - v.eye.z) > 34), from = hidden ? null : this.edge(v, dice.roll() * 3);
      if (!hidden && !from) return;
      this.enter(m, from ?? [home.x, home.z]);
      m.next = this.time + between(0.2, 5);
      if (m.visit) {
        // Celui qui vient de loin pose d'abord ce qu'il apporte.
        m.load = m.visit.gift;
        this.bear(m);
        m.chore = begun(task('offrande', { ouvrage: 1 }, { ...this.porch(1), long: 5, acts: ['ramasser'], take: null }));
        m.wants.compagnie = 1;
      }
    }
    const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z);
    if (gap < 12 && !m.visit) this.onWord('voisin');
    if (gap < 20 && this.rules.folk.length >= HAMLET) this.onWord('village');
    if (gap < 20 && this.rules.folk.length === GUESTS.length) this.onWord('foule');
    if (m.chore?.it.id === 'veillee' && m.chore.since) this.kindle();
    if (m.leaving || (this.time > this.sulk && this.along(m, v)) || this.listening(m, this.time > this.sulk, v.night) || this.chatting(m)) return;
    this.carryOn(m, v.night, () => this.chores(m, v.night));
  }

  /** Après l'avoir salué : il marche avec toi un moment, ou te montre ce qui manque au village. */
  private along(m: Mind<Anyone>, v: Visitor): boolean {
    if (!m.whim) return false;
    if (this.time > m.until || v.night || Math.hypot(v.eye.x - this.heart!.x, v.eye.z - this.heart!.z) > 24) {
      m.whim = null;
      m.next = this.time;
      return false;
    }
    const p = m.person, there = this.escort(m, m.whim === 'suivre' ? 2.1 : 2.6);
    if (!there || m.whim === 'suivre') return true;
    m.whim = null;
    m.next = this.time + 5;
    if (!m.visit) p.play(this.rules.mime(p.who as Guest, this.site!).sign);
    return true;
  }

  /** Le soir, le premier arrivé au foyer le rallume. */
  private kindle(): void {
    const fire = this.around.find((s) => s.matter.plan === 'foyer');
    if (fire && this.site!.store) this.onWord('feu', fire);
  }

  private shyly(who: Guest): string {
    return `${isShe(who) ? 'Elle' : 'Il'} garde ses distances, les yeux sur tes mains.`;
  }

  greet(who: Guest): string {
    const m = this.mind(who);
    if (this.time < this.sulk) return this.shyly(who);
    const { sign, text } = this.rules.mime(who, this.site!);
    m.host.answer(m, hello(true, false), sign);
    return text;
  }

  /** Tendre une chose : elle va où elle sert au village, sinon elle revient. */
  give(who: Guest, matter: Matter): Answer {
    const m = this.mind(who), he = isShe(who) ? 'Elle' : 'Il', { store, bench } = this.site!;
    if (this.time < this.sulk) return { text: this.shyly(who), taken: false };
    const say = (sign: Sign, text: string, taken: boolean): Answer => {
      m.host.answer(m, sign);
      return { text, taken };
    };
    if (isDread(matter)) return say('recul', `${he} recule d’un pas. Cela bat encore.`, false);
    if (isGift(matter)) return say('coeur', `${he} l’accroche à son cou, tout de suite, et ne la quittera plus.`, true);
    if (store && stores(matter)) {
      store.add(matter);
      return say('oui', `${he} hoche la tête : ce sera au grenier.`, true);
    }
    if (bench && (!matter.plan || matter.plan === 'claie')) {
      bench.add(matter);
      return say('oui', `${he} le soupèse : ce sera sur l’établi, sous la main.`, true);
    }
    return say('non', `${he} referme doucement tes doigts dessus : garde-le, tu en as plus besoin.`, false);
  }

  /** Un projectile : on recule, on boude, on ne part pas. */
  hitBy(p: THREE.Vector3): boolean {
    const hit = this.struck(p);
    if (!hit) return false;
    this.sulk = this.time + HURT;
    for (const m of this.minds) {
      if (!m.person.group.visible) continue;
      this.part(m);
      m.whim = null;
      m.patience = 0;
      this.drop(m);
      m.next = this.time + between(3, 6);
      m.later.length = 0;
      m.person.play('recul');
    }
    return true;
  }
}

const task = (id: string, eases: Chore['eases'], ...steps: Step[]): Chore => ({ id, eases, steps });
const bedsOf = (near: Structure[]) => near.reduce((n, s) => n + (s.frame ? s.frame.beds() : kindOf(s.matter) ? shelterBeds(s.matter, s.parts ?? []) : 0), 0);
const tie = (s: { x: number; z: number } | null): Spot | null => s && { ...s, yaw: dice.roll() * 6.283 };
const begun = (it: Chore): Mind<Anyone>['chore'] => ({ it, step: 0, since: 0, until: 0, tries: 0 });
/** Un pot d'argile, pour porter l'eau. */
let potItem: Matter | null = null;
const POT = (): Matter => (potItem ??= bake(assemble([BASES.argile, BASES.argile]).item)!);
/** Une canne ordinaire. */
let rodItem: Matter | null = null;
const ROD_ITEM = (): Matter => (rodItem ??= assemble([assemble([assemble([BASES.silex, BASES.pierre]).item, BASES.os]).item, BASES.bois, BASES.liane]).item);
