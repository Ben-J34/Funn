import { assemble, usesOf } from '../craft/assemble';
import type { Bag } from '../craft/bag';
import { BASES, type Matter } from '../craft/matter';
import { feed, given, hungry, take, tempts, type Herd } from './herd';
import { growth, damp, reap, sprouts, type Crop } from './garden';
import type { Sign } from './meeting';
import { edible } from './voyage';
import { stall } from './barter';
import { eventAt } from './events';
import { offshore, settleVisit, told, visitOf } from './ties';
import { honed, wearOf } from '../craft/wear';

/**
 * Ton village : qui vient, à quelles conditions, et ce que chacun y fait. Sans Three.js.
 * Le grenier en est le cœur. Personne n'obéit ni ne sert : on vient parce qu'il y a un toit, à manger et de quoi s'occuper.
 * Tout se rattrape d'après `days` : loin de l'île, le village ralentit, mais rien ne se perd.
 */
export type Guest = 'passeur' | 'semeuse' | 'charpentier';
export const GUESTS: Guest[] = ['passeur', 'semeuse', 'charpentier'];
export const isGuest = (who: string): who is Guest => (GUESTS as string[]).includes(who);

/** Distance au grenier au-delà de laquelle un ouvrage n'est plus du village. */
export const REACH = 45;
/** Vivres qu'il faut voir au grenier pour oser s'installer, par personne. */
export const WELCOME = 4;
/** Ce que tiennent le grenier et l'établi avant qu'on cesse d'y ajouter. */
const FULL = 30, HEAP = 24;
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
  /** Ferme un côté ouvert d'une cabane ; faux s'il n'y en a pas. */
  mend: (panel: Matter) => boolean;
}

export interface Settled { who: Guest; since: number }
export interface Village { folk: Settled[]; /** Jour jusqu'où le travail est compté. */ seen: number; /** Travail commencé, par métier, et repas dus. */ done: Partial<Record<Guest, number>>; owed: number; turn: number }

/** Ce qui fait venir chacun, et comment il le montre quand cela manque. */
const CALLS: Record<Guest, (s: Site) => boolean> = {
  passeur: (s) => s.friend && s.jetty,
  semeuse: (s) => s.friend && s.plots.length > 0,
  charpentier: (s) => !!s.bench,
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
  lampe: 'marche à tâtons, les yeux fermés, et rit en se cognant dans la nuit',
  champ: 'suit du doigt une ligne qui descend, longue, jusqu’à la terre des semis',
  betes: 'imite un bêlement, puis un battement d’ailes, et dessine un cercle au sol',
};

export type Want = 'grenier' | 'vivres' | 'toit' | 'metier';

export class Hamlet {
  readonly folk: Settled[];
  private seen: number;
  private readonly done: Partial<Record<Guest, number>>;
  private owed: number;
  private turn: number;
  /** Le grenier est vide : on ralentit, on ne part pas. */
  hungry = false;
  /** Graine et époque de la partie : elles disent ce que les pirogues apportent. */
  seed = 0;
  era = 0;
  /** Ce qui se passe entre les gens, et que le journal retient. */
  onTale: (days: number, what: string) => void = () => {};

  constructor(v: Village | undefined, days: number) {
    this.folk = v?.folk.map((f) => ({ ...f })) ?? [];
    this.seen = Math.min(v?.seen ?? days, days);
    this.done = { ...v?.done };
    this.owed = v?.owed ?? 0;
    this.turn = v?.turn ?? 0;
  }

  toJSON(): Village {
    const short = (n: number) => +n.toFixed(4);
    return { folk: this.folk, seen: short(this.seen), done: Object.fromEntries(Object.entries(this.done).map(([k, n]) => [k, short(n)])), owed: short(this.owed), turn: this.turn };
  }

  /** Jours écoulés depuis le dernier compte. */
  late(days: number): number {
    return days - this.seen;
  }

  has(who: Guest): boolean {
    return this.folk.some((f) => f.who === who);
  }

  /** Ce qui retient encore le prochain, ou null si rien ne manque. */
  want(s: Site): Want | null {
    if (this.folk.length === GUESTS.length) return null;
    if (!s.store) return 'grenier';
    if (s.beds < this.folk.length + 2) return 'toit';
    if (food(s.store) < WELCOME * (this.folk.length + 1)) return 'vivres';
    return GUESTS.some((g) => !this.has(g) && CALLS[g](s)) ? null : 'metier';
  }

  /** Celui qui viendrait maintenant. */
  caller(s: Site, days: number): Guest | null {
    if (this.want(s) || this.folk.some((f) => days - f.since < PAUSE)) return null;
    return GUESTS.find((g) => !this.has(g) && CALLS[g](s)) ?? null;
  }

  settle(who: Guest, days: number): void {
    if (!this.has(who)) this.folk.push({ who, since: days });
  }

  /** Rattrape le travail jusqu'à `days`. `here` : tu es sur l'île ; sinon tout va trois fois moins vite. */
  advance(s: Site, days: number, here: boolean): void {
    if (days < this.seen) this.seen = days;
    while (this.seen + STEP <= days) {
      this.seen += STEP;
      if (!this.folk.length || !s.store) continue;
      this.step(s, this.seen, here ? 1 : 1 / 3);
      this.mingle(s, this.seen);
    }
  }

  /** Les autres : une visite qui s'achève, une pirogue qui repart. Chacune ne compte qu'une fois. */
  private mingle(s: Site, now: number): void {
    const ends = (t: number) => t <= now && t > now - STEP, store = s.store!, people = this.folk.length;
    const v = s.friend ? visitOf(Math.floor(now - STEP / 2), this.folk) : null;
    if (v && ends(v.until)) this.onTale(v.until, told(settleVisit(v, store, s.bench, people)));
    const h = this.has('passeur') ? eventAt('natte', now - STEP) : null;
    if (!h || !ends(h.to)) return;
    const deal = offshore(stall(h, this.seed, this.era), store, s.bench, people);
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
    this.owed += this.folk.length * STEP * pace;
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
    for (const { who } of this.folk) {
      const n = (this.done[who] ?? 0) + STEP * pace * (this.hungry ? 0.4 : 1 + (EASE * good) / COMFORTS.length);
      this.done[who] = n % LONG[who];
      if (n >= LONG[who]) this.labour(who, s, now);
    }
  }

  private labour(who: Guest, s: Site, now: number): void {
    const store = s.store!, room = size(store) < FULL;
    if (who === 'passeur' && s.jetty && room) store.add(BASES.poisson);
    if (who === 'semeuse' && !this.herd(s, store, room, now)) this.tend(s, store, room, now);
    if (who === 'charpentier' && s.bench) this.carve(s, s.bench);
  }

  /** Garnir une auge qui baisse, tant qu'il reste de quoi manger, et rapporter les œufs. */
  private herd(s: Site, store: Bag, room: boolean, now: number): boolean {
    for (const h of s.herds ?? []) {
      const low = h.fed - now < 0.5 && food(store) > this.folk.length, hay = low ? store.list().filter((x) => tempts(x.matter) && x.count > 1).sort((a, b) => b.count - a.count)[0]?.matter : null;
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

  /** Réunir de quoi bâtir, en faire des claies, et fermer les murs qui bâillent. */
  private carve(s: Site, bench: Bag): void {
    // Une lame émoussée laissée sur l'établi passe avant le reste : une passe par tour de travail.
    const blade = bench.list().find((x) => wearOf(x.matter).dull)?.matter;
    if (blade) return void bench.swap(blade, honed(blade, true));
    const panel = bench.list().find((x) => x.matter.plan === 'claie')?.matter;
    if (panel && s.mend(panel)) return void bench.take([panel]);
    const parts = [BASES.bois, BASES.bois, BASES.liane];
    const spare = bench.count(BASES.bois.key) > 3 && bench.count(BASES.liane.key) > 1;
    if (spare && !panel && bench.take(parts)) return bench.add(assemble(parts).item);
    if (size(bench) < HEAP) bench.add([BASES.bois, BASES.liane, BASES.bois, BASES.pierre][this.turn++ % 4]);
  }

  /** Ce que montrent ses mains quand on le salue. */
  mime(who: Guest, s: Site, days = this.seen): { sign: Sign; text: string } {
    const he = who === 'semeuse' ? 'Elle' : 'Il', want = this.want(s);
    if (this.hungry || (s.store && food(s.store) < this.folk.length)) return { sign: 'mange', text: `${he} porte ses doigts à sa bouche, puis montre le grenier. Il sonne creux.` };
    if (who === 'passeur' && !s.jetty) return { sign: 'non', text: 'Il montre l’eau, puis ses pieds mouillés. Le ponton lui manque.' };
    if (who === 'semeuse' && !s.plots.length) return { sign: 'petrit', text: 'Elle pétrit le vide : il n’y a plus de terre ouverte.' };
    if (who === 'semeuse' && !s.well) return { sign: 'souffle', text: 'Elle montre la terre claire, puis un trou qu’elle creuse du geste, très profond.' };
    if (who === 'charpentier' && !s.bench) return { sign: 'tranche', text: 'Il frappe le vide du tranchant de la main : il cherche son établi.' };
    if (want === 'toit') return { sign: 'dresse', text: `${he} dresse un poteau invisible, joint les mains en pointe, et compte sur ses doigts : une place de plus.` };
    const have = comforts(s, days), lack = COMFORTS.find((c) => !have.includes(c));
    if (this.folk.length === GUESTS.length && have.length < COSY && lack) return { sign: 'non', text: `${he} ${LACKS[lack]}.` };
    return { sign: 'coeur', text: { passeur: 'Il montre le large, écarte les mains, un peu trop : le poisson était grand comme ça.', semeuse: 'Elle ouvre la main. Trois graines, et de la terre sous les ongles.', charpentier: 'Il passe le pouce sur une planche, et te la fait toucher. Elle est lisse.' }[who] };
  }
}

/** Jours de travail pour une chose faite. */
/** Ce que gagne l'ouvrage quand il ne manque rien. */
const EASE = 0.6;
/** Ce que la semeuse porte à l'auge en une fois. */
const ARMFUL = 4;
const LONG: Record<Guest, number> = { passeur: 0.5, semeuse: 0.25, charpentier: 0.375 };

/** Ce qui se range au grenier : ce qui se mange, et ce qui se sème. */
export const stores = (m: Matter): boolean => edible(m) || sprouts(m) || m.plan === 'pot';

/** Un village relu d'une sauvegarde, ou undefined s'il est illisible. */
export function readVillage(v: unknown): Village | undefined {
  const o = v as Partial<Village> | undefined, ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!o || !Array.isArray(o.folk) || !ok(o.seen)) return undefined;
  const folk = o.folk.filter((f, i, all) => GUESTS.includes(f?.who) && ok(f.since) && all.findIndex((g) => g?.who === f.who) === i).map(({ who, since }) => ({ who, since }));
  return { folk, seen: o.seen, done: Object.fromEntries(GUESTS.flatMap((g) => (ok(o.done?.[g]) ? [[g, Math.min(1, o.done![g]!)]] : []))), owed: ok(o.owed) ? Math.min(3, o.owed) : 0, turn: ok(o.turn) ? Math.floor(o.turn) : 0 };
}
