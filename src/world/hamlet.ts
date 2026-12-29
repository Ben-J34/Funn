import type * as THREE from 'three/webgpu';
import { assemble } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { kindOf, shelterBeds, shelterState, SIDES } from '../craft/shelter';
import { isDread, isGift, type Sign } from '../survival/meeting';
import { GUESTS, Hamlet, REACH, stores, type Guest, type Site, type Village } from '../survival/village';
import type { Camp, Structure } from './camp';
import { Company, type Mind, type Solid, type Visitor } from './company';
import type { Items } from './items';
import type { Person } from './people';
import { JETTY } from './steading';
import { between, dice, hello, spell, whim } from './whims';

/**
 * Ceux qui se sont installés chez toi, mis en scène : arriver à pied, tenir son poste, revenir au feu le soir.
 * Les règles (qui vient, ce que chacun produit) sont dans `survival/village.ts`.
 */
interface Post { x: number; z: number; yaw: number; acts: Sign[]; rod?: boolean }
/** Au-delà, personne n'est dessiné ni animé. */
const FAR = 62;
/** Un coup reçu : le temps qu'il faut pour revenir, en secondes. */
const HURT = 80;

/** Ce que le jeu doit savoir. */
export type Word = 'voisin' | 'village' | 'vient' | 'feu';
export interface Answer { text: string; taken: boolean }

export class Settlers extends Company<Guest> {
  readonly rules: Hamlet;
  private site: Site | null = null;
  private heart: Structure | null = null;
  private around: Structure[] = [];
  private look = 0;
  private fresh = true;
  private summoned = false;
  private sulk = 0;
  private readonly acts = new Map<Guest, number>();
  private readonly rodding = new Set<Guest>();
  private readonly posted = new Map<Guest, Post>();
  onWord: (w: Word, at?: { x: number; z: number }) => void = () => {};

  /** `summon` charge les personnes, seulement quand un village commence. */
  constructor(items: Items, solid: Solid, private readonly camp: Camp, private readonly summon: (who: readonly Guest[]) => Promise<Person<Guest>[]>, village: Village | undefined, days: number) {
    super(items, solid);
    this.rules = new Hamlet(village, days);
    // La rampe descend sur un sable parfois mouillé : on y passe quand même.
    this.planks = (x, z) => camp.deckAt(x, z, 0.1) !== null || camp.landing(x, z);
  }

  /** Un grenier est debout : ceux qui pourraient venir se chargent. */
  async prepare(): Promise<void> {
    if (this.summoned || !this.camp.built.some((s) => s.matter.plan === 'grenier')) return;
    this.summoned = true;
    for (const p of await this.summon(GUESTS)) this.hide(this.join(p));
  }

  get guests(): Person<Guest>[] {
    return this.minds.map((m) => m.person);
  }

  /** Relève les ouvrages autour du grenier. */
  private survey(friend: boolean): void {
    const { built } = this.camp;
    this.heart = built.find((s) => s.matter.plan === 'grenier') ?? null;
    const near = (this.around = this.heart ? built.filter((s) => Math.hypot(s.x - this.heart!.x, s.z - this.heart!.z) < REACH) : []);
    const of = (plan: Matter['plan']) => near.find((s) => s.matter.plan === plan);
    this.site = {
      beds: near.reduce((n, s) => n + (kindOf(s.matter) ? shelterBeds(s.matter, s.parts ?? []) : 0), 0),
      store: this.heart?.stash ?? null, bench: of('atelier')?.stash ?? null, jetty: !!of('ponton'), well: !!of('puits'),
      plots: near.filter((s) => s.matter.plan === 'parcelle'), friend,
      mend: (panel) => {
        const s = near.find((c) => kindOf(c.matter) === 'cabane' && shelterState(c.matter, c.parts ?? []).walls < SIDES.cabane);
        if (s) this.camp.fit(s, panel);
        return !!s;
      },
    };
  }

  update(dt: number, v: Visitor, days: number, friend: boolean): void {
    this.time += dt;
    this.eye.copy(v.eye);
    if ((this.look -= dt) <= 0) {
      this.look = 1;
      void this.prepare();
      this.survey(friend);
      if (!this.heart) return this.minds.forEach((m) => this.hide(m));
      // Au retour d'une traversée, des jours ont passé sans toi.
      this.rules.advance(this.site!, days, !this.fresh || this.rules.late(days) < 1);
      this.fresh = false;
      this.invite(v, days);
    }
    if (!this.heart) return;
    this.turnDay(v.night);
    const away = Math.hypot(v.eye.x - this.heart.x, v.eye.z - this.heart.z) > FAR;
    for (const m of this.minds) if (away || !this.rules.has(m.person.who)) this.hide(m);
    else this.dwell(m, v);
    this.animate(dt);
  }

  /** Le prochain, s'il a une raison de venir : il arrive à pied, d'où l'on ne regarde pas. */
  private invite(v: Visitor, days: number): void {
    const who = this.rules.caller(this.site!, days), m = who && this.minds.find((x) => x.person.who === who);
    if (!m) return;
    if (Math.hypot(v.eye.x - this.heart!.x, v.eye.z - this.heart!.z) < FAR) {
      const from = this.edge(v);
      if (!from) return;
      this.enter(m, from);
      m.person.pace = 0.95;
      this.send(m, this.porch(1));
      m.next = this.time + 40;
      this.onWord('vient', { x: from[0], z: from[1] });
    }
    this.rules.settle(who, days);
  }

  private enter(m: Mind<Guest>, [x, z]: [number, number]): void {
    m.person.stand(x, z, Math.atan2(this.heart!.x - x, this.heart!.z - z));
    m.person.group.visible = true;
  }

  /** Une lisière cachée, d'où l'on peut marcher jusqu'au grenier. */
  private edge(v: Visitor, rank = 0): [number, number] | null {
    const { x, z } = this.heart!;
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4 + this.time + rank * 2.1, r = 18 + (i % 5) * 4, q: [number, number] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if (!this.closed(...q) && !this.seen(v, ...q) && Math.hypot(q[0] - v.eye.x, q[1] - v.eye.z) > 14 && this.reaches(q)) return q;
    }
    return null;
  }

  /** Devant le grenier, décalé pour ne pas gêner l'échelle. */
  private porch(rank: number): Post {
    const s = this.heart!;
    for (const [a, b] of [[(rank - 1) * 1.1 || 0.9, 2], [1.9, 0.3], [-1.9, 0.3], [0.4, 2.8]]) {
      const [x, z] = this.camp.from(s, a, b);
      if (!this.closed(x, z)) return { x, z, yaw: Math.atan2(s.x - x, s.z - z), acts: [] };
    }
    return { x: s.x, z: s.z + 3, yaw: 0, acts: [] };
  }

  /** Les postes de chacun : son métier le jour, le feu le soir. */
  private posts(who: Guest, night: boolean): Post[] {
    const rank = GUESTS.indexOf(who), beside = (s: Structure, a: number, b: number, acts: Sign[]): Post => {
      const [x, z] = this.camp.from(s, a, b);
      return { x, z, yaw: Math.atan2(s.x - x, s.z - z), acts };
    };
    const fire = this.around.find((s) => s.matter.plan === 'foyer'), all: Post[] = [];
    if (night) {
      if (fire) for (let k = 0; k < 6; k++) all.push(beside(fire, Math.sin(rank * 1.5 + k + 0.4) * 1.25, Math.cos(rank * 1.5 + k + 0.4) * 1.25, []));
    } else if (who === 'passeur') {
      const s = this.around.find((o) => o.matter.plan === 'ponton');
      if (s) for (const [a, b, turn] of [[0.12, JETTY.long - 0.5, 0], [-0.2, JETTY.long - 1.3, -1.2]]) {
        const [x, z] = this.camp.from(s, a, b);
        all.push({ x, z, yaw: s.yaw + turn, acts: [], rod: true });
      }
    } else if (who === 'semeuse') {
      for (const s of this.around) if (s.matter.plan === 'parcelle') all.push(beside(s, 0.45, 1.1, ['ramasser', 'petrit']), beside(s, -0.5, -1.1, ['ramasser']));
      const well = this.around.find((s) => s.matter.plan === 'puits');
      if (well) all.push(beside(well, 0, 1.15, ['noue']));
    } else {
      const s = this.around.find((o) => o.matter.plan === 'atelier');
      if (s) all.push(beside(s, 0.35, 0.86, ['tranche', 'noue']), beside(s, -0.45, 0.86, ['tranche', 'pince']));
    }
    const open = all.filter((p) => !this.closed(p.x, p.z));
    // La nuit, une seule place ; le jour, un passage au grenier entre deux ouvrages.
    return night ? [open[0] ?? this.porch(rank)] : [...open, this.porch(rank)];
  }

  private reaches([x, z]: [number, number]): boolean {
    const p = this.porch(1);
    return this.path(x, z, p.x, p.z) !== null;
  }

  private send(m: Mind<Guest>, post: Post): void {
    this.posted.set(m.person.who, post);
    this.rod(m, false);
    this.go(m.person, post.x, post.z);
  }

  /** La canne se sort au bout du ponton, et se range pour marcher. */
  private rod(m: Mind<Guest>, out: boolean): void {
    const { who } = m.person;
    if (out === this.rodding.has(who)) return;
    if (out) this.rodding.add(who);
    else this.rodding.delete(who);
    m.person.hold(out ? this.items.mesh(ROD_ITEM()) : null);
  }

  private dwell(m: Mind<Guest>, v: Visitor): void {
    const p = m.person, { at, who } = p, list = this.posts(who, v.night);
    if (!p.group.visible) {
      const post = list[0], hidden = !this.seen(v, post.x, post.z) || Math.hypot(post.x - v.eye.x, post.z - v.eye.z) > 34;
      const from = hidden ? null : this.edge(v, GUESTS.indexOf(who));
      if (!hidden && !from) return;
      this.enter(m, from ?? [post.x, post.z]);
      m.spot = 0;
      m.next = this.time + spell(18, 60);
      this.gait(m);
      this.send(m, post);
      if (hidden) p.stand(post.x, post.z, post.yaw);
    }
    const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z), post = this.posted.get(who) ?? list[0];
    if (gap < 12) this.onWord('voisin');
    if (gap < 20 && this.rules.folk.length === GUESTS.length) this.onWord('village');
    // Avant de s'arrêter pour toi : tu attends peut-être près du foyer froid.
    if (v.night && who === GUESTS.find((g) => this.rules.has(g)) && !p.route.walking && Math.hypot(at.x - post.x, at.z - post.z) < 0.8) this.kindle();
    if (gap > 14) m.hailed = false;
    if (this.time > this.sulk) {
      if (this.along(m, v)) return;
      if (!m.hailed && gap < m.near) {
        const passing = p.route.walking && dice.roll() < 0.35, sign = passing ? 'oui' : hello(this.rules.folk.length > 1, v.running);
        m.hailed = true;
        m.patience = passing ? 0 : this.time + spell(6, 18);
        m.near = between(2.8, 4.2);
        this.after(m, between(0.1, 1), () => p.play(sign));
      }
      if (gap < m.near + 0.4 && (this.time < m.patience || this.sought(m, v, gap))) {
        // On s'arrête pour toi, mais le poisson n'attend pas : la ligne reste à l'eau.
        if (m.mate) this.part(m);
        p.route.stop();
        m.next = Math.max(m.next, this.time + between(2, 5));
        p.face = Math.atan2(v.eye.x - at.x, v.eye.z - at.z);
        return;
      }
    }
    if (this.chatting(m)) return;
    if (this.time > m.next) return this.wander(m, v, list);
    if (p.route.walking) return;
    p.face = post.yaw;
    if (Math.hypot(at.x - post.x, at.z - post.z) > 0.8) return;
    this.rod(m, !!post.rod);
    if (!post.acts.length) return post.rod ? undefined : this.fidget(m, v.night);
    if (p.busy || this.time < (this.acts.get(who) ?? 0)) return;
    // Entre deux gestes du métier, on souffle un peu.
    if (dice.roll() < 0.16) {
      m.idle = 0;
      return void this.acts.set(who, this.time + between(3, 9));
    }
    const long = p.play(post.acts[Math.floor(dice.roll() * post.acts.length)]);
    this.acts.set(who, this.time + long + spell(0.4, 4.5));
  }

  /** La suite de sa journée : un autre ouvrage, le grenier, un tour, une conversation, ou toi. */
  private wander(m: Mind<Guest>, v: Visitor, list: Post[]): void {
    const p = m.person, { at } = p, gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z), stand = (): void => void this.posted.set(p.who, { x: at.x, z: at.z, yaw: at.yaw, acts: [] });
    m.whim = whim(m.temper, { night: v.night, company: gap > m.near && gap < 13, friend: this.time > this.sulk }, m.whim);
    // Le soir, on rentre d'abord.
    if (v.night && Math.hypot(at.x - list[0].x, at.z - list[0].z) > 0.8) m.whim = 'poste';
    m.next = this.time + spell(18, 62);
    this.gait(m);
    if (m.whim === 'suivre' || m.whim === 'montrer') {
      this.rod(m, false);
      m.idle = 0;
      m.until = this.time + (m.whim === 'suivre' ? spell(15, 40) : 16);
      return stand();
    }
    if (m.whim === 'causer' && this.converse(m, !v.night)) {
      if (!v.night) {
        this.rod(m, false);
        stand();
      }
      return;
    }
    if (m.whim === 'flaner' && this.stroll(m, this.heart!.x, this.heart!.z, 11)) {
      this.rod(m, false);
      return void this.posted.set(p.who, { ...m.stay!, acts: [] });
    }
    const last = list.length - 1;
    m.spot = list.length > 1 ? (m.spot + 1 + Math.floor(dice.roll() * last)) % list.length : 0;
    // On passe au grenier, on ne s'y attarde pas.
    if (m.spot === last && last) m.next = this.time + spell(6, 16);
    this.send(m, list[m.spot]);
  }

  /** Il marche avec toi un moment, ou vient te montrer ce qui manque au village. */
  private along(m: Mind<Guest>, v: Visitor): boolean {
    if (m.whim !== 'suivre' && m.whim !== 'montrer') return false;
    if (this.time > m.until || v.night || Math.hypot(v.eye.x - this.heart!.x, v.eye.z - this.heart!.z) > 24) {
      m.whim = null;
      m.next = this.time;
      return false;
    }
    const p = m.person, there = this.escort(m, m.whim === 'suivre' ? 2.1 : 2.6);
    if (!there || m.whim === 'suivre') return true;
    m.whim = 'poste';
    m.hailed = true;
    m.patience = this.time + 7;
    m.next = this.time + 9;
    p.play(this.rules.mime(p.who, this.site!).sign);
    return true;
  }

  /** Le soir, le premier arrivé au foyer le rallume. */
  private kindle(): void {
    const fire = this.around.find((s) => s.matter.plan === 'foyer');
    if (fire && this.site!.store) this.onWord('feu', fire);
  }

  private shyly(who: Guest): string {
    return `${who === 'semeuse' ? 'Elle' : 'Il'} garde ses distances, les yeux sur tes mains.`;
  }

  greet(who: Guest): string {
    const m = this.minds.find((x) => x.person.who === who)!;
    if (this.time < this.sulk) return this.shyly(who);
    const { sign, text } = this.rules.mime(who, this.site!);
    this.attend(m);
    this.after(m, m.person.play(hello(true, false)), () => m.person.play(sign));
    return text;
  }

  /** Tendre une chose : elle va où elle sert au village, sinon elle revient. */
  give(who: Guest, matter: Matter): Answer {
    const m = this.minds.find((x) => x.person.who === who)!, he = who === 'semeuse' ? 'Elle' : 'Il', { store, bench } = this.site!;
    if (this.time < this.sulk) return { text: this.shyly(who), taken: false };
    this.attend(m);
    const say = (sign: Sign, text: string, taken: boolean): Answer => {
      m.person.play(sign);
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

  private attend(m: Mind<Guest>): void {
    this.part(m);
    m.whim = 'poste';
    m.person.route.stop();
    m.next = m.patience = this.time + between(10, 15);
    m.later.length = 0;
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
      m.later.length = 0;
      m.person.play('recul');
    }
    return true;
  }
}

/** Une canne ordinaire. */
let rodItem: Matter | null = null;
const ROD_ITEM = (): Matter => (rodItem ??= assemble([assemble([assemble([BASES.silex, BASES.pierre]).item, BASES.os]).item, BASES.bois, BASES.liane]).item);
