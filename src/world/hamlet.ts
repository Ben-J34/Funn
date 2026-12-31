import type * as THREE from 'three/webgpu';
import { assemble } from '../craft/assemble';
import { bake } from '../craft/kiln';
import { BASES, type Matter } from '../craft/matter';
import { kindOf, shelterBeds, shelterState, SIDES, slotOf } from '../craft/shelter';
import { isTool } from '../craft/sort';
import { huesOf, toolOf } from '../survival/customs';
import { isDread, isGift, type Sign } from '../survival/meeting';
import { visitAt } from '../survival/ties';
import { betterment, COSY, GUESTS, HAMLET, Hamlet, comforts, isShe, REACH, stores, type Better, type Guest, type Mime, type Piece, type Site, type Village } from '../survival/village';
import { isKin, lookalike, outing, rankOf, rootOf, type KinId, type Relative } from '../survival/kin';
import { kindAt, missing, PORT, STAKES, DONE, TITLES, type WorkKind } from '../survival/works';
import type { Role } from '../craft/plans';
import { Landmarks, SPAN } from './landmarks';
import type { Camp, Structure } from './camp';
import type { Chore, Step } from './agenda';
import { Company, SQUAT, type Anyone, type Mind, type Solid, type Told, type Visitor } from './company';
import type { Folk } from './folk';
import type { Items } from './items';
import type { Person } from './people';
import { fromQuay, QUAY, quayFits, quayOn, quayPort } from './quay';
import { JETTY } from './steading';
import { PEN } from './homestead';
import { LANDED, TRUSTED, thank } from '../survival/neighbours';
import { lay } from './colony';
import { AWAY, eraThere, SHUT, SIGHTED, SAIL, colourOf, envoy, isCaller, lackOf, thanks, weighed, type Call } from '../survival/callers';
import { Ferry, OFFING, harbour, type Port } from './ferry';
import { isle } from './isle';
import { heightAt, slopeAt } from './terrain';
import { between, dice, hello } from './whims';
import { wind as breeze } from './wind';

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
export type Word = 'voisin' | 'bourg' | 'village' | 'vient' | 'feu' | 'maison' | 'foule' | 'pose' | 'famille' | 'ouvrage' | 'traversee' | 'ailleurs' | 'visite';
/** Quelqu'un du village, venu de lui-même ou à la suite d'un autre. */
export type Villager = Guest | KinId;
export interface Answer { text: string; taken: boolean; /** Ce qu'il met dans ta main en retour. */ back?: Matter }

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
  /** Ce que l'on remarque, dit une fois. */
  onSee: (text: string, tale: string) => void = () => {};
  /** Façonne un proche à partir du corps de celui à qui il ressemble. */
  twin: ((of: Person<Anyone>, r: Relative) => Person<Anyone>) | null = null;
  /** Grands ouvrages, à l'image. */
  readonly marks: Landmarks;
  /** La pirogue des voisins. */
  readonly ferry: Ferry;
  /** Ce qu'une pirogue doit éviter sur la plage : le radeau. */
  moorings: () => readonly { x: number; z: number }[] = () => [];
  /** On a donné à ceux de l'île de ce rang ce qui leur manquait. */
  onAid: (n: number) => void = () => {};

  /** `summon` charge les personnes, seulement quand un village commence. */
  constructor(items: Items, solid: Solid, private readonly camp: Camp, private readonly summon: (who: readonly Guest[]) => Promise<Person<Anyone>[]>, village: Village | undefined, days: number, private readonly room = 2) {
    super(items, solid);
    this.rules = new Hamlet(village, days);
    this.marks = new Landmarks(camp);
    this.ferry = new Ferry(items);
    camp.asides.push(this.ferry.shell);
    this.rules.onWork = (turn, n) => {
      const { rules } = this, kind = kindAt(rules.seed, n), at = rules.yard ?? rules.works.find((w) => w.n === n);
      this.raiseAll();
      if (turn === 'defait') return this.onSee('Tout est à terre, en fagots bien noués. Ils te regardent : où le veux-tu ? Mains vides, montre-leur la place.', `Au village, on a démonté ${TITLES[kind]}, sans rien casser.`);
      if (turn === 'piquets') return this.onSee(STAKES[kind], 'Des piquets et une corde, au village : quelque chose de grand se prépare.');
      this.onWord('pose', at);
      if (turn !== 'fini') return;
      this.onSee(DONE[kind], `Au village, tous ensemble : ${TITLES[kind]}.`);
      this.onWord('ouvrage');
    };
    // La rampe descend sur un sable parfois mouillé : on y passe quand même.
    this.planks = (x, z) => camp.deckAt(x, z, 0.1) !== null || camp.landing(x, z);
  }

  /** Un grenier est debout : ceux qui pourraient venir se chargent. */
  async prepare(): Promise<void> {
    if (this.rules.colony) {
      // Loin de chez toi, on ne charge que les familles qui y vivent.
      const want = [...new Set(this.rules.kin.map((k) => rootOf(k.id) as Guest))].filter((g) => !this.asked.has(g));
      if (!want.length) return;
      want.forEach((g) => this.asked.add(g));
      return this.fetch(want);
    }
    if (isle.far || this.summoned || !this.camp.built.some((s) => s.matter.plan === 'grenier')) return;
    this.summoned = true;
    await this.fetch(GUESTS.slice(0, HAMLET));
  }
  private readonly asked = new Set<Guest>();
  private patient = 0;
  /** Ceux qui s'installent ici sans toi : ce qui aurait dû être fait l'est, hors de ta vue. `quiet` : au chargement, tout d'un coup. */
  found(days: number, quiet = false): void {
    const { rules } = this, { colony } = rules, v = this.view;
    if (!colony || (!quiet && this.time < this.patient)) return;
    const near = (x: number, z: number) => !quiet && !!v && (Math.hypot(x - v.eye.x, z - v.eye.z) < 12 || this.seen(v, x, z));
    for (; rules.laid < colony.stages.length && colony.stages[rules.laid].day <= days; rules.laid++) {
      const { what, day } = colony.stages[rules.laid];
      if (what === 'gens') {
        // Personne ne vient dormir dehors.
        if (bedsOf(this.camp.built.filter((s) => s.theirs)) > rules.people) rules.settle(rules.newcomer(), day);
        continue;
      }
      const s = lay(what, colony, this.camp, (x, z, pad) => this.closed(x, z, pad), day, near);
      // Sous tes yeux, on attend un peu ; sans place pour un grenier, personne ne reste.
      if (s === 'attendre' || (what === 'grenier' && !s)) return void (this.patient = s ? this.time + 12 : Infinity);
      if (what === 'grenier' && !quiet) this.onSee(LANDED, 'Quelqu’un a débarqué ici, pour de bon.');
      if (s && !quiet) this.onWord('pose', s);
    }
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
    this.heart = built.find((s) => s.matter.plan === 'grenier' && !!s.theirs === !!isle.far) ?? null;
    const near = (this.around = this.heart ? built.filter((s) => !!s.theirs === !!isle.far && Math.hypot(s.x - this.heart!.x, s.z - this.heart!.z) < REACH) : []);
    const of = (plan: Matter['plan']) => near.find((s) => s.matter.plan === plan);
    this.site = {
      beds: bedsOf(near),
      store: this.heart?.stash ?? null, bench: of('atelier')?.stash ?? null, jetty: !!of('ponton') || !!this.quay, well: !!of('puits') || near.some((s) => (s.matter.plan === 'citerne' || s.matter.plan === 'conduite') && this.camp.wet(s)),
      plots: near.filter((s) => s.matter.plan === 'parcelle'), friend, fire: !!of('foyer') || !!of('four'), lamp: !!of('reverbere'),
      herds: near.flatMap((s) => (s.herd ? [s.herd] : [])), piped: near.some((s) => s.crop && this.camp.irrigated(s)),
      kiln: !!of('four'), smoke: !!of('fumoir'), pen: !!of('enclos'),
      ground: (kind, n) => this.ground(kind, n), yard: (short) => this.yard(short), lay: (m) => this.lay(m),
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

  /** L'époque d'une personne d'ici, ou de l'île d'où elle vient. */
  private eraOf(who: Anyone): number {
    const { rules } = this;
    return isKin(who) && isCaller(rankOf(who)) ? eraThere(rules.seed, Math.floor((rankOf(who) - AWAY) / 100), rules.towns, this.days) : rules.mannersOf(who as Villager, this.days);
  }
  /** Chacun s'habille de son époque, le jour où il s'y met, loin des regards. */
  private fashion(): void {
    const { seed, vogue } = this.rules;
    if (vogue) for (const p of this.crew) this.attire(p, seed, this.eraOf(p.who), p.group.visible && Math.hypot(p.at.x - this.eye.x, p.at.z - this.eye.z) < 18 && !!this.view && this.seen(this.view, p.at.x, p.at.z));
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
  /** Les lits d'abord ; ensuite une porte, et de la terre sur les claies ; puis ce que l'époque permet, maison après maison. */
  private finish(): { s: Structure; next: Piece } | null {
    for (const s of this.around) {
      if (kindOf(s.matter) !== 'cabane') continue;
      const t = shelterState(s.matter, s.parts ?? []);
      if (t.whole && (!t.door || t.closed < 1)) return { s, next: t.door ? 'torchis' : 'porte' };
    }
    return this.better();
  }
  private better(): { s: Structure; next: Better } | null {
    const { rules, days } = this, maker = rules.folk.find((f) => f.who === 'charpentier'), era = rules.vogue ? (maker ? rules.mannersOf(maker.who, days) : rules.vogue.era) : 0;
    if (era < 2) return null;
    for (const s of this.around) {
      if (kindOf(s.matter) !== 'cabane') continue;
      const parts = s.parts ?? [], t = shelterState(s.matter, parts), next = t.whole ? betterment(era, t.roof, parts.every((p) => slotOf(p.matter) !== 'mur' || p.matter.plan === 'moellon'), s.livery?.era ?? 0) : null;
      if (next) return { s, next };
    }
    return null;
  }
  /** Le charpentier pose sa pièce. Une carcasse ne se dresse pas sous tes yeux d'un seul coup. */
  private lay(m: Matter): boolean {
    const job = m.plan === 'ossature' ? null : this.works() ?? this.finish(), on = job?.s, fresh = !!this.works();
    if (on && job.next === 'couleurs') {
      const { seed, vogue } = this.rules, { era } = vogue!, hues = huesOf(seed, era)!;
      this.camp.adorn(on, { era, dye: hues.dyes[this.around.indexOf(on) % hues.dyes.length], thread: hues.thread });
      this.onWord('pose', on);
      return true;
    }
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
    const s: Structure = { matter: m, ...at, ...(isle.far && { theirs: true as const }) };
    this.camp.place(s);
    this.around.push(s);
    this.onWord('pose', s);
    return true;
  }

  /** Où dresser un grand ouvrage, retenu tant que rien ne bouge autour ; jamais sous tes yeux. */
  private readonly sites = new Map<WorkKind, { key: string; at: Spot | null }>();
  private ground(kind: WorkKind, n: number): Spot | null {
    if (kind === 'port') {
      const at = this.shore();
      return at && this.berthing(at) && !this.watched(at) ? at : null;
    }
    const { built } = this.camp, { works } = this.rules, key = `${built.length},${works.length},${this.rules.turned}`;
    let known = this.sites.get(kind);
    if (known?.key !== key) this.sites.set(kind, (known = { key, at: this.plain(kind, n) }));
    const { at } = known;
    return at && this.watched(at) ? null : at;
  }
  /** Tu es dessus, ou tu le regardes. */
  private watched({ x, z }: Spot): boolean {
    const v = this.view, far = v ? Math.hypot(x - v.eye.x, z - v.eye.z) : Infinity;
    return far < 40 && (far < 6 || this.seen(v!, x, z));
  }

  /** Où un port tiendrait : une plage d'où le large est libre et d'où l'on rejoint le grenier. Cherchée d'avance, un peu à chaque image. */
  private coast: { key: string; at: Spot | null } = { key: '', at: null };
  private shore(): Spot | null {
    const { heart, rules } = this, jetty = this.around.find((s) => s.matter.plan === 'ponton');
    if (!heart) return null;
    const key = `${heart.x},${heart.z},${jetty?.x},${rules.turned}`;
    if (this.coast.key === key) return this.coast.at;
    const coast = (this.coast = { key, at: null as Spot | null });
    const scout = function* (this: Settlers): Generator<void, void> {
      const near = (x: number, z: number) => this.untaken(x, z), search = harbour(heart.x, heart.z, near, REACH + 20);
      let step = search.next();
      while (!step.done) {
        this.toil += step.value;
        yield;
        step = search.next();
      }
      // Un emplacement refusé une fois n'est pas proposé deux fois de suite.
      const all = step.value, first = all.length ? rules.turned % Math.min(all.length, 6) : 0;
      for (const port of [...all.slice(first, 14), ...all.slice(0, first)]) {
        const at = quayOn(port, near), p = this.porch(1);
        this.toil += 60;
        yield;
        if (!at || !(yield* this.path(...fromQuay(at, 0, -QUAY.ramp - 1.6), p.x, p.z, 2400))) continue;
        coast.at = at;
        return;
      }
    };
    this.ponder(scout.call(this));
    return null;
  }
  /** Ni bateau, ni ponton, ni rien de bâti à cet endroit de la rive. */
  private untaken(x: number, z: number): boolean {
    return !this.camp.closed(x, z, 0.5) && this.camp.deckAt(x, z, -1.2) === null && this.moorings().every((r) => Math.hypot(r.x - x, r.z - z) > 2.4);
  }
  private berthing(at: Spot): boolean {
    return quayFits(at, (x, z) => this.untaken(x, z));
  }
  /** Un sol assez plat et libre ; la tour prend le plus haut. */
  private plain(kind: WorkKind, n: number): Spot | null {
    const { x: hx, z: hz } = this.heart!;
    let best: Spot | null = null, top = -Infinity;
    for (let i = 0; i < 230; i++) {
      const a = i * 2.39996 + n * 1.7 + this.rules.turned, r = (kind === 'mat' ? 5 : 8) + i * 0.14, x = hx + Math.sin(a) * r, z = hz + Math.cos(a) * r, at = { x, z, yaw: Math.atan2(hx - x, hz - z) };
      if (!this.holds(kind, at)) continue;
      if (kind !== 'vigie') return at;
      const h = heightAt(x, z);
      if (h > top) [top, best] = [h, at];
    }
    return best;
  }
  /** Un grand ouvrage tiendrait là : ni pente, ni eau, ni rien sous ses pieds. */
  private holds(kind: WorkKind, { x, z, yaw }: Spot): boolean {
    if (kind === 'port') return this.berthing({ x, z, yaw });
    const [w, d] = SPAN[kind].map((s) => s + 0.7), wide = Math.hypot(w, d), { built } = this.camp, h = heightAt(x, z);
    if (h < 1.3 || slopeAt(x, z) > 0.3) return false;
    if (built.some((s) => Math.hypot(s.x - x, s.z - z) < wide + (kindOf(s.matter) || s.frame ? 3 : s.matter.plan === 'enclos' ? 3.4 : 1.8)) || this.rules.works.some((o) => Math.hypot(o.x - x, o.z - z) < wide + Math.hypot(...SPAN[kindAt(this.rules.seed, o.n)]) + 0.8)) return false;
    const c = Math.cos(yaw), s = Math.sin(yaw), free = (u: number, t: number) => {
      const px = x + u * w * c + t * d * s, pz = z - u * w * s + t * d * c;
      return Math.abs(heightAt(px, pz) - h) < 0.55 && !this.closed(px, pz, 0.35);
    };
    const step = kind === 'halle' ? 0.25 : 0.5;
    let ok = !this.closed(x, z, 0.4);
    for (let u = -1; ok && u <= 1; u += 0.5) for (let t = -1; ok && t <= 1; t += step) ok = free(u, t);
    return ok;
  }

  /** Où bâtir : un sol plat et libre près du grenier, l'entrée tournée vers lui. Retenu tant que rien ne bouge autour. */
  private plot: { key: number; at: Spot | null } = { key: -1, at: null };
  private lot(): Spot | null {
    const { built, landmarks: marks } = this.camp;
    const key = built.reduce((n, s) => n + (s.frame ? s.frame.age : 0), built.length + marks.length * 1e4);
    if (this.plot.key === key) return this.plot.at;
    this.plot = { key, at: null };
    const { x: hx, z: hz } = this.heart!;
    for (let i = 0; i < 170; i++) {
      const a = i * 2.39996 + 0.7, r = 7 + i * 0.17, x = hx + Math.sin(a) * r, z = hz + Math.cos(a) * r, h = heightAt(x, z);
      if (h < 1.3 || slopeAt(x, z) > 0.3 || built.some((s) => Math.hypot(s.x - x, s.z - z) < (kindOf(s.matter) ? 4.6 : s.matter.plan === 'enclos' ? 5 : 3.6)) || marks.some((o) => Math.hypot(o.x - x, o.z - z) < o.reach + 2.3)) continue;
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
    const doors = this.rules.people ? near.filter((s) => s !== this.heart && (kindOf(s.matter) || ['atelier', 'puits', 'four', 'foyer', 'enclos', 'ponton', 'fumoir'].includes(s.matter.plan ?? ''))) : [], { quay } = this;
    const ways: { x: number; z: number }[] = quay && this.rules.people ? [...doors, ((p) => ({ x: p[0], z: p[1] }))(fromQuay(quay, 0, -QUAY.ramp - 0.6))] : doors;
    const key = ways.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join();
    if (key === this.trodden) return;
    this.trodden = key;
    const { x, z } = this.heart ?? { x: 0, z: 0 };
    this.camp.bare('sentiers', ways.flatMap((s) => {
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
    this.days = days;
    if (this.rules.colony) friend = this.rules.ties.warm >= TRUSTED;
    const { trip } = this.rules;
    this.marks.update(dt, breeze.force);
    if ((this.look -= dt) <= 0) {
      this.look = 1;
      this.found(days);
      void this.prepare();
      this.survey(friend);
      this.raiseAll();
      if (this.heart) this.tend(v, days, trip);
      else {
        // Plus de grenier : chacun rentre chez soi.
        for (const m of this.minds) if (m !== this.sail?.m) this.hide(m);
        this.exchange(v, -1);
      }
    }
    this.welcome(dt, v, days);
    if (!this.heart) return this.animate(dt, v);
    this.wet = v.rain ?? 0;
    this.turnDay(v.night);
    const away = Math.hypot(v.eye.x - this.heart.x, v.eye.z - this.heart.z) > FAR;
    for (const m of this.minds) if (m === this.sail?.m && this.sail.stage !== 'terre') continue;
    else if (away || (!m.visit && !this.rules.has(m.person.who as Villager))) this.hide(m);
    else if (this.absent(m, v)) continue;
    else this.dwell(m, v);
    this.animate(dt, v);
    this.exchange(v, days);
  }
  /** Une fois par seconde : le travail fait depuis, et qui vient. */
  private tend(v: Visitor, days: number, trip: Hamlet['trip']): void {
    // Au retour d'une traversée, des jours ont passé sans toi.
    this.rules.advance(this.site!, days, !this.fresh || this.rules.late(days) < 1);
    this.fresh = false;
    if (trip && !this.rules.trip) {
      this.onSee(`Une voile au ${this.quay ? 'port' : 'ponton'}. Le passeur est rentré, et sa coque n’est pas vide.`, '');
      this.onWord('traversee');
    }
    this.stroll(days);
    this.fashion();
    if (this.site?.jetty && this.rules.people >= HAMLET && !this.rules.colony && !this.quay) this.shore();
    if (!this.more && this.rules.folk.length >= HAMLET && this.crew.length) {
      this.more = true;
      void this.fetch(GUESTS.slice(HAMLET));
    }
    if (this.rules.folk.length && comforts(this.site!, days).length >= COSY) this.onWord('bourg');
    this.invite(v, days);
  }
  private wet = 0;
  private days = 0;

  /** Qui l'on croise aujourd'hui parmi les proches : les derniers venus, puis les autres à tour de rôle. Le reste est aux champs. */
  private out = new Set<Anyone>();
  private stroll(days: number): void {
    const { kin } = this.rules, fresh = kin.filter((k) => days - k.since < 0.6).map((k) => k.id), out = outing(kin, Math.floor(days), this.room);
    this.out = new Set([...fresh, ...out].slice(0, this.room - (this.sail?.m ? 1 : 0)));
    for (const id of this.out) this.body(id as KinId);
  }
  /** Son corps, façonné la première fois qu'on le croise ; null si celui de sa famille manque. */
  private body(id: KinId): Mind<Anyone> | null {
    const known = this.mind(id), like = this.crew.find((p) => p.who === rootOf(id));
    if (known || !like || !this.twin) return known ?? null;
    const p = this.twin(like, this.rules.face(id)), m = this.join(p);
    this.crew.push(p);
    this.hide(m);
    return m;
  }
  /** Proches visibles en ce moment. */
  private met(): number {
    return this.minds.filter((o) => isKin(o.person.who) && o.person.group.visible).length;
  }
  /** Celui qui n'est pas là ce jour : il s'en va à pied, et disparaît quand on ne le regarde plus. Vrai tant qu'il est ailleurs. */
  private readonly gone = new Set<Anyone>();
  private absent(m: Mind<Anyone>, v: Visitor): boolean {
    const { who } = m.person;
    if (m.visit) return false;
    if (this.rules.abroad(who as Villager) || (isKin(who) && !this.out.has(who))) {
      this.gone.add(who);
      this.leave(m, v, null);
      return true;
    }
    if (this.gone.delete(who)) m.leaving = false;
    // Une place à la fois : le suivant attend que le précédent soit parti.
    return isKin(who) && !m.person.group.visible && this.met() >= this.room;
  }

  /** Les allées et venues entre le village et le foyer. Loin des yeux, elles se font sans marcher. */
  private exchange(v: Visitor, days: number): void {
    const { friends } = this;
    if (!friends?.present) return;
    const visit = this.site?.friend && friends.welcome ? visitAt(days, this.rules.folk.filter((f) => !this.rules.abroad(f.who))) : null;
    for (const host of [this, friends]) for (const m of host.visitors) {
      if (visit?.who === m.person.who || m === this.sail?.m) continue;
      if (host.leave(m, v, null)) host.move(m, host === this ? friends : this, null);
    }
    if (!visit) return;
    const [from, to] = visit.to === 'village' ? [friends, this] : [this, friends], m = from.here(visit.who);
    if (m && from.leave(m, v, visit.gift)) from.move(m, to, visit);
  }

  /** La voile du moment : elle vient, on descend, on reste, on remonte, elle s'en va. `m` : qui la mène, s'il doit débarquer. */
  private sail: { call: Call; stage: 'vient' | 'descend' | 'terre' | 'retour' | 'monte' | 'part'; m: Mind<Anyone> | null; pace: number; wait: number; shut: boolean } | null = null;
  /** Le jour dont la voile est passée, et ce que l'on sait de la plage ce jour-là. */
  private past = -1;
  private haven: { day: number; port: Port | null; busy: boolean; quay: Spot | null } = { day: -1, port: null, busy: false, quay: null };

  /** Les voisins : voir venir leur voile, les faire débarquer, les laisser repartir. */
  private welcome(dt: number, v: Visitor, days: number): void {
    const s = this.sail ?? this.sighted(v, days);
    if (!s) return;
    const { ferry } = this, { m, call } = s, near = Math.hypot(ferry.group.position.x - v.eye.x, ferry.group.position.z - v.eye.z);
    if (!m) {
      // Au large : elle s'approche, ralentit, regarde, et reprend sa route.
      const k = (days - call.omen) / (2 * SAIL);
      ferry.move(dt, 62 + (OFFING - 62) * Math.abs(1 - 2 * k) ** 1.4, k > 0.5, (k - 0.5) * 60);
      if (s.shut && k > 0.45) {
        s.shut = false;
        if (near < 150) this.onSee(SHUT, '');
      }
      if (k >= 1 || k < 0) this.farewell();
      return;
    }
    const p = m.person;
    switch (s.stage) {
      case 'vient': {
        const k = (call.from - days) / SAIL;
        ferry.move(dt, offAt(k), false);
        this.ride(m, near);
        if (near < 30 && !s.wait) (s.wait = 1), p.play('salut');
        if (!ferry.beached) return;
        p.squat = 0;
        m.load = call.gift;
        this.bear(m);
        s.wait = this.time + 1.4;
        s.stage = 'descend';
        return;
      }
      case 'descend':
        ferry.move(dt, 0, false);
        if (this.time < s.wait || (near < FAR && !this.climb(m, ferry.step, dt))) return;
        this.bring(m);
        s.stage = 'terre';
        return;
      case 'terre':
        ferry.move(dt, 0, false);
        if (p.group.visible && Math.hypot(p.at.x - v.eye.x, p.at.z - v.eye.z) < 12) this.onWord('visite');
        if ((this.heart && days < call.until && days > call.day) || m.patience || m.whim) return;
        this.part(m);
        this.drop(m);
        m.leaving = true;
        m.next = 0;
        s.wait = this.time + 90;
        s.stage = 'retour';
        return;
      case 'retour': {
        // On retourne à la pirogue à pied ; hors de vue, le chemin ne compte pas.
        ferry.move(dt, 0, false);
        const { x, z } = ferry.step, gap = Math.hypot(p.at.x - x, p.at.z - z);
        if (!p.group.visible || near > FAR || (this.time > s.wait && !this.seen(v, p.at.x, p.at.z) && !this.seen(v, x, z))) s.stage = 'part';
        else if (gap < 0.6) s.stage = 'monte';
        else if (!p.route.walking && this.time > m.next) {
          this.gait(m, 1.1);
          this.go(p, x, z);
          m.next = this.time + 4;
        }
        if (s.stage !== 'retour') p.route.stop();
        return;
      }
      case 'monte':
        ferry.move(dt, 0, false);
        if (!this.climb(m, ferry.seat, dt)) return;
        p.play('salut');
        s.stage = 'part';
        return;
      default:
        s.pace = Math.min(2.6, s.pace + dt * 0.35);
        ferry.move(dt, ferry.off + s.pace * dt, true);
        this.ride(m, near);
        if (ferry.off > OFFING) this.farewell();
    }
  }
  /** Une voile paraît-elle ? On cherche d'abord où elle pourrait toucher terre, un peu à chaque image. */
  private sighted(v: Visitor, days: number): Settlers['sail'] {
    const call = this.rules.call(days), { ferry, haven } = this, { seed } = this.rules;
    if (!call || call.day === this.past || days < call.omen - 0.03 || days > call.until) return null;
    if (haven.day !== call.day || haven.quay !== this.quay) return this.scoutHaven(call.day), null;
    if (haven.busy || days < call.omen) return null;
    const { port } = haven, late = days >= call.from, welcome = !!this.heart && !!this.rules.people, m = port && call.lands && welcome ? this.passenger(call) : null;
    if (!port || (late && !m)) {
      this.past = call.day;
      return null;
    }
    ferry.sight(port, colourOf(seed, call.n).rgb, m ? offAt((call.from - days) / SAIL) : OFFING, call.boat);
    if (m) {
      m.visit = { day: call.day, who: m.person.who as Guest, to: 'village', from: call.from, until: call.until, gift: call.gift };
      m.leaving = false;
    }
    if (!late && Math.hypot(port.x - v.eye.x, port.z - v.eye.z) < 150) this.onSee(SIGHTED(seed, call), '');
    return (this.sail = { call, stage: late ? 'terre' : 'vient', m, pace: 0, wait: 0, shut: call.lands && !welcome });
  }
  private scoutHaven(day: number): void {
    const from = this.heart ?? this.camp.built.find((s) => s.matter.plan === 'foyer') ?? this.camp.built[0], haven: Settlers['haven'] = (this.haven = { day, port: null, busy: !!from, quay: this.quay });
    if (!from) return;
    const { quay } = this, moored = this.moorings();
    if (quay) {
      // La place de droite est à eux, sauf si ton bateau y est déjà.
      const port = quayPort(quay);
      if (moored.every((r) => Math.hypot(r.x - port.x, r.z - port.z) > 5)) return void Object.assign(haven, { port, busy: false });
    }
    const free = (x: number, z: number) => !this.camp.closed(x, z, 1.2) && this.camp.deckAt(x, z, -3) === null && moored.every((r) => Math.hypot(r.x - x, r.z - z) > 6) && !this.camp.built.some((s) => s.matter.plan === 'ponton' && Math.hypot(s.x - x, s.z - z) < JETTY.long);
    const scout = function* (this: Settlers): Generator<void, void> {
      const search = harbour(from.x, from.z, free);
      let step = search.next();
      while (!step.done) {
        this.toil += step.value;
        yield;
        step = search.next();
      }
      const all = step.value;
      // Encore faut-il pouvoir marcher de là jusqu'au grenier.
      for (const port of all.slice(0, 5)) {
        const p = this.heart && this.porch(1);
        if (p && !(yield* this.path(port.ax, port.az, p.x, p.z, 2400))) continue;
        haven.port = port;
        break;
      }
      haven.busy = false;
    };
    this.ponder(scout.call(this));
  }
  /** Qui mène la pirogue : quelqu'un de là-bas, dont le corps est déjà chargé ici. */
  private passenger(call: Call): Mind<Anyone> | null {
    const { seed } = this.rules;
    for (let i = 0; i < 12; i++) {
      const { id, like } = envoy(seed, call.n, 1 + ((call.day + i) % 6));
      if (this.crew.some((p) => p.who === like)) return this.body(id);
    }
    return null;
  }
  /** À bord, accroupi à l'arrière : il suit la coque. */
  private ride(m: Mind<Anyone>, near: number): void {
    const p = m.person, { x, z, yaw } = this.ferry.seat;
    p.stand(x, z, yaw);
    p.squat = SQUAT;
    p.group.visible = near < 2 * FAR;
  }
  /** Enjambe le plat-bord, d'un côté ou de l'autre. Vrai une fois arrivé. */
  private climb(m: Mind<Anyone>, to: { x: number; z: number }, dt: number): boolean {
    const { at } = m.person, dx = to.x - at.x, dz = to.z - at.z, d = Math.hypot(dx, dz), step = Math.min(d, 1.05 * dt), turn = Math.atan2(dx, dz) - at.yaw;
    m.person.route.stop();
    at.x += (dx / (d || 1)) * step;
    at.z += (dz / (d || 1)) * step;
    if (d > 0.3) at.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 5);
    return d < 0.06;
  }
  /** Celui qui vient de loin pose d'abord ce qu'il apporte. */
  private bring(m: Mind<Anyone>): void {
    m.load = m.visit!.gift;
    this.bear(m);
    m.chore = begun(task('offrande', { ouvrage: 1 }, { ...this.porch(1), long: 5, acts: ['ramasser'], take: null }));
    m.wants.compagnie = 1;
  }
  /** La voile a disparu : plus personne d'ailleurs ici. */
  private farewell(): void {
    const { sail } = this;
    if (!sail) return;
    this.past = sail.call.day;
    this.sail = null;
    this.ferry.gone();
    if (!sail.m) return;
    sail.m.visit = null;
    sail.m.leaving = false;
    this.hide(sail.m);
  }

  /** Le prochain, s'il a une raison de venir : il arrive à pied, d'où l'on ne regarde pas. */
  private invite(v: Visitor, days: number): void {
    const who = this.rules.caller(this.site!, days), m = who && (isKin(who) ? this.body(who) : this.mind(who));
    if (!m) {
      const like = who && isKin(who) && this.rules.colony ? (rootOf(who) as Guest) : null;
      if (like && !this.asked.has(like)) this.asked.add(like), void this.fetch([like]);
      return;
    }
    if (isKin(who)) {
      // On lui fait place : il n'arrive que lorsqu'un autre est parti vaquer plus loin.
      this.out = new Set([who, ...this.out].slice(0, this.room));
      if (this.met() >= this.room) return;
      m.leaving = false;
    }
    if (Math.hypot(v.eye.x - this.heart!.x, v.eye.z - this.heart!.z) < FAR) {
      const from = this.edge(v);
      if (!from) return;
      this.enter(m, from);
      m.person.pace = 0.95;
      m.chore = begun(task('arrivee', { ouvrage: 0.2 }, { ...this.porch(1), long: 14 }));
      if (isKin(who)) this.onSee(lookalike(this.rules.face(who)), 'Une bouche de plus au village, et un air de famille.');
      else this.onWord('vient', { x: from[0], z: from[1] });
    }
    this.rules.settle(who, days);
    if (isKin(who)) this.onWord('famille');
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

  /** Le chantier que tu as sous les yeux. */
  yardAhead(eye: THREE.Vector3, forward: THREE.Vector3): boolean {
    return this.marks.facing(eye, forward, this.rules.yard, this.rules.seed);
  }
  /** L'ouvrage debout que tu as devant toi. */
  workAhead(eye: THREE.Vector3, forward: THREE.Vector3): { n: number; kind: WorkKind } | null {
    const { works, seed } = this.rules, w = works.find((o) => this.marks.facing(eye, forward, o, seed));
    return w ? { n: w.n, kind: kindAt(seed, w.n) } : null;
  }
  /** Ce qui attend sa place tiendrait-il ici ? Null s'il n'y a rien à placer. */
  place(x: number, z: number, yaw: number): { kind: WorkKind; at: Spot; fits: boolean; far: boolean } | null {
    const { bundle, seed } = this.rules;
    if (!bundle || !this.heart) return null;
    const kind = kindAt(seed, bundle.n);
    if (kind === 'port') {
      // On montre la mer : le quai part du bord de l'eau devant soi, tout droit vers le large.
      const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      let d = -4;
      while (d < 7 && heightAt(x + dx * d, z + dz * d) > -0.05) d += 0.25;
      const at = d < 7 && d > -4 ? quayOn({ x: x + dx * d, z: z + dz * d, dx, dz }, (a, b) => this.untaken(a, b)) : null, away = Math.hypot(x - this.heart.x, z - this.heart.z);
      return { kind, at: at ?? { x, z, yaw }, far: away > REACH + 20, fits: !!at };
    }
    const at = { x, z, yaw }, away = Math.hypot(x - this.heart.x, z - this.heart.z);
    return { kind, at, far: away > REACH - 4, fits: away <= REACH - 4 && this.holds(kind, at) };
  }
  /** Redessine les grands ouvrages après un coup de main. */
  refresh(): void {
    this.raiseAll();
  }
  /** Les ouvrages tels qu'ils sont, et la coque du passeur s'il est à terre : elle aussi suit son époque. */
  private raiseAll(): void {
    const { rules } = this, { era } = rules;
    this.marks.show(rules.works, rules.yard, rules.seed, !rules.trip && rules.has('passeur') && rules.stands('port') ? (era < 2 ? 'pirogue' : era < 4 ? 'double' : 'voilier') : null);
  }
  private get quay(): Spot | null {
    return this.rules.works.find((w) => w.n === PORT) ?? null;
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
    const rank = Math.max(0, GUESTS.indexOf(rootOf(who) as Guest)) + (isKin(who) ? 2.5 : 0), fire = this.around.find((s) => s.matter.plan === 'foyer');
    if (fire) for (let k = 0; k < 8; k++) {
      const a = rank * 1.5 + k * 0.8 + 0.4 + (rank || GUESTS[0] === who ? 0 : 3), [x, z] = this.camp.from(fire, Math.sin(a) * 1.25, Math.cos(a) * 1.25);
      if (!this.closed(x, z) && !this.taken(x, z)) return { x, z, yaw: Math.atan2(fire.x - x, fire.z - z) };
    }
    return this.porch(rank);
  }

  /** Tout ce qui peut l'occuper : son métier, ce que tu viens de bâtir, le large, un repas, les autres. */
  private chores(m: Mind<Anyone>, night: boolean): Chore[] {
    // Un proche a deux métiers : l'un ou l'autre, selon le moment.
    const self = m.person.who, who = isKin(self) ? this.rules.face(self).trades[dice.roll() < 0.5 ? 0 : 1] : self, hall = this.table(m), fire = this.home(self), chat: Chore = { id: 'causer', eases: { compagnie: 0.85 }, steps: [] };
    if (night) return [{ ...task('veillee', { fatigue: 0.5, faim: 0.2, ouvrage: 0.6 }, { ...fire, long: 45, squat: dice.roll() < 0.7 ? 1 : 0, acts: dice.roll() < 0.4 ? ['chauffe'] : undefined }), pull: 1.4 }, chat];
    const all: Chore[] = [chat], dry = this.wet > 0.35 ? 0.35 : 1, of = (plan: Matter['plan']) => this.around.filter((s) => s.matter.plan === plan), heart = this.heart!;
    const by = (s: Structure, a: number, b: number): Spot | null => {
      const [x, z] = this.camp.from(s, a, b);
      return this.closed(x, z) || this.taken(x, z, m) ? null : { x, z, yaw: Math.atan2(s.x - x, s.z - z) };
    };
    const add = (id: string, eases: Chore['eases'], pull: number, ...steps: ([Spot | null | undefined, Omit<Step, keyof Spot>])[]) => {
      if (steps.every(([s]) => s)) all.push({ ...task(id, eases, ...steps.map(([s, more]) => ({ ...s!, ...more }))), pull });
    };
    const tool = toolOf(who, this.eraOf(self)), store = this.porch(1), any = <T>(list: T[]): T | undefined => list[Math.floor(dice.roll() * list.length)];
    if (who === 'passeur') {
      const s = of('ponton')[0];
      if (s) {
        const far = dice.roll() < 0.6, [x, z] = this.camp.from(s, far ? 0.12 : -0.2, JETTY.long - (far ? 0.5 : 1.3));
        add('peche', { ouvrage: 0.9 }, dry * 1.2, [{ x, z, yaw: s.yaw + (far ? 0 : -1.2) }, { long: 60, rod: true, take: BASES.poisson }], [store, { long: 5, acts: ['ramasser'], take: null }]);
        add('amarres', { ouvrage: 0.7 }, 1, [{ x, z, yaw: s.yaw }, { long: 18, squat: 1, acts: ['noue'] }]);
      }
      const { quay } = this;
      if (quay) {
        const [x, z] = fromQuay(quay, -0.42, QUAY.berth + 1.1), [ex, ez] = fromQuay(quay, 0.1, QUAY.long - 0.8), [cx, cz] = fromQuay(quay, 1.1, 1.1);
        add('coque', { ouvrage: 0.95 }, dry * 1.2, [{ x: cx, z: cz, yaw: quay.yaw + 1 }, { long: 7, acts: ['ramasser'], take: BASES.liane }], [{ x, z, yaw: quay.yaw - Math.PI / 2 }, { long: 24, squat: 0.8, acts: ['noue', 'pince'], take: null }]);
        add('horizon', { curiosite: 0.8, ouvrage: 0.4 }, 1, [{ x: ex, z: ez, yaw: quay.yaw }, { long: 18, acts: ['visiere', 'hanches'] }]);
        if (!s) add('peche', { ouvrage: 0.9 }, dry * 1.1, [{ x: ex, z: ez, yaw: quay.yaw }, { long: 60, rod: true, take: BASES.poisson }], [store, { long: 5, acts: ['ramasser'], take: null }]);
      }
      const mat = this.mat(), spot = mat && Math.hypot(mat.x - heart.x, mat.z - heart.z) < REACH ? this.beside(mat.x, mat.z, 1.5) : null;
      if (spot) add('large', { curiosite: 1, compagnie: 0.4 }, 2.2, [spot, { long: 14, squat: 1, acts: ['tete', 'pince'] }], [{ ...spot, yaw: 0 }, { long: 8, acts: ['salut', 'designe', 'oui'] }]);
    } else if (who === 'semeuse') {
      const plot = any(of('parcelle')), well = of('puits')[0] ?? of('citerne')[0], pen = this.around.find((s) => s.herd), bed = plot && (by(plot, 0.45, 1.1) ?? by(plot, -0.5, -1.1));
      add('terre', { ouvrage: 0.8 }, dry * 1.1, [bed, { long: 26, acts: ['beche'], tool }], [bed, { long: 10, squat: 0.6, acts: ['ramasser', 'petrit'] }]);
      if (pen) add('betes', { ouvrage: 0.8, compagnie: 0.4 }, dry * 1.3, [store, { long: 4, acts: ['ramasser'], take: BASES.epis }], [this.beside(pen.x, pen.z, PEN.r + 0.45), { long: 16, acts: ['tendre', 'ramasser', 'hanches'], take: null }]);
      if (well) add('eau', { ouvrage: 0.9 }, dry * 1.15, [by(well, 0, 1.15), { long: 9, acts: ['noue'], take: POT() }], [bed, { long: 9, acts: ['ramasser'], take: null }]);
      add('recolte', { ouvrage: 0.9 }, 1, [bed, { long: 14, acts: ['ramasser'], take: BASES.igname }], [store, { long: 5, acts: ['ramasser'], take: null }]);
    } else if (who === 'charpentier') {
      const bench = of('atelier')[0], at = bench && (by(bench, 0.35, 0.86) ?? by(bench, -0.45, 0.86));
      add('etabli', { ouvrage: 0.8 }, 1.1, [at, { long: 28, acts: ['cogne', 'taille'], tool }]);
      const wood = this.corner(heart.x, heart.z, 9, 18, (x, z) => !this.taken(x, z, m)), house = any(this.around.filter((s) => kindOf(s.matter)));
      add('bois', { ouvrage: 0.9 }, dry, [wood && { ...wood, yaw: Math.atan2(wood.x - heart.x, wood.z - heart.z) }, { long: 12, acts: ['cogne'], tool, take: BASES.bois }], [at, { long: 12, acts: ['cogne', 'taille'], tool, take: null }]);
      const raw = (this.works() ?? this.finish())?.s;
      if (raw) add('chantier', { ouvrage: 1 }, dry * 1.5, [at, { long: 6, acts: ['ramasser'], take: BASES.bois }], [this.beside(raw.x, raw.z, 2.1), { long: 24, acts: ['cogne', 'cogne', 'dresse'], tool, take: null }]);
      if (house) add('toits', { ouvrage: 0.85 }, 0.9, [this.beside(house.x, house.z, 1.9), { long: 18, acts: ['cogne', 'dresse', 'visiere'], tool }]);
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
      add('piste', { ouvrage: 0.8, curiosite: 0.8 }, dry * 1.2, [out, { long: 14, acts: ['guette'], tool }], [out && { ...out, yaw: out.yaw + 0.8 }, { long: 14, acts: ['guette', 'guette', 'designe'], tool, take: BASES.chair }], [by_ ?? store, { long: 6, acts: ['noue'], take: null }]);
      add('fumee', { ouvrage: 0.75 }, 1, [by_, { long: 20, squat: 0.5, acts: ['souffle', 'noue'] }]);
    } else if (who === 'tisseuse') {
      const pen = this.around.find((s) => s.matter.plan === 'enclos'), door = any(this.around.filter((s) => kindOf(s.matter)));
      add('tissage', { ouvrage: 0.85, compagnie: 0.15 }, 1.5, [(door && by(door, 1.2, 2.2)) ?? fire, { long: 34, squat: 1, acts: ['noue', 'pince', 'etend'] }]);
      add('liens', { ouvrage: 0.8 }, dry, [tie(this.corner(heart.x, heart.z, 8, 18, (x, z) => !this.taken(x, z, m))), { long: 10, acts: ['taille'], tool, take: BASES.liane }], [store, { long: 7, acts: ['noue'], take: null }]);
      if (pen) add('betes', { ouvrage: 0.7, compagnie: 0.4 }, dry, [this.beside(pen.x, pen.z, PEN.r + 0.45), { long: 16, acts: ['tendre', 'hanches'] }]);
    }
    const { yard: works, seed } = this.rules;
    if (works) {
      const [w, d] = SPAN[kindAt(seed, works.n)], [need] = missing(seed, works), site = works.n === PORT ? this.beside(...fromQuay(works, 0, -QUAY.ramp - 1.8), 0.9) : this.beside(works.x, works.z, Math.hypot(w, d) * 0.72 + 0.9);
      if (need) add('grand', { ouvrage: 0.9, compagnie: 0.3 }, dry * 1.7, [store, { long: 5, acts: ['ramasser'], take: LOADS[need[0]] ?? BASES.bois }], [site, { long: 16, acts: ['ramasser', 'designe', 'hanches'], take: null }]);
      else add('grand', { ouvrage: 1, compagnie: 0.4 }, dry * 2, [site, who === 'charpentier' ? { long: 26, acts: ['cogne', 'dresse'], tool } : { long: 26, acts: ['dresse', 'dresse', 'noue'] }]);
    }
    if (this.novel && this.time < this.novel.until) {
      const { s } = this.novel;
      add('voir', { curiosite: 1 }, 3, [this.beside(s.x, s.z, 1.6), { long: 12, acts: ['hanches', 'oui', 'tete'], done: () => (this.novel = null) }]);
    }
    if (this.wet > 0.35) {
      const roof = any(this.around.filter((s) => kindOf(s.matter)));
      if (hall) add('abri', { fatigue: 0.5, ouvrage: 0.3, compagnie: 0.3 }, 2.6, [hall, { long: 35, acts: ['bras', 'bavarde'] }]);
      else if (roof) add('abri', { fatigue: 0.5, ouvrage: 0.3 }, 2.2, [this.beside(roof.x, roof.z, 1.4), { long: 35, acts: ['bras'] }]);
    }
    const tour = this.corner(heart.x, heart.z, 5, 15, (x, z) => !this.taken(x, z, m));
    add('tour', { curiosite: 0.9 }, dry, [tour && { ...tour, yaw: dice.roll() * 6.283 }, { long: 14, acts: ['visiere', 'hanches', 'designe'] }]);
    add('repas', { faim: 1, fatigue: 0.15 }, 1, [store, { long: 4, acts: ['ramasser'], take: BASES.poisson }], [hall ?? fire, { long: 22, squat: hall ? 0 : 1, acts: ['mange'], take: null }]);
    add('repos', { fatigue: 0.9 }, 1, [fire, { long: 28, squat: dice.roll() < 0.6 ? 1 : 0 }]);
    return all;
  }

  /** Une place autour de la grande table, si la halle est debout. */
  private table(m: Mind<Anyone>): Spot | null {
    const at = this.rules.works.find((w) => kindAt(this.rules.seed, w.n) === 'halle');
    if (!at) return null;
    const c = Math.cos(at.yaw), n = Math.sin(at.yaw);
    for (let i = 0, k = Math.floor(dice.roll() * 8); i < 8; i++, k++) {
      const a = k % 2 ? 1.45 : -1.45, b = ((k >> 1) % 4) * 1.25 - 1.9, x = at.x + a * c + b * n, z = at.z - a * n + b * c;
      if (!this.closed(x, z) && !this.taken(x, z, m)) return { x, z, yaw: at.yaw + (a > 0 ? -Math.PI / 2 : Math.PI / 2) };
    }
    return null;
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
        this.bring(m);
      }
    }
    const gap = Math.hypot(at.x - v.eye.x, at.z - v.eye.z);
    if (gap < 12 && !m.visit) this.onWord(this.rules.colony ? 'ailleurs' : 'voisin');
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
    if (!m.visit) m.host.answer(m, ...this.told(this.rules.mime(p.who as Villager, this.site!)));
    return true;
  }

  /** Le soir, le premier arrivé au foyer le rallume. */
  private kindle(): void {
    const fire = this.around.find((s) => s.matter.plan === 'foyer');
    if (fire && this.site!.store) this.onWord('feu', fire);
  }

  private shyly(who: Villager): string {
    return `${isShe(who) ? 'Elle' : 'Il'} garde ses distances, les yeux sur tes mains.`;
  }

  greet(who: Villager): string {
    const m = this.mind(who);
    if (this.time < this.sulk) return this.shyly(who);
    const said = this.plea(who) ?? this.rules.mime(who, this.site!);
    m.host.answer(m, hello(true, false), ...this.told(said));
    return said.text;
  }
  /** Ses gestes, dans l'ordre : ce qu'il mime, le lieu dont il parle, puis, s'il lui manque quelque chose, ses paumes ouvertes vers toi. */
  private told({ sign, where, calm }: Mime): Told[] {
    const { heart, rules } = this, yard = rules.yard, bed = this.around.find((s) => s.crop), mine = this.around.find((s) => s.matter.plan === 'ponton');
    const to = where === 'grenier' ? heart : where === 'chantier' ? yard : where === 'terre' ? bed : where === 'mer' ? (mine ?? { x: this.shoreward().x, z: this.shoreward().z }) : null;
    return [sign, ...(to ? [{ x: to.x, z: to.z }] : []), ...(calm || sign === 'demande' ? [] : ['demande' as const])];
  }
  /** Du côté de l'eau, vu du grenier. */
  private shoreward(): { x: number; z: number } {
    const { x, z } = this.heart!, d = Math.hypot(x, z) || 1;
    return { x: x + (x / d) * 60, z: z + (z / d) * 60 };
  }
  /** Blessés, ils gardent leurs distances ; ceux d'une autre île sont un peu réservés. */
  protected mood(m: Mind<Anyone>): number {
    return this.time < this.sulk ? -0.8 : m.visit || (isKin(m.person.who as Villager) && isCaller(rankOf(m.person.who as KinId))) ? 0.2 : 0.9;
  }

  /** Ce que montre quelqu'un d'une autre île : ce qui manque chez lui ; null si c'est quelqu'un d'ici. */
  private plea(who: Villager): Mime | null {
    const call = this.sail?.call;
    if (!isKin(who) || !isCaller(rankOf(who)) || !call) return null;
    const { seed, towns, aided } = this.rules, he = isShe(who) ? 'Elle' : 'Il', lack = lackOf(seed, call, towns);
    return aided === call.day ? { sign: 'coeur', calm: true, text: `${he} pose la paume sur son cœur, puis montre la proue de sa pirogue. Là-bas, on saura.` } : { sign: lack.sign, text: `${he} montre l’horizon, ${lack.text}.` };
  }
  /** Tendre une chose à qui vient d'ailleurs : il ne prend que ce qui manque chez lui, et ne repart pas sans rien rendre. */
  private oblige(who: Villager, matter: Matter): Answer {
    const m = this.mind(who), he = isShe(who) ? 'Elle' : 'Il', { rules } = this, { call } = this.sail!, lack = lackOf(rules.seed, call, rules.towns), all = weighed(matter, lack), done = rules.aided === call.day;
    const say = (sign: Sign, text: string, back?: Matter): Answer => (m.host.answer(m, sign), { text, taken: !!back, back });
    if (all === 'crainte') return say('recul', `${he} recule d’un pas. Cela bat encore.`);
    if (done || all === 'non') return say(done ? 'coeur' : 'non', done ? `${he} referme tes doigts dessus : tu as déjà donné.` : `${he} repousse doucement ta main, montre l’horizon, ${lack.text}.`);
    const back = thanks(call, rules.seed, rules.towns);
    rules.aided = call.day;
    if (all === 'manque') this.onAid(call.n);
    return say('coeur', `${he} ${all === 'manque' ? `serre ton présent contre ${he === 'Il' ? 'lui' : 'elle'}, et montre sa pirogue` : 'met ta parure à son cou, tout de suite'}. Puis te met quelque chose dans la main : ${back.name.toLowerCase()}.`, back);
  }

  /** Tendre une chose : elle va où elle sert au village, sinon elle revient. */
  give(who: Villager, matter: Matter): Answer {
    if (this.time >= this.sulk && this.plea(who)) return this.oblige(who, matter);
    const a = this.accept(who, matter), { colony, ties, seed } = this.rules;
    if (!a.taken || !colony) return a;
    const back = thank(ties, colony, seed, this.days);
    return back ? { ...a, back, text: `${a.text} Puis ${isShe(who) ? 'elle' : 'il'} te met quelque chose dans la main : ${back.name.toLowerCase()}.` } : a;
  }
  private accept(who: Villager, matter: Matter): Answer {
    const m = this.mind(who), he = isShe(who) ? 'Elle' : 'Il', { store, bench } = this.site!;
    if (this.time < this.sulk) return { text: this.shyly(who), taken: false };
    const say = (sign: Sign, text: string, taken: boolean): Answer => {
      m.host.answer(m, sign);
      return { text, taken };
    };
    if (isDread(matter)) return say('recul', `${he} recule d’un pas. Cela bat encore.`, false);
    if (isGift(matter)) return say('coeur', `${he} l’accroche à son cou, tout de suite, et ne la quittera plus.`, true);
    if (this.rules.offer(matter)) return say('oui', `${he} le soupèse, regarde le chantier, et y court.`, true);
    if (this.rules.lend(who, matter, this.days)) {
      if (isTool(matter)) m.person.equip(matter, this.items);
      return say('coeur', `${he} passe le pouce sur le fil, siffle, et glisse la chose à sa ceinture. ${isShe(who) ? 'Elle' : 'Il'} ne reviendra pas à la pierre.`, true);
    }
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

/** Distance au rivage d'une voile qui arrive ; `k` : ce qu'il reste du trajet, de 1 à 0. */
const offAt = (k: number): number => Math.max(0, OFFING * Math.max(0, k) ** 1.25 - 0.2);
/** Ce que l'on porte au chantier, à défaut de mieux. */
const LOADS: Partial<Record<Role, Matter>> = { manche: BASES.bois, lien: BASES.liane, nappe: BASES.fougere, dur: BASES.pierre, terre: BASES.argile, poix: BASES.resine };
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
