import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import { toolOf } from '../survival/customs';
import { FOLK, Meeting, type Bond, type Reply, type Who } from '../survival/meeting';
import type { Items, Pickup } from './items';
import { HEARTH, RUINS, VOLCANO } from './grande';
import type { Person } from './people';
import { assemble } from '../craft/assemble';
import { BASES } from '../craft/matter';
import type { Chore, Step } from './agenda';
import { Company, type Anyone, type Mind, type Solid, type Visitor } from './company';
import { wrap } from './steer';
import { heightAt } from './terrain';
import { RACKS, SLAB } from './traces';
import { between, dice, hello, spell } from './whims';

/**
 * Les trois habitants ensemble : où ils se tiennent, quand ils s'approchent, comment ils répondent.
 * Les règles (confiance, manques, troc) sont dans `survival/meeting.ts`.
 */
type Spot = readonly [x: number, z: number, yaw: number];
/** Places de chacun autour du foyer, relatives à lui ; la première est celle du soir. Les passants prennent ce qui reste. */
const PLACES: Partial<Record<Anyone, Spot[]>> = {
  ancienne: [[-1.45, -0.75, 1.1], [-1.9, 2.1, 2.2], [-1.2, 1.9, 2.6]],
  pecheur: [[1.35, -1.2, -0.8], [2.2, -2.3, 0.5], [2.5, 0.8, 1.7], [4.6, 0.1, -1.6]],
  vanniere: [[0.75, -1.55, -0.4], [-2.1, -0.1, 1.6], [2.1, 2.6, -2.4]],
};
/** Au-delà, personne n'est dessiné ni animé. */
const FAR = 62;
/** Distance à laquelle on se laisse approcher tant qu'on se méfie. */
const WARY = 8.5;
/** Un présent rend plus hardi. */
const BOLD = 4.5;
/** Il faut s'être éloigné de la pierre plate pour que l'on vienne y voir. */
const LEAVE = 6.5;

/** Ce que le jeu doit savoir : une découverte à noter, un son à jouer. */
const rodItem = (() => {
  let rod: Matter | null = null;
  return () => (rod ??= assemble([assemble([assemble([BASES.silex, BASES.pierre]).item, BASES.os]).item, BASES.bois, BASES.liane]).item);
})();
/** Portée des occupations autour du foyer. */
const ROUND = 27;

export type News = 'muet' | 'rencontre' | 'amitie' | 'prendre';

export class Folk extends Company<Anyone> {
  readonly meeting: Meeting;
  /** D'où l'on observe : un cercle à la lisière, là où l'on peut se tenir. */
  private readonly posts: [number, number][] = [];
  /** Le veilleur est en vue. */
  private watching = false;
  /** Trop bousculé pour venir à la pierre avant cet instant. */
  private shy = 0;
  private errand: 'aller' | 'prendre' | null = null;
  onNews: (n: News) => void = () => {};

  constructor(people: Person<Anyone>[], items: Items, solid: Solid, bond?: Bond) {
    super(items, solid);
    this.meeting = new Meeting(bond);
    for (const p of people) this.join(p);
    for (const r of [17, 21]) for (let a = 0; a < 6.28; a += 0.3) {
      const x = HEARTH.x + Math.sin(a) * r, z = HEARTH.z + Math.cos(a) * r;
      if (!this.closed(x, z) && !this.closed(x, z + 0.5)) this.posts.push([x, z]);
    }
    for (const m of this.minds) this.hide(m);
  }

  get present(): boolean {
    return this.minds.length > 0;
  }

  /** Accueilli : ils restent près du feu, et on peut leur parler avec les mains. */
  get welcome(): boolean {
    return this.meeting.stage !== 'guet';
  }

  /** Ce que le joueur a laissé sur la pierre plate. */
  private gift(): Pickup | null {
    return this.items.pickups.find((p) => !p.natural && !p.fall && Math.hypot(p.home.x - SLAB.x, p.home.z - SLAB.z) < 0.9) ?? null;
  }

  /** Pose un objet sur la pierre. */
  private lay(matter: Matter): void {
    this.raise(this.items.drop(matter, SLAB.x, SLAB.z));
  }
  private raise(p: Pickup): void {
    p.home.y = heightAt(SLAB.x, SLAB.z) + SLAB.high;
  }
  offer(matter: Matter): void {
    this.lay(matter);
    // Ce qui vient d'être posé attend qu'on s'éloigne.
    this.answered = null;
  }
  /** Ce qu'eux ont laissé en réponse : ils n'y touchent plus. */
  private answered: Pickup | null = null;

  /** La pierre est-elle devant le joueur, et libre ? */
  slabAhead(eye: THREE.Vector3, forward: THREE.Vector3): boolean {
    const x = SLAB.x - eye.x, z = SLAB.z - eye.z, d = Math.hypot(x, z);
    return this.present && !this.welcome && d < 2.6 && (x * forward.x + z * forward.z) / (d * (Math.hypot(forward.x, forward.z) || 1)) > 0.6 && !this.gift();
  }

  /** Un présent d'ami, posé sur la pierre quand personne ne regarde. */
  leavePresent(): Matter | null {
    if (!this.present || this.gift() || Math.hypot(SLAB.x - this.eye.x, SLAB.z - this.eye.z) < 22) return null;
    const m = this.meeting.present(dice.roll());
    if (m) this.lay(m);
    return m;
  }

  /** L'habitant à qui l'on fait face, à portée de main. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): Anyone | null {
    return this.welcome ? super.facing(eye, forward) : null;
  }
  /** Salut du joueur : on répond, puis on mime ce qui manque. */
  greet(who: Who, days: number): Reply {
    const m = this.mind(who), r = this.meeting.greet(who, days);
    m.host.answer(m, hello(this.friendly, false), r.sign, 'demande');
    this.show(m);
    return r;
  }

  give(who: Who, matter: Matter): Reply {
    const m = this.mind(who), was = this.meeting.stage, r = this.meeting.give(who, matter);
    this.show(m);
    // Refusé : non de la tête, puis ce qu'il faudrait. Payé : ce qu'il lui faut ensuite.
    if (r.back) m.host.answer(m, r.sign, this.meeting.need(who).sign, 'demande');
    else if (r.taken || r.sign === 'recul') m.host.answer(m, r.sign);
    else m.host.answer(m, 'non', r.sign, 'demande');
    if (r.back) {
      m.shown = this.meeting.ware(who).matter.key;
      m.person.carry(null);
    }
    if (was !== 'amitie' && this.meeting.stage === 'amitie') this.onNews('amitie');
    return r;
  }

  /** Méfiants, puis réservés, puis chez eux : cela se voit à leurs épaules. */
  protected mood(): number {
    return { guet: -1, accueil: 0.1, amitie: 1 }[this.meeting.stage];
  }
  private get friendly(): boolean {
    return this.meeting.stage === 'amitie';
  }

  /** Un projectile passe-t-il à travers quelqu'un ? */
  hitBy(p: THREE.Vector3): boolean {
    const hit = this.struck(p);
    if (hit) this.scatter();
    return !!hit;
  }

  /** Ils ne rendent pas les coups : ils s'en vont. */
  private scatter(): void {
    this.meeting.hurt();
    this.shy = this.time + 90;
    this.errand = null;
    for (const m of this.minds) {
      this.part(m);
      m.whim = null;
      m.patience = 0;
      this.drop(m);
      m.next = this.time + 12;
      m.later.length = 0;
      m.person.play('recul');
      this.flee(m);
    }
  }

  private flee(m: Mind<Anyone>): void {
    const { at } = m.person, gap = Math.hypot(at.x - this.eye.x, at.z - this.eye.z);
    const away = ([x, z]: [number, number]) => {
      const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz) || 1;
      // Jamais en passant devant celui que l'on fuit.
      const toward = Math.max(0, ((this.eye.x - at.x) * dx + (this.eye.z - at.z) * dz) / d / gap);
      return Math.hypot(x - this.eye.x, z - this.eye.z) - d * 0.6 - toward * 25;
    };
    const post = this.posts.reduce((a, b) => (away(b) > away(a) ? b : a), this.posts[0]);
    if (!post) return;
    m.person.pace = 2;
    this.go(m.person, ...post);
  }

  update(dt: number, v: Visitor, days = 0): void {
    if (!this.minds.length) return;
    this.time += dt;
    this.eye.copy(v.eye);
    if (this.time > this.mirror) {
      this.mirror = this.time + 1;
      this.days = days;
      this.meeting.follow(days);
      for (const { person: p } of this.minds) if (FOLK.includes(p.who as Who)) this.attire(p, this.seed, this.eraOf(p.who as Who), p.group.visible && Math.hypot(p.at.x - v.eye.x, p.at.z - v.eye.z) < 18 && this.seen(v, p.at.x, p.at.z));
    }
    const near = Math.hypot(v.eye.x - HEARTH.x, v.eye.z - HEARTH.z), away = near > FAR;
    if (away) {
      // Loin des yeux : chacun reprendra sa place.
      for (const m of this.minds) this.hide(m);
      this.watching = false;
      this.errand = null;
      return;
    }
    // Un présent retrouvé après un rechargement est posé au sol : on le remet sur la pierre.
    const gift = this.gift();
    if (gift) this.raise(gift);
    if (this.welcome) this.dwell(v, near);
    else this.watch(v, gift);
    this.animate(dt, v);
  }

  /** La méfiance : un seul se montre, de loin, et ne vient à la pierre que si l'on s'en écarte. */
  private watch(v: Visitor, gift: Pickup | null): void {
    const guard = this.minds.find((m) => m.person.who === 'pecheur') ?? this.minds[0], p = guard.person, { at } = p;
    for (const m of this.minds) {
      if (m === guard || !m.person.group.visible) continue;
      // Les autres se retirent, et disparaissent dès qu'on ne les regarde plus.
      if (!m.person.route.walking && !this.seen(v, m.person.at.x, m.person.at.z)) this.hide(m);
    }
    if (!this.watching) {
      // Il apparaît là où l'on ne regardait pas, à bonne distance.
      const fit = (q: [number, number]) => Math.abs(Math.hypot(q[0] - v.eye.x, q[1] - v.eye.z) - 19) + (this.seen(v, ...q) ? 100 : 0);
      if (p.group.visible) this.watching = true;
      const post = this.posts.reduce((a, b) => (fit(b) < fit(a) ? b : a), this.posts[0]);
      if (!this.watching && post && fit(post) < 14) {
        p.stand(...post, Math.atan2(v.eye.x - post[0], v.eye.z - post[1]));
        p.group.visible = this.watching = true;
      }
      if (!this.watching) return;
    }
    const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z), clear = Math.hypot(SLAB.x - v.eye.x, SLAB.z - v.eye.z);
    p.face = Math.atan2(v.eye.x - at.x, v.eye.z - at.z);
    // Celui qui se méfie ne te quitte pas des yeux.
    guard.toward = this.eye;
    guard.glance = this.time + 1;
    if (gap < (this.errand ? BOLD : WARY) * (v.running ? 1.5 : 1) && !(this.errand === 'prendre')) {
      // Trop près : il recule, sans jamais tourner le dos longtemps.
      this.shy = Math.max(this.shy, this.time + (v.running ? 16 : 7));
      this.errand = null;
      if (!p.route.walking) this.flee(guard);
      p.pace = gap < 5 || v.running ? 2.3 : 1.5;
      return;
    }
    // Ce qu'ils ont eux-mêmes laissé n'est pas un présent, même retrouvé après un rechargement.
    if (!gift || gift === this.answered || gift.matter.key === this.meeting.lately || clear < LEAVE || this.time < this.shy) {
      if (this.errand === 'aller') {
        this.errand = null;
        p.route.stop();
      }
      if (!p.route.walking) this.linger(guard);
      return;
    }
    if (this.errand === null) {
      this.errand = 'aller';
      p.pace = 1.05;
      // Il s'arrête du côté de la pierre opposé au joueur.
      const a = Math.atan2(SLAB.x - v.eye.x, SLAB.z - v.eye.z);
      const side = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, 3.1].map((k) => [SLAB.x + Math.sin(a + k) * 0.72, SLAB.z + Math.cos(a + k) * 0.72] as const).find(([x, z]) => !this.closed(x, z));
      if (side) this.go(p, ...side);
    } else if (this.errand === 'aller' && !p.route.walking) {
      if (Math.hypot(at.x - SLAB.x, at.z - SLAB.z) > 1.4) {
        this.errand = null;
        this.shy = this.time + 5;
        return;
      }
      p.face = Math.atan2(SLAB.x - at.x, SLAB.z - at.z);
      if (Math.abs(wrap(p.face - at.yaw)) > 0.5) return;
      this.errand = 'prendre';
      const total = p.play('ramasser');
      this.after(guard, total * 0.6, () => this.swap(gift));
      this.after(guard, total + 0.6, () => {
        this.errand = null;
        this.shy = this.time + 3;
        p.play('oui');
        if (!this.welcome) this.flee(guard);
        p.pace = 1.2;
      });
    }
  }

  /** Tant qu'on ne lui laisse rien, il va d'un poste à l'autre, et se donne une contenance. */
  private linger(m: Mind<Anyone>): void {
    const { at } = m.person;
    if (this.time < m.next) return this.fidget(m);
    m.next = this.time + spell(12, 45);
    const from = (x: number, z: number) => Math.hypot(x - this.eye.x, z - this.eye.z), near = this.posts.filter(([x, z]) => from(x, z) > 13 && from(x, z) < 26 && Math.hypot(x - at.x, z - at.z) < 11 && Math.hypot(x - at.x, z - at.z) > 2);
    if (!near.length || dice.roll() < 0.35) return;
    this.gait(m);
    this.go(m.person, ...near[Math.floor(dice.roll() * near.length)]);
  }

  private swap(gift: Pickup): void {
    if (!this.items.pickups.includes(gift)) return;
    const back = this.meeting.silent(gift.matter);
    // Ce qui leur fait peur reste où il est.
    if (!back) return void (this.answered = gift);
    this.items.collect(gift);
    this.lay(back);
    this.answered = this.gift();
    this.onNews('prendre');
    this.onNews('muet');
  }

  /** L'accueil : chacun vaque à sa vie, sans se soucier de toi tant que tu ne lui dis rien. */
  private dwell(v: Visitor, near: number): void {
    this.watching = false;
    this.turnDay(v.night);
    this.wet = v.rain ?? 0;
    for (const m of this.minds) {
      const p = m.person, { at } = p;
      if (!p.group.visible) {
        if (m.leaving) continue;
        // Jamais d'apparition sous les yeux : d'une lisière cachée si l'on est déjà là, à sa tâche sinon.
        const hidden = near > 36 && !m.visit, spot = hidden ? this.home(m) : null, from = spot ? ([spot.x, spot.z] as const) : this.gate(v, true);
        if (!from) continue;
        p.stand(from[0], from[1], spot?.yaw ?? Math.atan2(HEARTH.x - from[0], HEARTH.z - from[1]));
        p.group.visible = true;
        m.next = this.time + between(0.5, 6);
        if (m.visit) this.bring(m);
      }
      if (Math.hypot(at.x - v.eye.x, at.z - v.eye.z) < 4.2) this.onNews('rencontre');
      if (m.leaving || this.along(m, v, near) || this.listening(m, this.friendly, v.night) || this.chatting(m)) continue;
      this.carryOn(m, v.night, () => this.chores(m, v.night));
    }
  }
  private wet = 0;
  /** Graine de la partie : elle choisit leurs teintes. */
  seed = 0;
  private days = 0;
  private mirror = 0;
  private eraOf(who: Who): number {
    return this.meeting.mannersOf(this.seed, who, this.days);
  }

  protected pole(): Matter {
    return rodItem();
  }

  protected gate(v: Visitor, hidden = false): [number, number] | null {
    const far = ([x, z]: [number, number]) => Math.hypot(x - v.eye.x, z - v.eye.z), fit = this.posts.filter((q) => !this.seen(v, ...q) && far(q) > 9);
    return fit[Math.floor(dice.roll() * fit.length)] ?? (hidden || !this.posts.length ? null : this.posts.reduce((a, b) => (far(b) > far(a) ? b : a)));
  }

  /** Sa place au feu ; un passant s'assoit où il reste de quoi. */
  private home(m: Mind<Anyone>): { x: number; z: number; yaw: number } {
    const own = PLACES[m.person.who]?.[0];
    if (own) return { x: HEARTH.x + own[0], z: HEARTH.z + own[1], yaw: Math.atan2(-own[0], -own[1]) };
    return this.beside(HEARTH.x, HEARTH.z, 1.5) ?? { x: HEARTH.x + 1.6, z: HEARTH.z + 1.6, yaw: -2.4 };
  }

  /** Un visiteur pose d'abord ce qu'il apporte, près de la pierre plate. */
  private bring(m: Mind<Anyone>): void {
    const spot = this.beside(SLAB.x, SLAB.z, 0.75) ?? this.home(m);
    m.load = m.visit!.gift;
    this.bear(m);
    m.chore = { it: { id: 'offrande', eases: { ouvrage: 1 }, steps: [{ ...spot, long: 4, acts: ['ramasser'], take: null }] }, step: 0, since: 0, until: 0, tries: 0 };
    m.wants.compagnie = 1;
  }

  /** Là où l'on pêche : le bord d'eau profonde le plus proche ; et les lisières où l'on trouve du bois. */
  private bank: Step | null | undefined;
  private water(): Step | null {
    if (this.bank === undefined) {
      this.bank = null;
      this.ponder(this.fathom());
    }
    return this.bank;
  }
  private *fathom(): Generator<void, void> {
    let best: Step | null = null, top = ROUND;
    for (let a = 0; a < 6.28; a += 0.12) for (let r = 6; r < top; r += 0.7) {
      yield;
      const x = HEARTH.x + Math.sin(a) * r, z = HEARTH.z + Math.cos(a) * r;
      if (this.closed(x, z, 0.1) || heightAt(x + Math.sin(a) * 2.6, z + Math.cos(a) * 2.6) > -0.35 || !(yield* this.path(HEARTH.x, HEARTH.z + 3, x, z))) continue;
      [best, top] = [{ x, z, yaw: a, long: 55, rod: true, take: BASES.poisson }, r];
      break;
    }
    this.bank = best;
  }

  /** Tout ce qui peut l'occuper maintenant. */
  private chores(m: Mind<Anyone>, night: boolean): Chore[] {
    const { who } = m.person, fire = this.home(m), chat: Chore = { id: 'causer', eases: { compagnie: 0.85 }, steps: [] };
    // Le soir, on revient au feu ; on y cause, on s'y chauffe, accroupi ou debout.
    if (night) return [{ id: 'veillee', eases: { fatigue: 0.5, faim: 0.2, ouvrage: 0.6 }, pull: 1.4, steps: [{ ...fire, long: 45, squat: dice.roll() < 0.7 ? 1 : 0, acts: dice.roll() < 0.5 ? ['chauffe'] : undefined }] }, chat];
    const dry = this.wet > 0.35 ? 0.3 : 1, all: Chore[] = [chat], add = (id: string, eases: Chore['eases'], pull: number, ...steps: (Step | null | undefined)[]) => {
      if (steps.every((s) => !!s)) all.push({ id, eases, pull, steps: steps as Step[] });
    };
    const edge = () => {
      const q = this.posts[Math.floor(dice.roll() * this.posts.length)];
      return q && { x: q[0], z: q[1], yaw: Math.atan2(q[0] - HEARTH.x, q[1] - HEARTH.z) };
    };
    const field = (low = 7, high = 20) => {
      const c = this.corner(HEARTH.x, HEARTH.z, low, high, (x, z) => !this.taken(x, z, m));
      return c && { ...c, yaw: dice.roll() * 6.283 };
    };
    const rack = () => {
      const [x, z] = RACKS[Math.floor(dice.roll() * RACKS.length)];
      return this.beside(HEARTH.x + x, HEARTH.z + z, 0.85);
    };
    const with_ = <T extends object>(s: { x: number; z: number; yaw: number } | null | undefined, more: T) => s && { ...s, ...more };
    const seat = PLACES[who]?.[1], own = seat ? { x: HEARTH.x + seat[0], z: HEARTH.z + seat[1], yaw: seat[2] } : fire;
    add('repas', { faim: 1, fatigue: 0.15 }, 1, { ...fire, long: 22, squat: 1, acts: ['mange'] });
    add('repos', { fatigue: 0.9 }, 1, { ...own, long: 30, squat: dice.roll() < 0.6 ? 1 : 0 });
    add('tour', { curiosite: 0.9, fatigue: -0.05 }, dry, with_(field(9, 24), { long: 16, acts: ['visiere', 'hanches'] as Step['acts'] }));
    if (this.wet > 0.35) add('abri', { fatigue: 0.5, ouvrage: 0.3 }, 2.4, with_(this.beside(HEARTH.x - 3.7, HEARTH.z - 2.4, 1.75), { long: 35, acts: ['bras'] as Step['acts'] }));
    if (who === 'pecheur') {
      add('peche', { ouvrage: 0.9 }, dry * 1.2, this.water(), with_(rack(), { long: 9, acts: ['etend', 'noue'] as Step['acts'], take: null }));
      add('filets', { ouvrage: 0.75 }, 1, with_(rack(), { long: 26, acts: ['noue', 'pince'] as Step['acts'] }));
    }
    if (who === 'vanniere') {
      add('frondes', { ouvrage: 0.95 }, dry * 1.2, with_(edge(), { long: 12, acts: ['taille'] as Step['acts'], tool: toolOf(who, this.eraOf(who)), take: BASES.fougere }), { ...own, long: 34, squat: 1, acts: ['noue', 'etend'], take: null });
      add('terre', { ouvrage: 0.75 }, 1, { ...own, long: 28, squat: 1, acts: ['petrit', 'essuie'] });
    }
    if (who === 'ancienne') {
      add('feu', { ouvrage: 0.7, fatigue: 0.2 }, 1.1, { ...fire, long: 20, squat: 1, acts: ['souffle', 'chauffe'] });
      add('herbes', { ouvrage: 0.95 }, dry, with_(field(6, 13), { long: 7, acts: ['ramasser'] as Step['acts'], take: BASES.fougere }), with_(field(6, 13), { long: 7, acts: ['ramasser'] as Step['acts'] }), { ...own, long: 20, squat: 1, acts: ['petrit'], take: null });
      add('sechoir', { ouvrage: 0.7 }, dry, with_(rack(), { long: 18, acts: ['etend', 'pince'] as Step['acts'] }));
    }
    if (who === 'pecheur' || who === 'vanniere') add('bois', { ouvrage: 0.8 }, dry * 0.9, with_(edge(), { long: 6, acts: ['ramasser'] as Step['acts'], take: BASES.bois }), with_(this.beside(HEARTH.x, HEARTH.z, 1.35), { long: 4, acts: ['ramasser'] as Step['acts'], take: null }));
    return all;
  }

  /** Après l'avoir salué : un ami fait quelques pas avec toi, ou te montre du doigt un lieu qui vaut le détour. */
  private along(m: Mind<Anyone>, v: Visitor, near: number): boolean {
    if (!m.whim) return false;
    if (this.time > m.until || near > 24 || v.night) {
      m.whim = null;
      m.next = this.time;
      return false;
    }
    const p = m.person, there = this.escort(m, m.whim === 'suivre' ? 2.1 : 2.6);
    if (!there || m.whim === 'suivre') return true;
    const to = dice.roll() < 0.6 ? RUINS : VOLCANO, yaw = Math.atan2(to.x - p.at.x, to.z - p.at.z);
    // Il se tourne vers le lieu, le bras tendu, puis retourne à ses affaires.
    m.whim = null;
    m.chore = { it: { id: 'montrer', eases: { compagnie: 0.4 }, steps: [{ x: p.at.x, z: p.at.z, yaw, long: 5 }] }, step: 0, since: 0, until: 0, tries: 0 };
    this.after(m, 0.9, () => p.play('designe', to));
    this.after(m, 4.6, () => p.play('oui'));
    return true;
  }

  /** Ce qu'il propose, tenu bien en vue le temps que vous parlez. */
  private show(m: Mind<Anyone>): void {
    const { matter } = this.meeting.ware(m.person.who as Who);
    if (m.shown === matter.key) return;
    m.shown = matter.key;
    const object = this.items.mesh(matter);
    object.traverse((o) => (o.castShadow = true));
    m.person.carry(object);
  }
}
