import * as THREE from 'three/webgpu';
import type { Items } from './items';
import type { Person, Soul } from './people';
import type { Gesture } from './signs';
import { findWay } from './steer';
import { heightAt, slopeAt } from './terrain';
import { FURNITURE } from './traces';
import { between, dice, pick, reply, spell, talk, temper, type Temper, type Whim } from './whims';

export interface Visitor { eye: THREE.Vector3; forward: THREE.Vector3; running: boolean; night: boolean }
export type Solid = (x: number, z: number, reach: number) => boolean;
export interface Mind<S extends Soul> { person: Person<S>; next: number; spot: number; shown: string | null; hailed: boolean; later: { at: number; run: () => void }[];
  temper: Temper; whim: Whim | null;
  /** Prochaine manie, et la dernière. */
  idle: number; last: Gesture | null;
  /** À quelle distance il s'arrête pour toi, et jusqu'à quand il attend. */
  near: number; patience: number;
  /** Avec qui il cause, et jusqu'à quand ; `lead` mène la conversation. */
  mate: Mind<S> | null; until: number; lead: boolean;
  /** Là où l'a mené une flânerie. */
  stay: { x: number; z: number; yaw: number } | null }

/** Portée d'une main tendue. */
const REACH = 2.6;

/** Ce que partagent les gens du foyer et ceux du village : marcher sans rien traverser, se faire face, agir plus tard. */
export abstract class Company<S extends Soul> {
  protected readonly minds: Mind<S>[] = [];
  protected time = 0;
  /** Le joueur. */
  protected readonly eye = new THREE.Vector3();

  constructor(protected readonly items: Items, private readonly solid: Solid) {}

  protected join(person: Person<S>): Mind<S> {
    const m: Mind<S> = { person, next: 0, spot: Math.floor(dice.roll() * 8), shown: null, hailed: false, later: [], temper: temper(person.who), whim: null, idle: 0, last: null, near: between(3, 4.6), patience: 0, mate: null, until: 0, lead: false, stay: null };
    this.minds.push(m);
    return m;
  }

  protected hide(m: Mind<S>): void {
    m.person.group.visible = false;
    m.person.route.stop();
    this.part(m);
    m.stay = null;
  }

  private late: boolean | null = null;
  /** À la tombée du soir comme au matin, chacun change d'occupation, pas tous à la fois. */
  protected turnDay(night: boolean): void {
    if (night === this.late) return;
    this.late = night;
    for (const m of this.minds) {
      this.part(m);
      m.stay = null;
      m.next = Math.min(m.next, this.time + between(1, 14));
    }
  }

  /** L'allure du moment : la sienne, jamais tout à fait la même. */
  protected gait(m: Mind<S>, k = 1): void {
    m.person.pace = m.temper.brisk * k * between(0.88, 1.12);
  }

  /** Flâne jusqu'à un coin libre des environs. Faux si rien ne s'offre. */
  protected stroll(m: Mind<S>, x: number, z: number, reach: number): boolean {
    for (let i = 0, tried = 0; i < 12 && tried < 3; i++) {
      const a = dice.roll() * 6.283, r = between(0.35, 1) * reach, to = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: a + between(-0.8, 0.8) };
      // Ni au ras d'un obstacle, ni au pied d'un ponton : d'autres doivent passer.
      if (this.closed(to.x, to.z, 0.35) || this.narrow(to.x, to.z) || Math.hypot(to.x - this.eye.x, to.z - this.eye.z) < 2.5 || this.minds.some((o) => o !== m && Math.hypot(o.person.at.x - to.x, o.person.at.z - to.z) < 1.4)) continue;
      tried++;
      const way = this.path(m.person.at.x, m.person.at.z, to.x, to.z);
      if (!way) continue;
      m.person.route.to(to.x, to.z, way);
      m.stay = to;
      return true;
    }
    return false;
  }

  private narrow(x: number, z: number): boolean {
    return [0, 1, 2, 3, 4, 5].some((k) => this.planks(x + Math.sin(k * 1.05) * 1.3, z + Math.cos(k * 1.05) * 1.3));
  }

  /** Va causer avec quelqu'un de libre ; `walk` faux : seulement avec un voisin immédiat. */
  protected converse(m: Mind<S>, walk: boolean): boolean {
    const { at } = m.person, gap = (o: Mind<S>) => Math.hypot(o.person.at.x - at.x, o.person.at.z - at.z);
    const o = this.minds.filter((q) => q !== m && !q.mate && q.person.group.visible && !q.person.route.walking && gap(q) < (walk ? 16 : 3.4) && Math.hypot(q.person.at.x - this.eye.x, q.person.at.z - this.eye.z) > q.near).sort((a, b) => gap(a) - gap(b))[0];
    if (!o) return false;
    const d = gap(o) || 1, { x, z } = o.person.at;
    if (d > 1.7 && walk) {
      const spot = [0, 0.6, -0.6, 1.2, -1.2].map((k) => {
        const a = Math.atan2(at.x - x, at.z - z) + k;
        return [x + Math.sin(a) * 1.15, z + Math.cos(a) * 1.15] as const;
      }).find(([a, b]) => !this.closed(a, b, 0.1) && (this.planks(x, z) || !this.narrow(a, b)));
      if (!spot || !this.go(m.person, ...spot)) return false;
    }
    [m.mate, o.mate, m.lead, o.lead] = [o, m, true, false];
    m.until = o.until = this.time + spell(14, 40);
    m.idle = this.time + between(0.4, 1.2);
    return true;
  }

  /** On se quitte : chacun reprend le fil de sa journée, pas au même instant. */
  protected part(m: Mind<S>): void {
    for (const q of [m, m.mate]) if (q) {
      q.mate = null;
      q.lead = false;
      q.next = Math.min(q.next, this.time + between(1, 7));
    }
  }

  /** Une conversation : l'un parle avec les mains, l'autre écoute, approuve, rit ou se tait. */
  protected chatting(m: Mind<S>): boolean {
    const o = m.mate;
    if (!o) return false;
    const a = m.person, b = o.person, far = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z), walking = a.route.walking || b.route.walking;
    if (this.time > m.until || !b.group.visible || (!walking && far > 3.6)) {
      this.part(m);
      return false;
    }
    if (!a.route.walking) a.face = Math.atan2(b.at.x - a.at.x, b.at.z - a.at.z);
    if (!m.lead || walking || this.time < m.idle) return true;
    const [one, two] = dice.roll() < 0.5 ? [m, o] : [o, m], long = one.person.play((one.last = talk(one.last))), back = reply();
    if (back) this.after(two, long * between(0.4, 1), () => two.mate && !two.person.busy && two.person.play(back));
    m.idle = this.time + long + between(0.5, 2.6);
    return true;
  }

  /** De temps en temps, une manie : s'étirer, scruter le large, croiser les bras. */
  protected fidget(m: Mind<S>, fire = false): void {
    const p = m.person;
    if (p.busy || p.route.walking) return;
    if (!m.idle || m.idle < this.time - 30) m.idle = this.time + spell(2, 12);
    if (this.time < m.idle) return;
    m.last = pick<Gesture>(fire ? { chauffe: 6, ...m.temper.habits } : m.temper.habits, m.last);
    m.idle = this.time + (m.last ? p.play(m.last) : 0) + spell(4, 22) / m.temper.fidget;
  }

  /** Marche à tes côtés, ou vient jusqu'à toi. Vrai une fois arrivé. */
  protected escort(m: Mind<S>, side: number): boolean {
    const p = m.person, dx = p.at.x - this.eye.x, dz = p.at.z - this.eye.z, d = Math.hypot(dx, dz) || 1;
    if (d < side + 0.9) {
      p.route.stop();
      p.face = Math.atan2(-dx, -dz);
      return true;
    }
    if (this.time < m.idle) return false;
    m.idle = this.time + 1.1;
    p.pace = Math.min(1.9, m.temper.brisk * (d > 6 ? 1.6 : 1.15));
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const a = Math.atan2(dx, dz) + turn, x = this.eye.x + Math.sin(a) * side, z = this.eye.z + Math.cos(a) * side;
      if (!this.closed(x, z, 0.1) && this.go(p, x, z)) break;
    }
    return false;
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

  /** Planches où l'on marche au-dessus de l'eau. */
  protected planks: (x: number, z: number) => boolean = () => false;

  /** Sol où l'on ne marche pas : eau, pente, arbre, rocher, ouvrage, meuble. */
  protected closed(x: number, z: number, pad = 0): boolean {
    if (this.planks(x, z)) return false;
    if (this.rough(x, z) || this.solid(x, z, 0.3 + pad)) return true;
    return FURNITURE.some(({ ax, az, bx, bz, thick }) => {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < thick + pad;
    });
  }

  /** Avec un peu de marge d'abord : un chemin qui frôle une bûche s'y accroche. */
  protected path(ax: number, az: number, bx: number, bz: number): [number, number][] | null {
    const plan = (pad: number) => findWay(ax, az, bx, bz, (a, b) => this.closed(a, b, pad));
    return plan(0.2) ?? plan(0);
  }

  /** Se met en route, en contournant ce qui ne bouge pas. Faux si rien n'y mène. */
  protected go(p: Person<S>, x: number, z: number): boolean {
    const way = this.path(p.at.x, p.at.z, x, z);
    p.route.to(x, z, way ?? []);
    return way !== null;
  }

  private blocked(self: Person<S>): (x: number, z: number) => boolean {
    return (x, z) => Math.hypot(x - this.eye.x, z - this.eye.z) < 0.75 || this.minds.some(({ person: p }) => p !== self && p.group.visible && Math.hypot(p.at.x - x, p.at.z - z) < 0.6) || this.closed(x, z);
  }

  /** Celui à qui l'on fait face, à portée de main. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): S | null {
    let best: S | null = null, score = 0.82;
    for (const { person: p } of this.minds) {
      const x = p.at.x - eye.x, z = p.at.z - eye.z, d = Math.hypot(x, z);
      if (!p.group.visible || d > REACH) continue;
      const aim = (x * forward.x + z * forward.z) / (d * (Math.hypot(forward.x, forward.z) || 1));
      if (aim > score) [score, best] = [aim, p.who];
    }
    return best;
  }

  protected after(m: Mind<S>, seconds: number, run: () => void): void {
    m.later.push({ at: this.time + seconds, run });
  }

  /** Celui qu'un projectile traverse. */
  protected struck(p: THREE.Vector3): Mind<S> | null {
    return this.minds.find(({ person: { group, at } }) => group.visible && Math.hypot(at.x - p.x, at.z - p.z) < 0.32 && p.y > group.position.y && p.y < group.position.y + 1.8) ?? null;
  }

  /** Repousse le joueur : on ne traverse personne. */
  block(p: THREE.Vector3): void {
    for (const { person: { group, at } } of this.minds) {
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
      if (group.visible && d < 0.55 && d > 1e-4) [p.x, p.z] = [at.x + (dx / d) * 0.55, at.z + (dz / d) * 0.55];
    }
  }

  /** Ce qui était remis à plus tard, puis le mouvement de chacun. */
  protected animate(dt: number): void {
    for (const m of this.minds) {
      const { at, route } = m.person;
      // Quelqu'un piétine devant lui : il s'écarte.
      if (!route.walking && !m.mate && this.minds.some(({ person: p }) => p.route.walking && p.at.speed < 0.05 && Math.hypot(p.at.x - at.x, p.at.z - at.z) < 0.95)) m.next = Math.min(m.next, this.time + 1);
      for (let i = m.later.length - 1; i >= 0; i--) if (m.later[i].at <= this.time) m.later.splice(i, 1)[0].run();
      if (m.person.group.visible) m.person.update(dt, this.eye, this.blocked(m.person));
    }
  }

  /** Le joueur est-il venu pour lui ? Tout près et face à lui, il attend le temps qu'il faut. */
  protected sought(m: Mind<S>, v: Visitor, gap: number): boolean {
    const { at } = m.person, dx = at.x - v.eye.x, dz = at.z - v.eye.z;
    return gap < REACH && dx * v.forward.x + dz * v.forward.z > 0.75 * gap * Math.hypot(v.forward.x, v.forward.z);
  }

  protected seen(v: Visitor, x: number, z: number): boolean {
    const dx = x - v.eye.x, dz = z - v.eye.z, d = Math.hypot(dx, dz);
    return d < 34 && (dx * v.forward.x + dz * v.forward.z) / (d * (Math.hypot(v.forward.x, v.forward.z) || 1)) > 0.35;
  }
}
