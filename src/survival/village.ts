import { ease, first, lend, manners, METAL, proud, boast, readVogue, SPREAD, tide, townEra, type Vogue } from './customs';
import { colonyOf, readTies, type Colony, type Ties } from './neighbours';
import { assemble, cook, usesOf } from '../craft/assemble';
import { bake } from '../craft/kiln';
import type { Bag } from '../craft/bag';
import { BASES, type Matter } from '../craft/matter';
import type { Role } from '../craft/plans';
import { feed, given, hungry, take, tempts, type Herd } from './herd';
import { growth, damp, reap, sprouts, type Crop } from './garden';
import type { Sign } from './meeting';
import { edible } from './voyage';
import { stall } from './barter';
import { eventAt } from './events';
import { offshore, settleVisit, told, visitOf } from './ties';
import { callOf, faceOf, isCaller, PASSED, trade, VISITED, type Call, type Town } from './callers';
import { honed, wearOf } from '../craft/wear';
import { departed, haul, RATION, readTrip, returned, sailing, type Trip } from './expeditions';
import { blend, CRAFT, isKin, rankOf, relative, rootOf, type KinId, type Relative } from './kin';
import { bring, coursesOf, fitYard, HAND, heave, kindAt, lowering, mastRank, PORT, missing, moved, readWorks, readYard, together, untouched, type Landmark, type Turn, type WorkKind, type Yard } from './works';

/**
 * Ton village : qui vient, à quelles conditions, et ce que chacun y fait. Sans Three.js.
 * Le grenier en est le cœur. Personne n'obéit ni ne sert : on vient parce qu'il y a un toit, à manger et de quoi s'occuper.
 * Tout se rattrape d'après `days` : loin de l'île, le village ralentit, mais rien ne se perd.
 */
export type Guest = 'passeur' | 'semeuse' | 'charpentier' | 'potiere' | 'pisteur' | 'tisseuse';
export const GUESTS: Guest[] = ['passeur', 'semeuse', 'charpentier', 'potiere', 'pisteur', 'tisseuse'];
/** À partir d'autant, c'est un village ; les suivants ne viennent que là où l'on vit déjà. */
export const HAMLET = 3;
export const isShe = (who: string): boolean => /semeuse$|potiere$|tisseuse$/.test(who);
export const isGuest = (who: string): who is Guest => (GUESTS as string[]).includes(who);
/** Un des six, ou l'un de leurs proches. */
export const isVillager = (who: string): who is Guest | KinId => isGuest(who) || isKin(who);

/** Distance au grenier au-delà de laquelle un ouvrage n'est plus du village. */
export const REACH = 45;
/** Jours avant que le village ne choisisse lui-même où rebâtir ce qu'il a démonté. */
const WAIT = 1.5;
/** Vivres qu'il faut voir au grenier pour oser s'installer, par personne. */
export const WELCOME = 4;
/** Ce que tiennent le grenier et l'établi avant qu'on cesse d'y ajouter. */
const FULL = 30, HEAP = 24;
const roomFor = (people: number) => FULL + 4 * Math.max(0, people - HAMLET);
/** Temps entre deux arrivées, en jours. */
const PAUSE = 0.4;
const STEP = 0.125;

/** Le village tel que ses ouvrages le montrent. */
export interface Site {
  /** Places sous un toit, la tienne comprise. */
  beds: number;
  store: Bag | null;
  bench: Bag | null;
  jetty: boolean;
  /** Point d'eau douce tout proche. */
  well: boolean;
  plots: { crop?: Crop }[];
  /** Les gens du foyer te font une place au feu. */
  friend: boolean;
  /** Un feu, une lampe de chemin, des bêtes, une parcelle que l'eau atteint seule. */
  fire?: boolean;
  lamp?: boolean;
  herds?: Herd[];
  piped?: boolean;
  /** Ce qui attire ceux d'après : un four, un fumoir, un enclos. */
  kiln?: boolean;
  smoke?: boolean;
  pen?: boolean;
  /** La pièce qu'attend une maison commencée ; s'il manque des lits (`short`), une nouvelle carcasse. */
  yard?: (short: boolean) => Piece | null;
  /** La pose ; faux si ce n'est pas le moment. */
  lay?: (m: Matter) => boolean;
  /** Ferme un côté ouvert d'une cabane ; faux s'il n'y en a pas. */
  mend: (panel: Matter) => boolean;
  /** Où planter les piquets d'un grand ouvrage ; null si rien ne s'y prête, ou si ce n'est pas le moment. */
  ground?: (kind: WorkKind, n: number) => { x: number; z: number; yaw: number } | null;
}

/** Une maison, dans l'ordre où elle monte. */
export type Piece = 'ossature' | 'toit' | 'mur' | 'litiere' | 'porte' | 'torchis' | Better;
/** Ce que les époques ajoutent à une maison finie : on épaissit, on enduit, on bâtit en pierre, et l'on accroche ses couleurs. */
export type Better = 'epais' | 'etanche' | 'pierre' | 'couleurs';
/** Ce qu'il reste à faire à une maison close, à l'époque `era`. `worn` : l'époque dont elle porte les couleurs. */
export function betterment(era: number, roof: number, stone: boolean, worn: number): Better | null {
  if (era >= 2 && roof < 0.8) return 'epais';
  if (era >= METAL && roof < 1) return 'etanche';
  if (era >= METAL + 1 && !stone) return 'pierre';
  return era >= 2 && worn < era ? 'couleurs' : null;
}
export const isBetter = (p: Piece | undefined): p is Better => p === 'epais' || p === 'etanche' || p === 'pierre' || p === 'couleurs';

export interface Settled { who: Guest; since: number }
/** Un proche venu les rejoindre. */
export interface Joined { id: KinId; since: number }
export interface Village { folk: Settled[]; kin?: Joined[]; /** L'époque qui gagne le village. */ vogue?: Vogue; /** Grands ouvrages debout, celui qui monte, et le jour où l'on pensera au suivant. */ works?: Landmark[]; yard?: Yard; /** Loin de chez toi : ouvrages déjà posés, et ce que l'on se doit. */ laid?: number; ties?: Ties; /** Jour de la dernière visite de voisins à qui l'on a donné ce qui manquait. */ aided?: number; /** Ouvrage démonté, en fagots, et le jour où il l'a été. */ bundle?: { n: number; since: number }; rest?: number; /** Le passeur, parti vers une autre île. */ trip?: Trip; /** Jour jusqu'où le travail est compté. */ seen: number; /** Travail commencé, par métier, et repas dus. */ done: Partial<Record<Guest | KinId, number>>; owed: number; turn: number }

/** Ce qui fait venir chacun, et comment il le montre quand cela manque. */
const CALLS: Record<Guest, (s: Site) => boolean> = {
  passeur: (s) => s.friend && s.jetty,
  semeuse: (s) => s.friend && s.plots.length > 0,
  charpentier: (s) => !!s.bench,
  potiere: (s) => s.friend && !!s.kiln,
  // Celui-là non plus n'attend l'accord de personne : il a suivi l'odeur de la fumée.
  pisteur: (s) => !!s.smoke,
  tisseuse: (s) => s.friend && !!s.pen,
};

const food = (b: Bag | null): number => b?.list().reduce((n, { matter, count }) => n + (edible(matter) ? count : 0), 0) ?? 0;
const size = (b: Bag): number => b.list().reduce((n, s) => n + s.count, 0);

/** Ce qui fait qu'il fait bon vivre quelque part ; il en suffit de `COSY` pour que cela se sente. */
export type Comfort = 'eau' | 'feu' | 'lampe' | 'table' | 'betes' | 'champ';
export const COMFORTS: Comfort[] = ['eau', 'feu', 'table', 'lampe', 'champ', 'betes'];
export const COSY = 4;
const VARIED = 3;
export function comforts(s: Site, days: number): Comfort[] {
  const has: Record<Comfort, boolean> = {
    eau: s.well, feu: !!s.fire, lampe: !!s.lamp, champ: !!s.piped,
    table: (s.store?.list().filter((x) => edible(x.matter)).length ?? 0) >= VARIED,
    betes: !!s.herds?.some((h) => !hungry(h, days)),
  };
  return COMFORTS.filter((c) => has[c]);
}
/** Ce qu'une main montre, quand il manque cela. */
const LACKS: Record<Comfort, string> = {
  eau: 'creuse du geste un trou très profond, puis boit dans sa main vide',
  feu: 'tend ses paumes vers un feu qui n’est pas là, et frissonne exprès',
  table: 'compte ce qu’il y a au grenier : toujours la même chose, sur un seul doigt',
  lampe: 'plisse les yeux, la main au front, comme en pleine nuit, et ne voit pas ses propres pieds',
  champ: 'suit du doigt un chemin d’eau qui descendrait, de loin, jusqu’à la terre des semis',
  betes: 'tend une poignée d’herbe à une bête qui n’est pas là, et bêle tout doucement',
};

/** Le geste qui va avec chaque manque, chaque pièce, chaque contentement : ce que disent les mots se voit d'abord. */
const LACK: Record<Comfort, Sign> = { eau: 'creuse', feu: 'chauffe', table: 'compte', lampe: 'visiere', champ: 'designe', betes: 'tendre' };
const PIECE: Record<Piece, Sign> = { ossature: 'dresse', toit: 'toit', mur: 'etend', litiere: 'dort', porte: 'etend', torchis: 'petrit', epais: 'etend', etanche: 'colle', pierre: 'frappe', couleurs: 'etend' };
const SHOW: Partial<Record<Role, Sign>> = { manche: 'grand', lien: 'noue', nappe: 'etend', dur: 'frappe', terre: 'petrit', poix: 'colle' };
const CONTENT: Record<Guest, Sign> = { passeur: 'grand', semeuse: 'tendre', charpentier: 'tendre', potiere: 'coeur', pisteur: 'designe', tisseuse: 'noue' };
/** Un geste, ce qu'on en comprend, et le lieu qu'il désigne ensuite ; `calm` : il ne demande rien. */
export interface Mime { sign: Sign; text: string; where?: 'grenier' | 'chantier' | 'mer' | 'terre'; calm?: boolean }

export type Want = 'grenier' | 'vivres' | 'toit' | 'metier';

export class Hamlet {
  readonly folk: Settled[];
  readonly kin: Joined[];
  readonly works: Landmark[];
  yard: Yard | null;
  /** Un ouvrage démonté qui attend qu'on lui montre sa place. */
  bundle: { n: number; since: number } | null;
  trip: Trip | null;
  private rest: number;
  private seen: number;
  private readonly done: Partial<Record<Guest | KinId, number>>;
  private owed: number;
  private turn: number;
  /** Le grenier est vide : on ralentit, on ne part pas. */
  hungry = false;
  /** Graine et époque de la partie : elles disent ce que les pirogues apportent. */
  seed = 0;
  era = 0;
  /** L'époque qui gagne le village, de l'un à l'autre. */
  vogue: Vogue | null = null;
  /** Ce qui se passe entre les gens, et que le journal retient. */
  onTale: (days: number, what: string) => void = () => {};
  /** Un grand ouvrage commence, monte d'une assise, ou s'achève. */
  onWork: (turn: NonNullable<Turn> | 'piquets', n: number) => void = () => {};
  /** Loin de chez toi : qui s'y installe, combien de ses ouvrages sont faits, et ce que l'on se doit. */
  colony: Colony | null = null;
  laid: number;
  readonly ties: Ties;
  /** Rang des îles lointaines que tu as trouvées : le passeur ne va que là. */
  known: readonly number[] = [];
  /** Les îles où d'autres ont pu s'installer : ce sont elles qui envoient leurs voiles. */
  towns: readonly Town[] = [];
  /** Jour de la visite où l'on a déjà donné ce qui manquait. */
  aided: number;
  /** Ce que les îles voisines ont à échanger. */
  cargo: readonly Matter[] = [];

  constructor(v: Village | undefined, days: number) {
    this.folk = v?.folk.map((f) => ({ ...f })) ?? [];
    this.kin = v?.kin?.map((k) => ({ ...k })) ?? [];
    this.works = v?.works?.map((w) => ({ ...w })) ?? [];
    this.yard = v?.yard ? { ...v.yard, got: [...v.yard.got] } : null;
    this.vogue = v?.vogue ? { ...v.vogue } : null;
    this.bundle = v?.bundle ?? null;
    this.laid = v?.laid ?? 0;
    this.aided = v?.aided ?? -1;
    this.ties = v?.ties ? { ...v.ties } : { warm: 0, day: 0, n: 0 };
    this.trip = v?.trip ?? null;
    this.rest = v?.rest ?? 0;
    this.seen = Math.min(v?.seen ?? days, days);
    this.done = { ...v?.done };
    this.owed = v?.owed ?? 0;
    this.turn = v?.turn ?? 0;
  }

  toJSON(): Village {
    const short = (n: number) => +n.toFixed(4);
    return { folk: this.folk, ...(this.kin.length && { kin: this.kin }), ...(this.vogue && { vogue: this.vogue }), ...(this.works.length && { works: this.works }), ...(this.yard && { yard: this.yard }), ...(this.bundle && { bundle: this.bundle }), ...(this.laid && { laid: this.laid }), ...(this.ties.warm && { ties: this.ties }), ...(this.aided >= 0 && { aided: this.aided }), ...(this.trip && { trip: this.trip }), ...(this.rest && { rest: short(this.rest) }), seen: short(this.seen), done: Object.fromEntries(Object.entries(this.done).map(([k, n]) => [k, short(n!)])), owed: short(this.owed), turn: this.turn };
  }

  /** Jours écoulés depuis le dernier compte. */
  late(days: number): number {
    return days - this.seen;
  }

  has(who: Guest | KinId): boolean {
    return isKin(who) ? this.kin.some((k) => k.id === who) : this.folk.some((f) => f.who === who);
  }
  /** Tous ceux qui vivent là. */
  get people(): number {
    return this.folk.length + this.kin.length;
  }
  /** Parti en mer. */
  abroad(who: Guest | KinId): boolean {
    return who === 'passeur' && !!this.trip;
  }
  /** Ce proche-là, tel que la graine le veut. */
  private readonly faces = new Map<number, Relative>();
  private born = NaN;
  face(id: KinId): Relative {
    if (this.born !== this.seed) this.faces.clear(), (this.born = this.seed);
    const n = rankOf(id);
    let r = this.faces.get(n);
    if (!r) this.faces.set(n, (r = isCaller(n) ? faceOf(this.seed, n) : relative(this.seed, n)));
    // Qui est là reste qui il est, même si la graine venait à changer.
    return r.id === id ? r : { ...r, id, like: rootOf(id) as Guest, trades: [rootOf(id) as Guest, r.trades[1] === rootOf(id) ? r.trades[0] : r.trades[1]] };
  }

  /** Ce qui retient encore le prochain, ou null si rien ne manque. */
  want(s: Site): Want | null {
    if (!s.store) return 'grenier';
    if (s.beds + (this.stands('halle') ? HALL : 0) < this.people + 2) return 'toit';
    if (food(s.store) < WELCOME * (this.people + 1)) return 'vivres';
    // Tous sont là : ce sont maintenant leurs proches qui viennent, sans autre raison qu'eux.
    if (this.folk.length === GUESTS.length) return null;
    return this.next().some((g) => CALLS[g](s)) ? null : 'metier';
  }
  /** Ceux qui peuvent encore venir : les trois premiers d'abord. */
  private next(): Guest[] {
    return GUESTS.filter((g, i) => !this.has(g) && (i < HAMLET || this.folk.length >= HAMLET));
  }

  /** L'époque où l'on vit ici : la tienne chez toi, la leur sur leur île. */
  timesAt(days: number): number {
    return this.colony ? townEra(this.colony, days) : this.era;
  }
  /** Un outil de métal, tendu à qui n'en a pas : il le garde pour lui. Vrai s'il change ses habitudes. */
  lend(who: Guest | KinId, m: Matter, days: number): boolean {
    const v = this.vogue && lend(this.seed, this.vogue, who, m, days);
    if (v) this.vogue = v;
    return !!v;
  }
  /** Celle de cette personne-ci, qui a pris le pli ou pas encore. */
  mannersOf(who: Guest | KinId, days: number): number {
    return this.vogue ? manners(this.seed, this.vogue, who, days) : this.timesAt(days);
  }
  /** Les temps ont-ils changé ? Personne ne s'y met le même jour. */
  private follow(days: number): void {
    if (!this.people) return;
    const was = this.vogue;
    this.vogue = tide(was ?? undefined, this.timesAt(days), days);
    const lead = this.colony || !this.vogue || this.vogue.from >= this.vogue.era ? null : first(this.seed, this.folk.map((f) => f.who));
    if (!lead || this.vogue.told === this.vogue.era || manners(this.seed, this.vogue, lead, days) < this.vogue.era) return;
    this.vogue = { ...this.vogue, told: this.vogue.era };
    if (this.vogue.era >= 2) this.onTale(days, SPREAD(TITLED[lead], this.vogue.era));
  }

  /** Celui qui viendrait maintenant. */
  caller(s: Site, days: number): Guest | KinId | null {
    if (this.colony) {
      // Là-bas, on vient par le bouche-à-oreille, quand il y a de la place, et sans hâte.
      const last = this.kin.at(-1);
      return !last || this.laid < this.colony.stages.length || days - last.since < 3 + this.kin.length * 0.4 || s.beds <= this.people || !s.store || food(s.store) < WELCOME * (this.people + 1) ? null : this.newcomer();
    }
    if (this.want(s) || this.folk.some((f) => days - f.since < PAUSE)) return null;
    if (this.folk.length < GUESTS.length) return this.next().find((g) => CALLS[g](s)) ?? null;
    // Une famille ne quitte pas sa terre pour un lieu où l'on vit mal ; et la nouvelle met de plus en plus de temps à courir.
    const last = this.kin.at(-1)?.since ?? Math.max(...this.folk.map((f) => f.since));
    return days - last < FAMILY + this.kin.length * 0.15 || comforts(s, days).length < COSY ? null : this.newcomer();
  }
  /** Le proche suivant, dans l'ordre que veut la graine. */
  newcomer(): KinId {
    return relative(this.seed, 1 + Math.max(0, ...this.kin.map((k) => rankOf(k.id)))).id;
  }

  settle(who: Guest | KinId, days: number): void {
    if (this.has(who)) return;
    if (isKin(who)) this.kin.push({ id: who, since: days });
    else this.folk.push({ who, since: days });
  }

  /** Change quand un emplacement a été refusé : on cherchera ailleurs. */
  get turned(): number {
    return this.spurned;
  }
  private spurned = 0;
  /** Un grand ouvrage de cette sorte est debout. */
  stands(kind: WorkKind): boolean {
    return this.works.some((w) => kindAt(this.seed, w.n) === kind);
  }
  /** Ce que tu apportes au chantier ; faux si cela n'y sert à rien. */
  offer(m: Matter): boolean {
    return !!this.yard && bring(this.seed, this.yard, m);
  }
  /** Cela irait-il au chantier ? */
  suits(m: Matter): boolean {
    return !!this.yard && bring(this.seed, { ...this.yard, got: [...this.yard.got] }, m);
  }
  /** Tu tires sur la corde avec eux. */
  pull(days: number): void {
    if (this.yard) this.settled(heave(this.seed, this.yard, HAND * (1 + this.people / 6)), days);
  }
  /** Les piquets arrachés, tant que rien n'est posé : ils iront voir ailleurs, un autre jour. */
  uproot(days: number): boolean {
    if (!this.yard || !untouched(this.yard)) return false;
    if (this.yard.kept) {
      // Ses pièces restent en fagots : on lui cherche une autre place.
      this.bundle = { n: this.yard.n, since: days };
      this.yard = null;
      return true;
    }
    this.yard = null;
    this.spurned++;
    this.rest = days + 0.5;
    return true;
  }
  /** On descend un ouvrage pour le rebâtir ailleurs ; un seul chantier à la fois. */
  lower(n: number): boolean {
    const i = this.works.findIndex((w) => w.n === n);
    if (i < 0 || this.yard || this.bundle || !this.people) return false;
    this.yard = lowering(this.seed, this.works.splice(i, 1)[0]);
    return true;
  }
  /** Sa nouvelle place est choisie. */
  replant(at: { x: number; z: number; yaw: number }): boolean {
    if (!this.bundle || this.yard) return false;
    this.yard = moved(this.seed, { n: this.bundle.n, ...at });
    this.bundle = null;
    return true;
  }
  private settled(t: Turn, now: number): void {
    const y = this.yard!;
    if (!t) return;
    if (t === 'defait') {
      this.bundle = { n: y.n, since: now };
      this.yard = null;
    }
    if (t === 'fini') {
      this.works.push({ n: y.n, x: y.x, z: y.z, yaw: y.yaw });
      this.yard = null;
      this.rest = now + REST + Math.min(4, mastRank(y.n) * 0.4);
    }
    this.onWork(t, y.n);
  }
  private readonly part = { left: 0 };
  /** Le grand ouvrage du moment : en choisir un quand tout va bien, puis y travailler ensemble. */
  private raise(s: Site, now: number, pace: number, cosy: boolean): void {
    if (this.yard) return this.settled(together(this.seed, this.yard, 1 + this.people / 3, STEP * pace * (this.hungry ? 0.4 : 1), this.part, s.bench), now);
    if (this.bundle) {
      // Personne ne leur montre où : ils finissent par choisir.
      const at = now > this.bundle.since + WAIT && s.ground ? s.ground(kindAt(this.seed, this.bundle.n), this.bundle.n) : null;
      if (at) this.replant(at);
      return;
    }
    if (!cosy || this.hungry || this.people < HAMLET || now < this.rest || !s.ground) return;
    const up = new Set(this.works.map((w) => w.n)), next = 1 + Math.max(2, ...[...up].filter((n) => n !== PORT));
    for (const n of [...(up.size && s.jetty && !this.colony ? [PORT] : []), 0, 1, 2, next]) {
      if (up.has(n)) continue;
      const at = s.ground(kindAt(this.seed, n), n);
      if (!at) continue;
      this.yard = { n, ...at, stage: 0, got: coursesOf(this.seed, n)[0].needs.map(() => 0), toil: 0 };
      // Le temps de voir les piquets, et de les refuser si l'on tenait à cet endroit.
      this.part.left = -2 * (1 + this.people / 3);
      return this.onWork('piquets', n);
    }
  }

  /** Le passeur part vers une île que tu as trouvée, et en revient. Il lui faut un feu pour le retour, un ponton et des vivres. */
  private sail(s: Site, now: number): void {
    const store = s.store!;
    if (this.trip) {
      if (now < this.trip.until) return;
      const goods = haul(this.seed, this.trip), host = this.towns.find((t) => t.n === this.trip!.to), met = host && now >= (colonyOf(this.seed, host.n, host.since, host.help)?.from ?? Infinity);
      // Là où d'autres vivent, on ne le laisse pas repartir sans rien.
      if (met) goods.push([colonyOf(this.seed, host.n, host.since)!.goods[0], 1]);
      for (const [m, n] of goods) (stores(m) || !s.bench ? store : s.bench).add(m, n);
      this.onTale(now, returned(this.seed, this.trip, goods) + (met ? ' On l’y a reçu à table.' : ''));
      this.trip = null;
      return;
    }
    if (!this.has('passeur') || !(s.jetty || this.stands('port')) || !this.stands('vigie') || food(store) < this.people + RATION + 2) return;
    const t = sailing(this.seed, this.known, now - STEP, now, this.stands('port'));
    if (!t) return;
    for (let i = 0; i < RATION; i++) {
      const meal = store.list().filter((x) => edible(x.matter)).sort((a, b) => b.count - a.count)[0].matter;
      store.take([meal]);
    }
    this.trip = t;
    this.onTale(now, departed(this.seed, t));
  }

  /** Rattrape le travail jusqu'à `days`. `here` : tu es sur l'île ; sinon tout va trois fois moins vite. */
  advance(s: Site, days: number, here: boolean): void {
    if (days < this.seen) this.seen = days;
    if (this.yard) this.yard = fitYard(this.seed, this.yard);
    this.follow(days);
    while (this.seen + STEP <= days) {
      this.seen += STEP;
      if (!this.people || !s.store) continue;
      this.step(s, this.seen, here ? 1 : 1 / 3);
      this.mingle(s, this.seen);
      this.sail(s, this.seen);
    }
  }

  /** La voile du jour, retenue tant que rien ne change ; nulle part ailleurs que chez toi. */
  private sails: { key: string; call: Call | null } = { key: '', call: null };
  call(days: number): Call | null {
    const day = Math.floor(days), beacon = this.stands('vigie'), quay = this.stands('port'), key = `${day},${beacon},${quay},${this.seed},${this.towns.map((t) => `${t.n}:${t.since}:${t.help}`).join()}`;
    if (this.colony || !this.towns.length) return null;
    if (this.sails.key !== key) this.sails = { key, call: callOf(this.seed, day, this.towns, beacon, quay) };
    return this.sails.call;
  }

  /** Les autres : une visite qui s'achève, une pirogue qui repart. Chacune ne compte qu'une fois. */
  private mingle(s: Site, now: number): void {
    const ends = (t: number) => t <= now && t > now - STEP, store = s.store!, { people } = this;
    const v = s.friend ? visitOf(Math.floor(now - STEP / 2), this.folk) : null;
    if (v && ends(v.until) && !this.abroad(v.who as Guest)) this.onTale(v.until, told(settleVisit(v, store, s.bench, people)));
    const c = this.call(now - STEP / 2);
    if (c && ends(c.until)) this.onTale(c.until, c.lands ? VISITED(this.seed, c, trade(c, store, s.bench, people)) : PASSED(this.seed, c));
    const h = this.has('passeur') && !this.trip ? eventAt('natte', now - STEP) : null;
    if (!h || !ends(h.to)) return;
    const deal = offshore(stall(h, this.seed, this.era, this.cargo), store, s.bench, people);
    if (deal) this.onTale(now, `Le passeur a ramé jusqu’à la pirogue. Au village, une chose venue du large : ${deal.left.name.toLowerCase()}.`);
  }

  /** Rien d'important ne manquait, au dernier compte. */
  private cosy: boolean | null = null;
  private step(s: Site, now: number, pace: number): void {
    const store = s.store!, good = comforts(s, now).length, cosy = good >= COSY;
    if (cosy !== this.cosy) {
      const was = this.cosy;
      this.cosy = cosy;
      // Au premier regard d'une partie reprise, rien n'est nouveau.
      if (cosy && was === false) this.onTale(now, 'Au village, on a chanté en travaillant. Rien d’important n’y manque.');
    }
    // Chacun mange une fois par jour, moins quand l'ouvrage ralentit.
    // Un moulin tire davantage du même grain.
    this.owed += this.people * STEP * pace * (this.stands('moulin') ? MILL : 1);
    for (; this.owed >= 1; this.owed--) {
      // S'il y a des bêtes, on mange d'abord ce dont elles ne voudraient pas.
      const spare = (m: Matter) => usesOf(m).nourrir + (s.herds?.length && tempts(m) ? 1 : 0), meal = store.list().filter((x) => edible(x.matter)).sort((a, b) => spare(a.matter) - spare(b.matter))[0]?.matter;
      this.hungry = !meal;
      if (!meal) {
        this.owed = 1;
        break;
      }
      store.take([meal]);
      if (meal.keeps) store.add(meal.keeps);
    }
    if (food(store)) this.hungry = false;
    // Chaque mât dressé ensemble soude un peu plus le village.
    const zeal = STEP * pace * (this.hungry ? 0.4 : 1 + (EASE * good) / COMFORTS.length + Math.min(0.3, 0.03 * this.works.filter((w) => kindAt(this.seed, w.n) === 'mat').length));
    for (const { who } of this.folk) {
      if (this.abroad(who)) continue;
      const n = (this.done[who] ?? 0) + zeal * ease(this.mannersOf(who, now));
      this.done[who] = n % LONG[who];
      if (n >= LONG[who]) this.labour(who, s, now);
    }
    for (const { id } of this.kin) this.twofold(id, s, now, zeal);
    this.raise(s, now, pace, cosy);
  }
  /** Un proche a deux métiers : l'un, l'autre, et de temps en temps ce que les deux ensemble permettent. */
  private twofold(id: KinId, s: Site, now: number, zeal: number): void {
    const { trades } = this.face(id), was = this.done[id] ?? 0, turn = Math.floor(was) % ROUND, trade = trades[turn % 2], n = was + (zeal * ease(this.mannersOf(id, now))) / LONG[trade];
    this.done[id] = n % ROUND;
    if (Math.floor(n) === Math.floor(was)) return;
    if (turn < ROUND - 1) return this.labour(trade, s, now);
    const m = blend(trades), to = stores(m) ? s.store! : s.bench;
    if (to && to.count(m.key) < 2 && size(to) < (to === s.store ? roomFor(this.people) : HEAP)) to.add(m);
  }

  private labour(who: Guest, s: Site, now: number): void {
    const store = s.store!, room = size(store) < roomFor(this.people);
    if (who === 'passeur' && (s.jetty || this.colony) && room) store.add(BASES.poisson);
    if (who === 'semeuse' && !this.herd(s, store, room, now)) this.tend(s, store, room, now);
    if (who === 'charpentier' && s.bench) this.carve(s, s.bench);
    if (who === 'potiere' && s.kiln) this.fire(s, store, room);
    if (who === 'pisteur') this.track(s, store, room);
    if (who === 'tisseuse' && !this.herd(s, store, room, now) && s.bench) this.weave(s.bench);
  }

  /** Garnir une auge qui baisse, tant qu'il reste de quoi manger, et rapporter les œufs. */
  private herd(s: Site, store: Bag, room: boolean, now: number): boolean {
    for (const h of s.herds ?? []) {
      const low = h.fed - now < 0.5 && food(store) > this.people, hay = low ? store.list().filter((x) => tempts(x.matter) && x.count > 1).sort((a, b) => b.count - a.count)[0]?.matter : null;
      if (hay) {
        for (let i = 0; i < ARMFUL && store.count(hay.key) > 1 && feed(h, now); i++) store.take([hay]);
        return true;
      }
      const n = room && h.species === 'rale' ? given(h, now) : 0;
      if (n) {
        take(h, n, now);
        store.add(BASES.oeuf, n);
        return true;
      }
    }
    return false;
  }

  /** Récolter ce qui est mûr en gardant de quoi replanter, semer ce qui est nu, arroser ce qui a soif. */
  private tend(s: Site, store: Bag, room: boolean, now: number): void {
    const ripe = room && s.plots.find((p) => p.crop && growth(p.crop, now) >= 1);
    if (ripe) {
      // Elle garde un pied pour replanter, et met de côté les variétés nées du voisinage.
      const { matter, beside, fed, rich } = ripe.crop!;
      for (const [m, n] of reap(ripe.crop!, now)) store.add(m, m.key === matter.key ? n - 1 : n);
      ripe.crop = { matter, ...(beside && { beside }), ...(fed !== undefined && { fed }), ...(rich && { rich }), since: now, water: s.well ? [now] : [] };
      return;
    }
    const bare = s.plots.find((p) => !p.crop), seed = bare && store.list().filter((x) => sprouts(x.matter) && x.count > 1).sort((a, b) => +edible(b.matter) - +edible(a.matter))[0]?.matter;
    if (bare && seed && store.take([seed])) bare.crop = { matter: seed, since: now, water: s.well ? [now] : [] };
    if (!s.well) return;
    for (const p of s.plots) if (p.crop && !damp(p.crop, now) && growth(p.crop, now) < 1) p.crop = { ...p.crop, water: [...p.crop.water, now].slice(-12) };
  }

  /** Quelques pots au grenier, puis des repas cuits : la table varie, et l'on travaille mieux. */
  private fire(s: Site, store: Bag, room: boolean): void {
    const pots = store.list().reduce((n, x) => n + (x.matter.plan === 'pot' ? x.count : 0), 0);
    if (room && pots < POTS) return store.add(potOf());
    const raw = store.list().filter((x) => x.count > 2 && edible(x.matter) && !sprouts(x.matter) && cook(x.matter)).sort((a, b) => b.count - a.count)[0]?.matter, hot = raw && cook(raw);
    if (hot && store.count(hot.key) < 6 && store.take([raw])) return store.add(hot);
    if (s.bench && size(s.bench) < HEAP && s.bench.count(BASES.argile.key) < 4) s.bench.add(BASES.argile);
  }

  /** De la viande au grenier, et de temps en temps une peau sur l'établi. */
  private track(s: Site, store: Bag, room: boolean): void {
    if (!room) return;
    store.add(BASES.chair);
    if (s.bench && size(s.bench) < HEAP && s.bench.count(BASES.peau.key) < 3 && store.count(BASES.chair.key) % 3 === 0) s.bench.add(BASES.peau);
  }

  /** Des lianes et des frondes, puis de la corde. */
  private weave(bench: Bag): void {
    const parts = [BASES.liane, BASES.liane], corde = (cordItem ??= assemble(parts).item);
    if (bench.count(BASES.liane.key) > 4 && bench.count(corde.key) < 3 && bench.take(parts)) return bench.add(corde);
    if (size(bench) < HEAP) bench.add(bench.count(BASES.liane.key) <= bench.count(BASES.fougere.key) + 2 ? BASES.liane : BASES.fougere);
  }

  /** Une maison monte : réunir de quoi, façonner la pièce, la poser. Vrai si le tour y est passé. */
  private house(s: Site, bench: Bag): boolean {
    const next = s.yard?.(this.want(s) === 'toit');
    if (!next) return false;
    const item = pieceOf(next), raw = RAW[next];
    // De quoi faire sous la main : façonnée et posée du même élan. Sinon, elle attend sur l'établi.
    const ready = bench.count(item.key) > 0;
    if (bench.take(ready ? [item] : raw)) {
      const laid = s.lay!(item);
      if (!laid) bench.add(item);
      return laid || !ready;
    }
    let arms = LOAD;
    for (const m of new Set(raw)) for (let n = raw.filter((x) => x === m).length - bench.count(m.key); n > 0 && arms > 0; n--, arms--) bench.add(m);
    return true;
  }

  /** Réunir de quoi bâtir, en faire des claies, et fermer les murs qui bâillent. */
  private carve(s: Site, bench: Bag): void {
    // Une lame émoussée laissée sur l'établi passe avant le reste : une passe par tour de travail.
    const blade = bench.list().find((x) => wearOf(x.matter).dull)?.matter;
    if (blade) return void bench.swap(blade, honed(blade, true));
    const panel = bench.list().find((x) => x.matter.plan === 'claie')?.matter;
    if (panel && s.mend(panel)) return void bench.take([panel]);
    if (this.house(s, bench)) return;
    const parts = [BASES.bois, BASES.bois, BASES.liane];
    const spare = bench.count(BASES.bois.key) > 3 && bench.count(BASES.liane.key) > 1;
    if (spare && !panel && bench.take(parts)) return bench.add(assemble(parts).item);
    if (size(bench) < HEAP) bench.add([BASES.bois, BASES.liane, BASES.bois, BASES.pierre][this.turn++ % 4]);
  }

  /** Ce que montrent ses mains quand on le salue. */
  mime(who: Guest | KinId, s: Site, days = this.seen): Mime {
    const he = isShe(who) ? 'Elle' : 'Il', want = this.want(s);
    if (this.hungry || (s.store && food(s.store) < this.people)) return { sign: 'mange', where: 'grenier', text: `${he} porte ses doigts à sa bouche, puis montre le grenier. Il sonne creux.` };
    if (who === 'passeur' && !s.jetty) return { sign: 'non', where: 'mer', text: 'Il secoue la tête, puis montre l’eau. Il a les pieds mouillés : le ponton lui manque.' };
    if (who === 'semeuse' && !s.plots.length) return { sign: 'petrit', text: 'Elle pétrit le vide : il n’y a plus de terre ouverte.' };
    if (who === 'semeuse' && !s.well) return { sign: 'creuse', where: 'terre', text: 'Elle creuse du geste un trou très profond, puis montre la terre claire, trop sèche.' };
    if (who === 'charpentier' && !s.bench) return { sign: 'frappe', text: 'Il cogne du poing dans sa paume, comme sur du bois : il cherche son établi.' };
    if (who === 'potiere' && !s.kiln) return { sign: 'souffle', text: 'Elle souffle sur des braises absentes, et ouvre ses mains pleines d’argile sèche. Il n’y a plus de four.' };
    if (who === 'pisteur' && !s.smoke) return { sign: 'non', text: 'Il secoue la tête, la main levée vers le ciel vide. Rien ne fume, rien ne se gardera.' };
    if (who === 'tisseuse' && !s.pen) return { sign: 'noue', text: 'Elle file du vide entre deux doigts, puis dessine un cercle au sol. L’enclos lui manque.' };
    if (this.bundle) return { sign: 'demande', text: `${he} montre les fagots noués, puis toi, puis le village tout autour : où ?` };
    if (this.yard?.down) return { sign: 'noue', text: `${he} défait un nœud invisible, et rattrape avec soin ce qui tombe.` };
    if (this.yard) {
      const [need] = missing(this.seed, this.yard);
      return need ? { sign: SHOW[need[0]] ?? 'demande', where: 'chantier', text: `${he} ${HOLDS[need[0]] ?? 'ouvre ses mains vides'}, puis montre le chantier.` } : { sign: 'dresse', where: 'chantier', text: `${he} crache dans ses mains et te tend un bout de corde. Tout est là : il n’y a plus qu’à hisser.` };
    }
    if (this.vogue && this.vogue.era >= 2 && proud(this.seed, this.vogue, who, days)) return { sign: 'grand', calm: true, text: boast(this.vogue.era, isShe(who)) };
    const yard = who === 'charpentier' && s.bench ? s.yard?.(want === 'toit') : null;
    if (yard) return { sign: PIECE[yard], text: YARD[yard] };
    const have = comforts(s, days), lack = COMFORTS.find((c) => !have.includes(c));
    if (this.folk.length >= HAMLET && who !== 'charpentier' && have.length < COSY && lack) return { sign: LACK[lack], text: `${he} ${LACKS[lack]}.` };
    if (want === 'toit') return { sign: 'toit', text: `${he} joint les mains en pointe au-dessus de sa tête, puis te regarde : il faudrait une place de plus.` };
    if (isKin(who)) return { sign: 'coeur', calm: true, text: `${he} ${CRAFT[this.face(who).trades[1]]}. Cela, on le lui a appris ailleurs.` };
    return { sign: CONTENT[who], calm: true, text: { passeur: 'Il montre le large, écarte les mains, un peu trop : le poisson était grand comme ça.', semeuse: 'Elle ouvre la main. Trois graines, et de la terre sous les ongles.', charpentier: 'Il passe le pouce sur une planche, et te la fait toucher. Elle est lisse.', potiere: 'Elle fait sonner un pot de l’ongle, l’oreille contre la panse. Il chante juste.', pisteur: 'Il pose deux doigts dans une trace, puis les tend vers les collines. Ils étaient quatre, ce matin.', tisseuse: 'Elle te passe un brin autour du poignet, le noue, et tire. Il tient.' }[who] };
  }
}

/** Comme on les nomme, dans le journal. */
const TITLED: Record<Guest, string> = { passeur: 'le passeur', semeuse: 'la semeuse', charpentier: 'le charpentier', potiere: 'la potière', pisteur: 'le pisteur', tisseuse: 'la tisseuse' };
/** Jours entre deux proches qui arrivent, places que donne la halle, part mangée quand un moulin tourne, repos entre deux grands ouvrages. */
const FAMILY = 0.9, HALL = 4, MILL = 0.75, REST = 1.2;
/** Un tour de travail d'un proche. */
const ROUND = 4;
/** Ce qu'il manque au chantier, dit par les mains. */
const HOLDS: Partial<Record<Role, string>> = {
  manche: 'écarte les bras, très loin l’un de l’autre : il faut du long, et du raide', lien: 'enroule du vide autour de son poignet, et serre',
  nappe: 'étend devant soi une grande chose souple, et la lisse', dur: 'cogne ses deux poings, lourdement', terre: 'pétrit l’air et s’essuie les paumes',
  poix: 'frotte ses doigts, qui ne veulent plus se décoller',
};
/** Ce que gagne l'ouvrage quand il ne manque rien. */
const EASE = 0.6;
/** Ce que la semeuse porte à l'auge en une fois. */
const ARMFUL = 4;
/** Jours de travail pour une chose faite. */
const LONG: Record<Guest, number> = { passeur: 0.5, semeuse: 0.25, charpentier: 0.375, potiere: 0.5, pisteur: 0.4, tisseuse: 0.4 };
/** Pots gardés au grenier, et ce que le charpentier rapporte en une fois pour un chantier. */
const POTS = 3, LOAD = 4;
let potItem: Matter | null = null, cordItem: Matter | null = null;
const potOf = (): Matter => (potItem ??= bake(assemble([BASES.argile, BASES.argile]).item)!);

/** De quoi faire chaque pièce, compté en matières brutes. */
const { bois, liane, fougere, argile, pierre, resine } = BASES;
const RAW: Record<Piece, Matter[]> = { ossature: [bois, bois, bois, bois, liane, liane, liane], toit: [fougere, bois, liane], mur: [bois, bois, liane], litiere: [fougere, fougere], porte: [bois, bois, liane, fougere, bois, liane], torchis: [bois, bois, liane, argile, fougere], epais: [fougere, fougere, bois], etanche: [resine, resine], pierre: [pierre, pierre, argile], couleurs: [fougere, liane, bois] };
const pieces: Partial<Record<Piece, Matter>> = {};
export function pieceOf(p: Piece): Matter {
  const made = pieces[p];
  if (made) return made;
  const panel = assemble(RAW.mur).item;
  if (p === 'couleurs') return (pieces[p] = fougere);
  const mud = assemble([argile, fougere]).item, roof = assemble(RAW.toit).item, thick = assemble([roof, fougere]).item;
  const parts: Partial<Record<Piece, Matter[]>> = { ossature: [panel, panel, liane], porte: [panel, fougere, bois, liane], torchis: [panel, mud], epais: [roof, fougere], etanche: [thick, resine], pierre: [pierre, pierre, mud] };
  return (pieces[p] = p === 'mur' ? panel : assemble(parts[p] ?? RAW[p]).item);
}
/** Le chantier, dit par les mains du charpentier. */
const YARD: Record<Piece, string> = {
  ossature: 'Il arpente le sol, quatre pas sur quatre, et montre l’établi : il lui faut du bois et de quoi lier.',
  toit: 'Il montre la carcasse, puis la pluie qui n’est pas encore tombée. Le toit vient ensuite.',
  mur: 'Il pose sa paume là où il y aura un mur, et sent le vent passer entre ses doigts.',
  litiere: 'Il joint les mains sous sa joue. Il ne manque plus que de quoi s’allonger.',
  porte: 'Il ouvre et referme une main devant son visage, comme un battant. Il lui faut une nappe et du bois.',
  torchis: 'Il montre le jour entre les claies, puis lisse l’air du plat de la main : de la terre, et cela ne passera plus.',
  epais: 'Il montre un toit, pose une main sur l’autre, puis encore une : il le veut plus épais.',
  etanche: 'Il frotte ses doigts, qui collent, et montre le faîte : plus une goutte ne passera.',
  pierre: 'Il cogne un mur du poing, secoue la tête, puis cogne une pierre : oui. Celle-là restera.',
  couleurs: 'Il tend une bande de fibres teintes devant un pignon, recule, penche la tête, et la remet droite.',
};

/** Ce qui se range au grenier : ce qui se mange, et ce qui se sème. */
export const stores = (m: Matter): boolean => edible(m) || sprouts(m) || m.plan === 'pot';

/** Un village relu d'une sauvegarde, ou undefined s'il est illisible. */
export function readVillage(v: unknown): Village | undefined {
  const o = v as Partial<Village> | undefined, ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!o || !Array.isArray(o.folk) || !ok(o.seen)) return undefined;
  const folk = o.folk.filter((f, i, all) => GUESTS.includes(f?.who) && ok(f.since) && all.findIndex((g) => g?.who === f.who) === i).map(({ who, since }) => ({ who, since }));
  const kin = (Array.isArray(o.kin) ? o.kin : []).filter((k, i, all) => typeof k?.id === 'string' && /^proche-[1-9]\d{0,5}-\w+$/.test(k.id) && isGuest(rootOf(k.id)) && ok(k.since) && all.findIndex((g) => g?.id === k.id) === i).map(({ id, since }) => ({ id, since }));
  const works = readWorks(o.works), yard = readYard(o.yard), vogue = readVogue(o.vogue), b = o.bundle, bundle = ok(b?.n) && Number.isInteger(b.n) && ok(b.since) && !works.some((w) => w.n === b.n) ? { n: b.n, since: b.since } : null, trip = readTrip(o.trip), ties = readTies(o.ties);
  const done = [...GUESTS.map((g): [Guest | KinId, number] => [g, 1]), ...kin.map((k): [Guest | KinId, number] => [k.id, ROUND])].flatMap(([k, top]) => (ok(o.done?.[k]) ? [[k, Math.min(top, o.done![k]!)]] : []));
  return { folk, ...(kin.length && { kin }), ...(vogue && { vogue }), ...(works.length && { works }), ...(yard && !works.some((w) => w.n === yard.n) && { yard }), ...(bundle && { bundle }), ...(ok(o.laid) && o.laid && { laid: Math.floor(o.laid) }), ...(ties && { ties }), ...(ok(o.aided) && { aided: Math.floor(o.aided) }), ...(trip && { trip }), ...(ok(o.rest) && o.rest && { rest: o.rest }), seen: o.seen, done: Object.fromEntries(done), owed: ok(o.owed) ? Math.min(3, o.owed) : 0, turn: ok(o.turn) ? Math.floor(o.turn) : 0 };
}
