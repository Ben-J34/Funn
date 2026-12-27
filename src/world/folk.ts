import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import { FOLK, Meeting, type Bond, type Reply, type Who } from '../survival/meeting';
import type { Items, Pickup } from './items';
import { HEARTH } from './grande';
import type { Person } from './people';
import { findWay, wrap } from './steer';
import { heightAt, slopeAt } from './terrain';
import { FURNITURE, SLAB } from './traces';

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
/** Portée d'une main tendue, et distance à laquelle on se laisse approcher tant qu'on se méfie. */
const REACH = 2.6, WARY = 8.5;
/** Un présent rend plus hardi. */
const BOLD = 4.5;
/** Il faut s'être éloigné de la pierre plate pour que l'on vienne y voir. */
const LEAVE = 6.5;

export interface Visitor { eye: THREE.Vector3; forward: THREE.Vector3; running: boolean; night: boolean }
/** Ce que le jeu doit savoir : une découverte à noter, un son à jouer. */
export type News = 'muet' | 'rencontre' | 'amitie' | 'prendre';

interface Mind { person: Person; next: number; spot: number; shown: string | null; hailed: boolean; later: { at: number; run: () => void }[] }

export class Folk {
  readonly meeting: Meeting;
  private readonly minds: Mind[];
  /** D'où l'on observe : un cercle à la lisière, là où l'on peut se tenir. */
  private readonly posts: [number, number][] = [];
  private time = 0;
  /** Le veilleur est en vue. */
  private watching = false;
  /** Trop bousculé pour venir à la pierre avant cet instant. */
  private shy = 0;
  private errand: 'aller' | 'prendre' | null = null;
  private readonly eye = new THREE.Vector3();
  onNews: (n: News) => void = () => {};

  constructor(people: Person[], private readonly items: Items, private readonly solid: (x: number, z: number, reach: number) => boolean, bond?: Bond) {
    this.meeting = new Meeting(bond);
    this.minds = people.map((person) => ({ person, next: 0, spot: 0, shown: null, hailed: false, later: [] }));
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

  private hide(m: Mind): void {
    m.person.group.visible = false;
    m.person.route.stop();
  }

  /** Eau, pente ou rocher : ne change pas, donc calculé une fois par case de 25 cm. */
  private readonly known = new Map<number, boolean>();
  private rough(x: number, z: number): boolean {
    const i = Math.round(x * 4), j = Math.round(z * 4), key = i * 10007 + j;
    let r = this.known.get(key);
    if (r === undefined) {
      [x, z] = [i / 4, j / 4];
      const h = heightAt(x, z);
      this.known.set(key, (r = h < 0.35 || slopeAt(x, z) > 0.8 || this.items.groundAt(x, z) > h + 0.3));
    }
    return r;
  }

  /** Sol où l'on ne marche pas : eau, pente, arbre, rocher, ouvrage, meuble. */
  private closed(x: number, z: number, pad = 0): boolean {
    if (this.rough(x, z) || this.solid(x, z, 0.3 + pad)) return true;
    return FURNITURE.some(({ ax, az, bx, bz, thick }) => {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < thick + pad;
    });
  }

  /** Se met en route, en contournant ce qui ne bouge pas. */
  private go(p: Person, x: number, z: number): void {
    // Avec un peu de marge d'abord : un chemin qui frôle une bûche s'y accroche.
    const plan = (pad: number) => findWay(p.at.x, p.at.z, x, z, (a, b) => this.closed(a, b, pad));
    p.route.to(x, z, plan(0.2) ?? plan(0) ?? []);
  }

  private blocked(self: Person): (x: number, z: number) => boolean {
    return (x, z) => Math.hypot(x - this.eye.x, z - this.eye.z) < 0.75 || this.minds.some(({ person: p }) => p !== self && p.group.visible && Math.hypot(p.at.x - x, p.at.z - z) < 0.6) || this.closed(x, z);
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

  /** L'habitant à qui l'on fait face, à portée de main. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): Who | null {
    if (!this.welcome) return null;
    let best: Who | null = null, score = 0.82;
    for (const { person: p } of this.minds) {
      const x = p.at.x - eye.x, z = p.at.z - eye.z, d = Math.hypot(x, z);
      if (!p.group.visible || d > REACH) continue;
      const aim = (x * forward.x + z * forward.z) / (d * (Math.hypot(forward.x, forward.z) || 1));
      if (aim > score) [score, best] = [aim, p.who];
    }
    return best;
  }

  private mind(who: Who): Mind {
    return this.minds.find((m) => m.person.who === who)!;
  }

  /** Salut du joueur : on répond, puis on mime ce qui manque. */
  greet(who: Who, days: number): Reply {
    const m = this.mind(who), r = this.meeting.greet(who, days);
    this.attend(m);
    this.after(m, m.person.play('salut'), () => m.person.play(r.sign));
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

  private attend(m: Mind): void {
    m.person.route.stop();
    m.next = this.time + 14;
    m.later.length = 0;
  }
  private after(m: Mind, seconds: number, run: () => void): void {
    m.later.push({ at: this.time + seconds, run });
  }

  /** Un projectile passe-t-il à travers quelqu'un ? */
  hitBy(p: THREE.Vector3): boolean {
    const hit = this.minds.some(({ person: { group, at } }) => group.visible && Math.hypot(at.x - p.x, at.z - p.z) < 0.32 && p.y > group.position.y && p.y < group.position.y + 1.8);
    if (hit) this.scatter();
    return hit;
  }

  /** Ils ne rendent pas les coups : ils s'en vont. */
  private scatter(): void {
    this.meeting.hurt();
    this.shy = this.time + 90;
    this.errand = null;
    for (const m of this.minds) {
      m.later.length = 0;
      m.person.play('recul');
      this.flee(m);
    }
  }

  private flee(m: Mind): void {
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

  /** Repousse le joueur : on ne traverse personne. */
  block(p: THREE.Vector3): void {
    for (const { person: { group, at } } of this.minds) {
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
      if (group.visible && d < 0.55 && d > 1e-4) [p.x, p.z] = [at.x + (dx / d) * 0.55, at.z + (dz / d) * 0.55];
    }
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
    for (const m of this.minds) {
      for (let i = m.later.length - 1; i >= 0; i--) if (m.later[i].at <= this.time) m.later.splice(i, 1)[0].run();
      if (m.person.group.visible) m.person.update(dt, v.eye, this.blocked(m.person));
    }
  }

  private seen(v: Visitor, x: number, z: number): boolean {
    const dx = x - v.eye.x, dz = z - v.eye.z, d = Math.hypot(dx, dz);
    return d < 34 && (dx * v.forward.x + dz * v.forward.z) / (d * (Math.hypot(v.forward.x, v.forward.z) || 1)) > 0.35;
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

  /** L'accueil : chacun vaque autour du feu, se tourne vers qui s'approche, et montre ce qu'il propose. */
  private dwell(v: Visitor, near: number): void {
    this.watching = false;
    let first = true;
    for (const m of this.minds) {
      const p = m.person, { at } = p, places = PLACES[p.who], place = places[m.spot % places.length], x = HEARTH.x + place[0], z = HEARTH.z + place[1];
      if (!p.group.visible) {
        // Jamais d'apparition sous les yeux : d'une lisière cachée si l'on est déjà là, à sa place sinon.
        const from = near > 36 ? ([x, z] as [number, number]) : this.posts.filter((q) => !this.seen(v, ...q) && Math.hypot(q[0] - v.eye.x, q[1] - v.eye.z) > 9)[0];
        if (!from) continue;
        p.stand(...from, place[2]);
        p.group.visible = true;
        m.next = this.time + 20;
        p.pace = 1.05;
        this.go(p, x, z);
      }
      const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z), talk = gap < 4.2;
      if (talk && first) this.onNews('rencontre');
      if (talk) {
        first = false;
        p.route.stop();
        m.next = Math.max(m.next, this.time + 4);
        p.face = Math.atan2(v.eye.x - at.x, v.eye.z - at.z);
        if (!m.hailed && gap < 3.6) {
          m.hailed = true;
          p.play('salut');
        }
        this.show(m);
        continue;
      }
      if (gap > 9) m.hailed = m.hailed && gap < 25;
      if (this.time > m.next) {
        // La nuit, tout le monde revient au feu.
        m.spot = v.night ? 0 : (m.spot + 1 + (Math.floor(this.time) % 2)) % places.length;
        m.next = this.time + 22 + ((this.time * 7.3 + FOLK.indexOf(p.who) * 11) % 30);
        p.pace = p.who === 'ancienne' ? 0.75 : 1;
        this.go(p, HEARTH.x + places[m.spot][0], HEARTH.z + places[m.spot][1]);
      }
      p.face = gap < 9 ? Math.atan2(v.eye.x - at.x, v.eye.z - at.z) : place[2];
    }
  }

  /** Ce qu'il propose, tenu bien en vue. */
  private show(m: Mind): void {
    const { matter } = this.meeting.ware(m.person.who);
    if (m.shown === matter.key || m.person.busy) return;
    m.shown = matter.key;
    const object = this.items.mesh(matter);
    object.traverse((o) => (o.castShadow = true));
    m.person.carry(object);
  }
}
