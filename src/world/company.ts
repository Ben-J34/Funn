import * as THREE from 'three/webgpu';
import type { Items } from './items';
import type { Matter } from '../craft/matter';
import type { Who } from '../survival/meeting';
import type { Visit } from '../survival/ties';
import type { Guest } from '../survival/village';
import type { KinId } from '../survival/kin';
import { bladeOf, garbOf, toolOf } from '../survival/customs';
import { choose, ease, fond, grow, wants, type Chore, type Step, type Wants } from './agenda';
import type { Person } from './people';
import { SIGNS, type Gesture } from './signs';
import { seekWay } from './steer';
import { HEARTH } from './grande';
import { isle } from './isle';
import { heightAt, slopeAt } from './terrain';
import { FURNITURE } from './traces';
import { between, dice, heed, pick, reply, spell, talk, temper, type Temper } from './whims';

export interface Visitor { eye: THREE.Vector3; forward: THREE.Vector3; running: boolean; night: boolean; /** Pluie, de 0 à 1. */ rain?: number; /** Bêtes en vue : on les suit parfois des yeux. */ wild?: readonly THREE.Vector3[] }
export type Solid = (x: number, z: number, reach: number) => boolean;
export type Anyone = Who | Guest | KinId;
/** Ce que montrent ses mains, l'un après l'autre : un geste, ou un lieu désigné du doigt. */
export type Told = Gesture | { x: number; z: number };
/** Quelqu'un qui te rejoint : seulement après que tu lui as parlé. */
type Escort = 'suivre' | 'montrer';
export interface Mind<S extends Anyone> {
  person: Person<S>; next: number; shown: string | null; later: { at: number; run: () => void }[];
  temper: Temper;
  /** Ce dont il a envie, et ce qu'il fait : l'occupation, l'étape, son début et sa fin une fois sur place. */
  wants: Wants; chore: { it: Chore; step: number; since: number; until: number; tries: number } | null; did: string | null;
  /** Ce qu'il transporte pour sa tâche. */
  load: Matter | null;
  /** Prochaine manie, et la dernière. */
  idle: number; last: Gesture | null;
  /** Jusqu'à quand il t'écoute : nul tant que tu ne lui as rien dit. */
  patience: number; whim: Escort | null;
  /** Ce qu'il vient de demander par gestes : il le remontre à qui reste planté là. */
  plea: Told[] | null;
  /** Coup d'œil en cours, vers qui, et s'il t'a déjà vu. */
  glance: number; toward: THREE.Vector3 | null; noticed: boolean;
  /** Avec qui il cause, et jusqu'à quand ; `lead` mène la conversation. */
  mate: Mind<S> | null; until: number; lead: boolean; met: number;
  /** Où il est : chez lui, ou en visite. */
  host: Company<S>; visit: Visit | null; leaving: boolean }

/** Secondes que prend un geste, pour qui ne se presse pas. */
const lasting = (t: Told): number => SIGNS[typeof t === 'string' ? t : 'designe'].seconds;
/** Portée d'une main tendue. */
const REACH = 2.6;
/** En s'éloignant autant, on met fin à la conversation. */
const LEAVE = 5.5;
/** Accroupi tout à fait : de combien le bassin descend, en mètres. */
export const SQUAT = 0.52;
/** Places examinées par image, au plus, pour chercher les chemins. */
const QUOTA = 200;

/** Ce que partagent les gens du foyer et ceux du village : marcher sans rien traverser, se faire face, agir plus tard. */
export abstract class Company<S extends Anyone> {
  protected readonly minds: Mind<S>[] = [];
  protected time = 0;
  /** Le joueur. */
  protected readonly eye = new THREE.Vector3();

  constructor(protected readonly items: Items, private readonly solid: Solid) {}

  /** Tous ceux de cette maison, même partis en visite. */
  private readonly roster: Mind<S>[] = [];
  /** Tous ceux de cette maison, où qu'ils soient. */
  get people(): Person<S>[] {
    return this.roster.map((m) => m.person);
  }
  protected join(person: Person<S>): Mind<S> {
    const m: Mind<S> = { person, next: 0, shown: null, later: [], temper: temper(person.who), wants: wants(), chore: null, did: null, load: null, idle: 0, last: null, patience: 0, whim: null, plea: null, glance: 0, toward: null, noticed: false, mate: null, until: 0, lead: false, met: 0, host: this, visit: null, leaving: false };
    this.minds.push(m);
    this.roster.push(m);
    return m;
  }
  protected mind(who: S): Mind<S> {
    return this.roster.find((m) => m.person.who === who) ?? this.minds.find((m) => m.person.who === who)!;
  }

  protected hide(m: Mind<S>): void {
    m.person.group.visible = false;
    m.person.route.stop();
    this.part(m);
    this.drop(m);
    m.patience = 0;
    m.whim = null;
    m.noticed = false;
  }

  private late: boolean | null = null;
  /** À la tombée du soir comme au matin, chacun change d'occupation, pas tous à la fois. */
  protected turnDay(night: boolean): void {
    if (night === this.late) return;
    this.late = night;
    for (const m of this.minds) {
      if (m.leaving) continue;
      this.part(m);
      this.drop(m);
      m.next = this.time + between(1, 14);
    }
  }

  /** L'allure du moment : la sienne, jamais tout à fait la même. */
  protected gait(m: Mind<S>, k = 1): void {
    m.person.pace = m.temper.brisk * k * between(0.88, 1.12);
  }

  /** Un coin libre des environs où l'on peut se tenir ; `fit` pose ses conditions. Null si rien ne s'offre. */
  protected corner(x: number, z: number, low: number, high: number, fit: (x: number, z: number) => boolean = () => true, tries = 14): { x: number; z: number } | null {
    for (let i = 0; i < tries; i++) {
      const a = dice.roll() * 6.283, r = between(low, high), to = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      // Ni au ras d'un obstacle, ni au pied d'un ponton : d'autres doivent passer.
      if (!this.closed(to.x, to.z, 0.35) && [0, 1.57, 3.14, 4.71].every((k) => !this.rough(to.x + Math.sin(k) * 0.4, to.z + Math.cos(k) * 0.4)) && !this.narrow(to.x, to.z) && fit(to.x, to.z)) return to;
    }
    return null;
  }
  /** Juste à côté d'une chose, tourné vers elle. */
  protected beside(x: number, z: number, reach: number): { x: number; z: number; yaw: number } | null {
    const start = dice.roll() * 6.283;
    for (let r = reach; r < reach + 0.9; r += 0.3) for (let k = 0; k < 10; k++) {
      const a = start + k * 0.628, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (!this.closed(px, pz, 0.1) && !this.taken(px, pz)) return { x: px, z: pz, yaw: a + Math.PI };
    }
    return null;
  }
  /** Quelqu'un y est, ou s'y rend. */
  protected taken(x: number, z: number, self: Mind<S> | null = null): boolean {
    return this.minds.some((o) => {
      const s = o.chore?.it.steps[o.chore.step];
      return o !== self && o.person.group.visible && (Math.hypot(o.person.at.x - x, o.person.at.z - z) < 0.8 || (!!s && Math.hypot(s.x - x, s.z - z) < 0.8));
    });
  }

  private narrow(x: number, z: number): boolean {
    return [0, 1, 2, 3, 4, 5].some((k) => this.planks(x + Math.sin(k * 1.05) * 1.3, z + Math.cos(k * 1.05) * 1.3));
  }

  /** Va causer avec quelqu'un de libre ; `walk` faux : seulement avec un voisin immédiat. */
  protected converse(m: Mind<S>, walk: boolean): boolean {
    const { at } = m.person, gap = (o: Mind<S>) => Math.hypot(o.person.at.x - at.x, o.person.at.z - at.z);
    const o = this.minds.filter((q) => q !== m && !q.mate && !q.leaving && !q.whim && this.time > q.patience && q.person.group.visible && !q.person.route.walking && gap(q) < (walk ? 22 : 3.4))
      .sort((a, b) => gap(a) / fond(m.person.who, a.person.who) - gap(b) / fond(m.person.who, b.person.who))[0];
    if (!o) return false;
    const d = gap(o) || 1, { x, z } = o.person.at;
    if (d > 1.7 && walk) {
      const spot = [0, 0.6, -0.6, 1.2, -1.2].map((k) => {
        const a = Math.atan2(at.x - x, at.z - z) + k;
        return [x + Math.sin(a) * 1.15, z + Math.cos(a) * 1.15] as const;
      }).find(([a, b]) => !this.closed(a, b, 0.1) && (this.planks(x, z) || !this.narrow(a, b)));
      if (!spot) return false;
      this.go(m.person, ...spot);
    }
    [m.mate, o.mate, m.lead, o.lead] = [o, m, true, false];
    for (const q of [m, o]) this.pause(q);
    // Entre gens qui s'aiment bien, on ne voit pas le temps passer.
    m.until = o.until = this.time + spell(14, 34) * Math.min(1.5, fond(m.person.who, o.person.who));
    m.idle = this.time + between(0.4, 1.2);
    return true;
  }

  /** On se quitte : chacun reprend le fil de sa journée, pas au même instant. */
  protected part(m: Mind<S>): void {
    for (const q of [m, m.mate]) if (q) {
      if (q.mate) ease(q.wants, { compagnie: 0.85 });
      q.mate = null;
      q.lead = false;
      q.next = this.time + between(0.4, 4);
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

  /** On lui parle : il laisse là ce qu'il faisait, se redresse, et te regarde. */
  protected attend(m: Mind<S>): void {
    this.part(m);
    this.pause(m);
    m.whim = null;
    m.person.route.stop();
    m.patience = this.time + between(9, 15);
    m.plea = null;
    m.later.length = 0;
  }
  /** Répond à qui lui parle, un geste après l'autre : sa réponse d'abord, puis ce qu'il a à dire. */
  answer(m: Mind<S>, ...told: (Told | null)[]): void {
    this.attend(m);
    const all = told.filter((t) => t !== null);
    if (all.includes('demande')) m.plea = all.slice(1);
    this.recite(m, all);
  }
  /** Enchaîne ses gestes en se laissant le temps d'être compris. */
  private recite(m: Mind<S>, all: Told[]): void {
    let long = 0;
    const tell = (t: Told) => (typeof t === 'string' ? m.person.play(t) : m.person.play('designe', t));
    for (const [i, t] of all.entries()) {
      const wait = long;
      if (!i) long += tell(t);
      else {
        this.after(m, wait, () => m.patience && tell(t));
        long += lasting(t) / 0.85;
      }
    }
    m.idle = this.time + long + between(1.6, 3.2);
    m.patience = Math.max(m.patience, this.time + long + between(6, 10));
  }
  /** Est-il avec toi ? Quand tu te tais ou que tu t'en vas, il retourne à ce qu'il faisait. */
  protected listening(m: Mind<S>, friend: boolean, night: boolean): boolean {
    if (!m.patience) return false;
    const p = m.person, dx = this.eye.x - p.at.x, dz = this.eye.z - p.at.z, gap = Math.hypot(dx, dz);
    if (this.time < m.patience && gap < LEAVE) {
      p.face = Math.atan2(dx, dz);
      if (p.busy || this.time < m.idle) return true;
      // Tu restes là sans comprendre : il remontre, une fois. Sinon il attend, sans se figer.
      const again = m.plea;
      m.plea = null;
      if (again) this.recite(m, again);
      else m.idle = this.time + p.play(heed()) + between(2, 5);
      return true;
    }
    m.patience = 0;
    m.plea = null;
    m.shown = null;
    this.bear(m);
    m.next = this.time + between(0.3, 1.2);
    ease(m.wants, { compagnie: 0.4 });
    // Un ami que l'on a salué prolonge parfois : quelques pas ensemble, ou un lieu à montrer.
    if (friend && !night && gap < 9 && dice.roll() < 0.3) {
      m.whim = dice.roll() < 0.5 ? 'suivre' : 'montrer';
      m.idle = 0;
      m.until = this.time + (m.whim === 'suivre' ? spell(15, 40) : 16);
    } else if (!p.busy) p.play('oui');
    return false;
  }

  /** Suspend sa tâche sans l'oublier. */
  private pause(m: Mind<S>): void {
    m.person.squat = 0;
    if (!m.chore) return;
    m.chore.since = 0;
    m.chore.tries = 0;
  }
  /** Abandonne sa tâche, et pose ce qu'il portait. */
  protected drop(m: Mind<S>): void {
    m.chore = null;
    m.load = null;
    m.person.squat = 0;
    m.person.hold(null);
    m.person.wield(false);
    this.bear(m);
  }
  /** Le met à la mode de son époque, quand on ne regarde pas : on ne se change pas en public. `later` : attendre d'être hors de vue. */
  protected attire(p: Person<S>, seed: number, era: number, later: boolean): void {
    const key = `${seed},${era}`;
    if (p.garb === key || (later && p.garb !== null)) return;
    p.garb = key;
    p.dress(garbOf(seed, p.who, era), bladeOf(era), this.items);
    p.equip(toolOf(p.who, era), this.items);
  }
  /** Montre dans sa main ce que sa tâche lui fait porter. */
  protected bear(m: Mind<S>): void {
    m.person.carry(m.load && this.items.mesh(m.load));
  }

  /** La vie qui suit son cours : choisir, aller, faire, porter, recommencer autrement. */
  protected carryOn(m: Mind<S>, night: boolean, chores: () => Chore[]): void {
    const p = m.person, { at } = p;
    if (!m.chore) {
      if (this.time < m.next) return p.route.walking ? undefined : this.fidget(m, night);
      const all = chores(), it = choose(m.wants, all, at, m.did);
      m.next = this.time + between(2, 5);
      if (!it) return;
      m.did = it.id;
      if (!it.steps.length) {
        // Causer : si personne n'est libre, l'envie passe un peu.
        if (!this.converse(m, !night)) ease(m.wants, it.eases, 0.35);
        return;
      }
      m.chore = { it, step: 0, since: 0, until: 0, tries: 0 };
      this.gait(m);
    }
    const c = m.chore, step = c.it.steps[c.step];
    if (p.route.walking) return;
    if (Math.hypot(at.x - step.x, at.z - step.z) > 0.55) {
      if (++c.tries > 3) return this.drop(m);
      c.since = 0;
      p.squat = 0;
      p.hold(null);
      p.wield(false);
      this.go(p, step.x, step.z);
      return;
    }
    p.face = step.yaw;
    if (!c.since) {
      c.since = this.time;
      c.until = this.time + step.long * between(0.7, 1.35);
      m.next = this.time + between(0.6, 1.6);
      if (step.rod) p.hold(this.items.mesh(this.pole()));
      if (step.tool) p.equip(step.tool, this.items);
      p.wield(!!step.tool);
    }
    p.squat = (step.squat ?? 0) * SQUAT;
    if (this.time > c.until && !p.busy) return this.proceed(m, c, step);
    if (!step.acts?.length) return void (!step.rod && this.fidget(m, night));
    if (p.busy || this.time < m.next) return;
    // Entre deux gestes du métier, on souffle un peu.
    m.next = this.time + (dice.roll() < 0.16 ? between(3, 8) : p.play(step.acts[Math.floor(dice.roll() * step.acts.length)]) + spell(0.3, 3.6));
  }
  private proceed(m: Mind<S>, c: NonNullable<Mind<S>['chore']>, step: Step): void {
    m.person.squat = 0;
    if (step.rod) m.person.hold(null);
    m.person.wield(false);
    if (step.take !== undefined) {
      m.load = step.take;
      this.bear(m);
    }
    step.done?.();
    ease(m.wants, c.it.eases, 1 / c.it.steps.length);
    Object.assign(c, { step: c.step + 1, since: 0, tries: 0 });
    if (c.step < c.it.steps.length) return this.gait(m, m.load ? 0.9 : 1);
    m.chore = null;
    m.next = this.time + between(0.5, 4);
  }
  /** Une canne ordinaire. */
  protected abstract pole(): Matter;

  /** Où il porte les yeux : toi si vous parlez, son compagnon, une bête qui passe ; toi encore, un instant, quand tu arrives. Le reste du temps, sa tâche. */
  private watchful(m: Mind<S>, wild: readonly THREE.Vector3[]): void {
    const p = m.person, { at } = p, gap = Math.hypot(at.x - this.eye.x, at.z - this.eye.z);
    if (m.patience || m.whim) return void (p.gaze = this.eye);
    if (m.mate) return void (p.gaze = this.spot(m).set(m.mate.person.at.x, m.mate.person.group.position.y + 1.52, m.mate.person.at.z));
    if (gap > 13) m.noticed = false;
    if (!m.noticed && gap < 6.5) {
      m.noticed = true;
      m.glance = this.time + between(0.9, 2.4);
      m.toward = this.eye;
    } else if (this.time > m.glance + 5 && dice.roll() < 0.006) {
      m.toward = wild.find((w) => Math.hypot(w.x - at.x, w.z - at.z) < 14) ?? null;
      m.glance = this.time + between(1.5, 4);
    }
    p.gaze = this.time < m.glance ? m.toward : null;
  }
  private readonly spots = new WeakMap<Mind<S>, THREE.Vector3>();
  private spot(m: Mind<S>): THREE.Vector3 {
    let v = this.spots.get(m);
    if (!v) this.spots.set(m, (v = this.eye.clone()));
    return v;
  }

  /** Deux personnes qui se croisent se saluent d'un signe de tête, sans s'arrêter. */
  private crossing(): void {
    for (const a of this.minds) for (const b of this.minds) {
      if (a === b || !a.person.group.visible || !b.person.group.visible || !a.person.route.walking || a.mate || b.mate || a.person.busy || this.time < a.met) continue;
      if (Math.hypot(a.person.at.x - b.person.at.x, a.person.at.z - b.person.at.z) > 2.4) continue;
      a.met = this.time + between(50, 120);
      a.toward = this.spot(a).set(b.person.at.x, b.person.group.position.y + 1.52, b.person.at.z);
      a.glance = this.time + 1.6;
      a.person.play('oui');
    }
  }

  /** Une lisière d'où l'on part et par où l'on arrive, à l'abri des regards si possible. */
  protected abstract gate(v: Visitor, hidden?: boolean): [number, number] | null;
  /** S'en va en visite, ou en revient : gagne la lisière et disparaît quand on ne le regarde plus. Vrai une fois parti. */
  leave(m: Mind<S>, v: Visitor, gift: Matter | null): boolean {
    const p = m.person;
    if (!p.group.visible) return true;
    if (m.patience || m.whim) return false;
    if (!m.leaving) {
      this.part(m);
      this.drop(m);
      m.leaving = true;
      m.load = gift;
      this.bear(m);
      m.next = 0;
    }
    const { at } = p, lost = Math.hypot(at.x - v.eye.x, at.z - v.eye.z) > 16;
    if (p.route.walking && !(lost && this.time > m.next + 6)) return false;
    if (m.next && !this.seen(v, at.x, at.z)) {
      this.hide(m);
      return true;
    }
    if (p.route.walking || this.time < m.next) return false;
    const to = this.gate(v);
    m.next = this.time + 6;
    if (!to) {
      m.next = this.time + 0.4;
      return false;
    }
    this.gait(m, 1.1);
    this.go(p, ...to);
    return false;
  }
  /** Passe d'une compagnie à l'autre. */
  move(m: Mind<S>, to: Company<S>, visit: Visit | null): void {
    this.hide(m);
    this.minds.splice(this.minds.indexOf(m), 1);
    to.minds.push(m);
    m.later.length = 0;
    Object.assign(m, { host: to, visit, leaving: false, next: to.time, idle: 0, glance: 0, met: 0, did: null });
  }
  /** Celui-ci, s'il est ici en ce moment. */
  here(who: S): Mind<S> | null {
    return this.minds.find((m) => m.person.who === who) ?? null;
  }
  get visitors(): Mind<S>[] {
    return this.minds.filter((m) => m.visit);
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
    // Arrivé près de toi, il ne repart pas au moindre de tes pas ; en route, il ne s'arrête pas trop tôt.
    if (d < side + (p.route.walking ? 0.35 : 1.4)) {
      p.route.stop();
      p.face = Math.atan2(-dx, -dz);
      return true;
    }
    // Il règle son pas sur la distance au lieu de courir puis de s'arrêter net.
    p.pace = Math.min(1.9, m.temper.brisk * (0.75 + 0.28 * Math.max(0, d - side)));
    if (this.time < m.idle) return false;
    m.idle = this.time + 0.45;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const a = Math.atan2(dx, dz) + turn, x = this.eye.x + Math.sin(a) * side, z = this.eye.z + Math.cos(a) * side;
      if (this.closed(x, z, 0.1)) continue;
      this.go(p, x, z);
      break;
    }
    return false;
  }

  /** Eau, pente ou rocher : ne change pas, donc calculé une fois par case de 25 cm. */
  private readonly known = new Map<number, boolean>();
  private rough(x: number, z: number): boolean {
    const i = Math.round(x * 4), j = Math.round(z * 4), key = i * 10007 + j;
    let r = this.known.get(key);
    if (r === undefined) {
      this.toil += 8;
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
    this.toil++;
    if (this.planks(x, z)) return false;
    if (this.rough(x, z) || this.solid(x, z, 0.3 + pad)) return true;
    if (isle.id !== 'grande' || Math.abs(x - HEARTH.x) > 14 || Math.abs(z - HEARTH.z) > 14) return false;
    return FURNITURE.some(({ ax, az, bx, bz, thick }) => {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < thick + pad;
    });
  }

  /** Avec un peu de marge d'abord : un chemin qui frôle une bûche s'y accroche. */
  protected *path(ax: number, az: number, bx: number, bz: number, patience?: number): Generator<void, [number, number][] | null> {
    const plan = (pad: number) => seekWay(ax, az, bx, bz, (a, b) => this.closed(a, b, pad), patience);
    return (yield* plan(0.2)) ?? (yield* plan(0));
  }

  /** Peine déjà prise pendant cette image, en places examinées. */
  protected toil = 0;
  private readonly thoughts: Generator<void, void>[] = [];
  /** Réfléchit à une chose longue, un peu à chaque image. `now` : sans attendre, si c'est vite fait. */
  protected ponder(thought: Generator<void, void>, now = false): void {
    if (!now || !this.think(thought, this.toil + 60)) this.thoughts.push(thought);
  }
  /** Vrai si la réflexion est allée au bout. */
  private think(thought: Generator<void, void>, until: number): boolean {
    while (this.toil < until) if (thought.next().done) return true;
    return false;
  }

  /** Se met en route, en contournant ce qui ne bouge pas. Un long détour se cherche en quelques images ; d'ici là, on finit son pas. */
  protected go({ at, route }: Person<S>, x: number, z: number): void {
    if (route.heads(x, z)) return;
    const quest = (route.quest = {}), walk = function* (this: Company<S>): Generator<void, void> {
      let way: [number, number][] | null = null;
      // S'il a trop avancé pendant qu'il cherchait, le début du chemin ne vaut plus : on repart d'où il est.
      for (let i = 0, moved = true; moved && i < 3; i++) {
        if (route.quest !== quest) return;
        const [ax, az] = [at.x, at.z];
        way = yield* this.path(ax, az, x, z);
        moved = Math.hypot(at.x - ax, at.z - az) > 0.25;
      }
      if (route.quest === quest) route.to(x, z, way ?? []);
    };
    this.ponder(walk.call(this), true);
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
  /** Comment il se tient devant toi : de −1, sur ses gardes, à 1, chez lui. */
  protected abstract mood(m: Mind<S>): number;

  protected animate(dt: number, v: Visitor): void {
    this.toil = 0;
    // Chacun son tour : une longue recherche ne fait pas attendre les autres.
    for (let n = this.thoughts.length; n > 0 && this.toil < QUOTA; n--) {
      const thought = this.thoughts.shift()!;
      if (!this.think(thought, this.toil + (QUOTA - this.toil) / n)) this.thoughts.push(thought);
    }
    this.crossing();
    for (const m of this.minds) {
      if (m.person.group.visible) {
        grow(m.wants, m.person.who, dt);
        this.watchful(m, v.wild ?? []);
        m.person.mood = this.mood(m);
      }
      const { at, route } = m.person;
      // Quelqu'un piétine devant lui : il va voir ailleurs.
      if (!route.walking && !m.mate && !m.patience && m.chore?.since && this.time > m.chore.since + 4 && this.minds.some(({ person: p }) => p.route.walking && p.at.speed < 0.05 && Math.hypot(p.at.x - at.x, p.at.z - at.z) < 0.95)) m.chore.until = Math.min(m.chore.until, this.time + 1);
      for (let i = m.later.length - 1; i >= 0; i--) if (m.later[i].at <= this.time) m.later.splice(i, 1)[0].run();
      if (m.person.group.visible) m.person.update(dt, this.eye, this.blocked(m.person));
    }
  }

  protected seen(v: Visitor, x: number, z: number): boolean {
    const dx = x - v.eye.x, dz = z - v.eye.z, d = Math.hypot(dx, dz);
    return d < 34 && (dx * v.forward.x + dz * v.forward.z) / (d * (Math.hypot(v.forward.x, v.forward.z) || 1)) > 0.35;
  }
}
