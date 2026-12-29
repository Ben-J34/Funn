import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import { Meeting, type Bond, type Reply, type Who } from '../survival/meeting';
import type { Items, Pickup } from './items';
import { HEARTH, RUINS, VOLCANO } from './grande';
import type { Person } from './people';
import { Company, type Mind, type Solid, type Visitor } from './company';
import { wrap } from './steer';
import { heightAt } from './terrain';
import { SLAB } from './traces';
import { between, dice, hello, spell, whim } from './whims';

/**
 * Les trois habitants ensemble : où ils se tiennent, quand ils s'approchent, comment ils répondent.
 * Les règles (confiance, manques, troc) sont dans `survival/meeting.ts`.
 */
type Spot = readonly [x: number, z: number, yaw: number];
/** Places de chacun autour du foyer, relatives à lui ; la première est celle du soir. */
const PLACES: Record<Who, Spot[]> = {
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
export type News = 'muet' | 'rencontre' | 'amitie' | 'prendre';

export class Folk extends Company<Who> {
  readonly meeting: Meeting;
  /** D'où l'on observe : un cercle à la lisière, là où l'on peut se tenir. */
  private readonly posts: [number, number][] = [];
  /** Le veilleur est en vue. */
  private watching = false;
  /** Trop bousculé pour venir à la pierre avant cet instant. */
  private shy = 0;
  private errand: 'aller' | 'prendre' | null = null;
  onNews: (n: News) => void = () => {};

  constructor(people: Person<Who>[], items: Items, solid: Solid, bond?: Bond) {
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
  facing(eye: THREE.Vector3, forward: THREE.Vector3): Who | null {
    return this.welcome ? super.facing(eye, forward) : null;
  }
  private mind(who: Who): Mind<Who> {
    return this.minds.find((m) => m.person.who === who)!;
  }

  /** Salut du joueur : on répond, puis on mime ce qui manque. */
  greet(who: Who, days: number): Reply {
    const m = this.mind(who), r = this.meeting.greet(who, days);
    this.attend(m);
    this.after(m, m.person.play(hello(this.friendly, false)), () => m.person.play(r.sign));
    return r;
  }

  give(who: Who, matter: Matter): Reply {
    const m = this.mind(who), was = this.meeting.stage, r = this.meeting.give(who, matter);
    this.attend(m);
    const first = m.person.play(r.sign);
    if (r.back) {
      m.shown = null;
      m.person.carry(null);
      this.after(m, first + 0.4, () => m.person.play(this.meeting.need(who).sign));
    }
    if (was !== 'amitie' && this.meeting.stage === 'amitie') this.onNews('amitie');
    return r;
  }

  private get friendly(): boolean {
    return this.meeting.stage === 'amitie';
  }

  private attend(m: Mind<Who>): void {
    this.part(m);
    m.whim = 'poste';
    m.person.route.stop();
    m.next = m.patience = this.time + between(11, 17);
    m.later.length = 0;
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
      m.later.length = 0;
      m.person.play('recul');
      this.flee(m);
    }
  }

  private flee(m: Mind<Who>): void {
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

  update(dt: number, v: Visitor): void {
    if (!this.minds.length) return;
    this.time += dt;
    this.eye.copy(v.eye);
    const near = Math.hypot(v.eye.x - HEARTH.x, v.eye.z - HEARTH.z), away = near > FAR;
    if (away) {
      // Loin des yeux : chacun reprendra sa place.
      for (const m of this.minds) {
        this.hide(m);
        m.hailed = false;
      }
      this.watching = false;
      this.errand = null;
      return;
    }
    // Un présent retrouvé après un rechargement est posé au sol : on le remet sur la pierre.
    const gift = this.gift();
    if (gift) this.raise(gift);
    if (this.welcome) this.dwell(v, near);
    else this.watch(v, gift);
    this.animate(dt);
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
  private linger(m: Mind<Who>): void {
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

  /** L'accueil : chacun vaque à sa guise, s'arrête pour qui s'approche, et montre ce qu'il propose. */
  private dwell(v: Visitor, near: number): void {
    this.watching = false;
    this.turnDay(v.night);
    for (const m of this.minds) {
      const p = m.person, { at } = p, places = PLACES[p.who], spot = places[v.night ? 0 : m.spot % places.length];
      const place = m.stay ?? { x: HEARTH.x + spot[0], z: HEARTH.z + spot[1], yaw: spot[2] };
      if (!p.group.visible) {
        // Jamais d'apparition sous les yeux : d'une lisière cachée si l'on est déjà là, à sa place sinon.
        const from = near > 36 ? ([place.x, place.z] as [number, number]) : this.posts.filter((q) => !this.seen(v, ...q) && Math.hypot(q[0] - v.eye.x, q[1] - v.eye.z) > 9)[0];
        if (!from) continue;
        p.stand(...from, place.yaw);
        p.group.visible = true;
        m.next = this.time + spell(8, 35);
        this.gait(m);
        this.go(p, place.x, place.z);
      }
      const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z), face = Math.atan2(v.eye.x - at.x, v.eye.z - at.z);
      if (gap < 4.2) this.onNews('rencontre');
      if (gap > 12) m.hailed = false;
      if (this.along(m, v, near)) continue;
      if (!m.hailed && gap < m.near) this.hail(m, v);
      if (gap < m.near + 0.4 && (this.time < m.patience || this.sought(m, v, gap))) {
        if (m.mate) this.part(m);
        p.route.stop();
        m.next = Math.max(m.next, this.time + between(2, 5));
        p.face = face;
        this.show(m);
        continue;
      }
      if (this.chatting(m)) continue;
      if (this.time > m.next) this.wander(m, v);
      if (p.route.walking) continue;
      p.face = place.yaw;
      this.fidget(m, v.night || (!m.stay && m.spot % places.length === 0));
    }
  }

  /** Il t'a vu : un geste, pas toujours le même ni tout de suite. En chemin, il lui arrive de ne pas s'arrêter. */
  private hail(m: Mind<Who>, v: Visitor): void {
    const p = m.person, passing = p.route.walking && dice.roll() < 0.35, sign = passing ? 'oui' : hello(this.friendly, v.running);
    m.hailed = true;
    m.patience = passing ? 0 : this.time + spell(7, 22);
    m.near = between(3, 4.6);
    this.after(m, between(0.1, 1.1), () => p.play(sign));
  }

  /** Ce qu'il fait maintenant de sa journée. */
  private wander(m: Mind<Who>, v: Visitor): void {
    const p = m.person, { at } = p, gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z);
    m.whim = whim(m.temper, { night: v.night, company: gap > m.near && gap < 13, friend: this.friendly }, m.whim);
    // Le soir, on rentre d'abord.
    if (v.night && Math.hypot(at.x - HEARTH.x, at.z - HEARTH.z) > 3) m.whim = 'poste';
    m.next = this.time + spell(16, 60);
    this.gait(m);
    if (m.whim === 'suivre' || m.whim === 'montrer') {
      m.stay = null;
      m.idle = 0;
      m.until = this.time + (m.whim === 'suivre' ? spell(18, 45) : 16);
      return;
    }
    if (m.whim === 'causer' && this.converse(m, !v.night)) return void (m.stay = v.night ? null : { x: at.x, z: at.z, yaw: at.yaw });
    if (m.whim === 'flaner' && this.stroll(m, HEARTH.x, HEARTH.z, 9)) return;
    const places = PLACES[p.who];
    m.stay = null;
    m.spot = v.night ? 0 : m.spot + 1 + Math.floor(dice.roll() * (places.length - 1));
    const [x, z] = places[m.spot % places.length];
    this.go(p, HEARTH.x + x, HEARTH.z + z);
  }

  /** Un ami t'emboîte le pas, ou vient te montrer du doigt un lieu qui vaut le détour. */
  private along(m: Mind<Who>, v: Visitor, near: number): boolean {
    if (m.whim !== 'suivre' && m.whim !== 'montrer') return false;
    if (this.time > m.until || near > 24 || v.night) {
      m.whim = null;
      m.next = this.time;
      return false;
    }
    const p = m.person, there = this.escort(m, m.whim === 'suivre' ? 2.1 : 2.6);
    if (!there || m.whim === 'suivre') return true;
    const to = dice.roll() < 0.6 ? RUINS : VOLCANO, yaw = Math.atan2(to.x - p.at.x, to.z - p.at.z);
    // Il se tourne vers le lieu, le bras tendu, puis revient à toi.
    m.whim = 'poste';
    m.hailed = true;
    m.patience = 0;
    m.next = this.time + 9;
    m.stay = { x: p.at.x, z: p.at.z, yaw };
    p.face = yaw;
    this.after(m, 1.1, () => p.play('designe'));
    this.after(m, 4.4, () => p.play('oui'));
    return true;
  }

  /** Ce qu'il propose, tenu bien en vue. */
  private show(m: Mind<Who>): void {
    const { matter } = this.meeting.ware(m.person.who);
    if (m.shown === matter.key || m.person.busy) return;
    m.shown = matter.key;
    const object = this.items.mesh(matter);
    object.traverse((o) => (o.castShadow = true));
    m.person.carry(object);
  }
}
