import type { Stack } from '../craft/bag';
import type { Matter } from '../craft/matter';
import type { DiscoveryId } from '../craft/plans';
import { readChart, type Charted } from './atlas';
import { DAWN } from './climate';
import { isKnack, type Knack } from './eras';
import { isPlace, type FarId } from './isles';
import { readHerd, type Herd } from './herd';
import { readLodes, type Lode } from './lodes';
import { readToll, type Toll } from './wild';
import { FOLK, type Bond } from './meeting';
import { readWaking, type Waking } from './stones';
import { readVillage, type Village } from './village';
import { readVogue } from './customs';

/**
 * La partie sauvegardée. Ce que porte le naufragé le suit partout ; ce qu'il a bâti ou posé reste sur son île.
 * Fonctions pures : ni Three.js ni page web, sauf la lecture et l'écriture du stockage, tout en bas.
 */
export type Place = 'epave' | 'grande' | FarId;

export interface Ground {
  /** On y a déjà posé le pied : ce que d'autres y avaient laissé est en place, et compte parmi les ouvrages. */
  met?: true;
  /** Le jour où l'on y a posé le pied : d'autres peuvent être venus depuis. */
  since?: number;
  /** Combien de fois on a donné à ses gens ce qui leur manquait. */
  help?: number;
  /** Ouvrages, tels que `Camp` les rend. */
  camp: { x: number; z: number }[];
  /** Objets laissés au sol. */
  left: [Matter, number, number, number?][];
  /** Où l'on se réveille, et où l'on se tenait. */
  wake?: [number, number];
  at?: [number, number];
  /** Ce que les événements en cours ont déjà donné. */
  found?: string[];
  /** Où l'on en est avec ceux qui vivent là. */
  folk?: Bond;
  /** Ceux qui se sont installés chez toi, et leur travail en cours. */
  village?: Village;
  /** Où en est le cercle de pierres, et ce que l'île a reçu. */
  waking?: Waking;
  /** Filons ouverts, et ce qu'on en a tiré. */
  lodes?: (Lode | null)[];
  /** Bêtes sorties de leur enclos, qui te suivent ou t'attendent. */
  drove?: { x: number; z: number; herd: Herd };
  /** Ce que la chasse a pris aux bêtes d'ici. */
  wild?: Toll;
  /** La carte dressée en marchant. */
  chart?: Charted;
}

export interface Save {
  isle: Place;
  /** Vient d'accoster : d'où. Effacé dès qu'on a touché terre. */
  from?: Place;
  warmth: number;
  food: number;
  /** Ce qui reste avant la soif ; absent des parties d'avant. */
  water?: number;
  belt?: unknown;
  /** Secondes de lumière qui restent dans la lanterne. */
  oil?: number;
  held?: string | null;
  /** Usure en cours, par outil : part du cran déjà entamée. */
  strain?: Record<string, number>;
  days: number;
  /** Graine de la partie : filons, natte de passage et tours de main proposés en dépendent. */
  seed?: number;
  /** Tours de main appris, dans l'ordre. */
  knacks?: Knack[];
  looted: string[];
  /** Bêtes et poissons vus, pris, et les plus belles prises. */
  beasts?: unknown;
  known: DiscoveryId[];
  /** Le journal des jours passés. */
  diary?: unknown;
  /** Combien de fois on a réfléchi à chaque idée. */
  thoughts?: Record<string, number>;
  /** Le radeau suit le joueur ; sans place, il attend sur la plage d'arrivée. */
  raft: { x?: number; z?: number; /** Son cap ; absent des parties où l'on ne gardait que le lieu de mise à l'eau. */ yaw?: number; parts: Matter[] };
  lands: Partial<Record<Place, Ground>>;
}

const num = (v: unknown, low: number, high: number): v is number => typeof v === 'number' && v >= low && v <= high;
const spot = (v: unknown): [number, number] | undefined => (Array.isArray(v) && num(v[0], -1e3, 1e3) && num(v[1], -1e3, 1e3) ? [v[0], v[1]] : undefined);
const list = <T>(v: unknown, ok: (o: T) => boolean): T[] => (Array.isArray(v) ? (v as T[]).filter((o) => o && ok(o)) : []);
const isMatter = (m: Matter) => !!m?.key && !!m.props && !!m.content;

/** Confiance et comptes en cours ; ce qui est illisible repart de zéro. */
function bond(b: Partial<Bond> | undefined): { folk?: Bond } {
  if (!num(b?.trust, 0, 1)) return {};
  const row = (o: unknown, high: number) => Object.fromEntries(FOLK.flatMap((w) => {
    const v = (o as Record<string, unknown> | null)?.[w];
    return num(v, 0, high) ? [[w, v]] : [];
  }));
  const turn = row(b.turn, 1e6), vogue = readVogue(b.vogue);
  for (const w in turn) turn[w] = Math.floor(turn[w]);
  return { folk: { trust: b.trust, credit: row(b.credit, 100), turn, ...(typeof b.last === 'string' && { last: b.last }), ...(vogue && { vogue }) } };
}

function ground(g: Partial<Ground> | undefined, isle: Place, seed = 0, days = DAWN): Ground {
  const village = readVillage(g?.village), waking = readWaking(g?.waking), found = list(g?.found, (id: string) => typeof id === 'string').slice(-60), chart = readChart(g?.chart), herd = readHerd(g?.drove?.herd), wild = readToll(g?.wild);
  return {
    camp: list(g?.camp, (s) => num(s.x, -1e3, 1e3) && num(s.z, -1e3, 1e3)),
    left: list(g?.left, (o: Ground['left'][number]) => Array.isArray(o) && isMatter(o[0]) && num(o[1], -1e3, 1e3) && num(o[2], -1e3, 1e3) && (o[3] === undefined || num(o[3], -1e3, 1e3))),
    ...(g?.met && { met: true as const, since: num(g.since, 0, 1e6) ? g.since : days }), ...(num(g?.help, 1, 1e4) && { help: Math.floor(g!.help!) }), ...(spot(g?.wake) && { wake: spot(g!.wake) }), ...(spot(g?.at) && { at: spot(g!.at) }), ...bond(g?.folk), ...(village && { village }), ...(chart && { chart }), ...(wild && { wild }), ...(herd && num(g!.drove!.x, -1e3, 1e3) && num(g!.drove!.z, -1e3, 1e3) && { drove: { x: g!.drove!.x, z: g!.drove!.z, herd } }), ...(waking && { waking }), ...(Array.isArray(g?.lodes) && { lodes: readLodes(g.lodes, isle, seed) }), ...(found.length && { found }),
  };
}

/** Relit une partie, y compris d'avant la seconde île : tout était alors au premier niveau. Null si elle est illisible. */
export function parse(text: string | null): Save | null {
  try {
    const s = JSON.parse(text ?? 'null') as (Partial<Save> & Partial<Ground>) | null;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    const lands = s.lands ?? { epave: { camp: s.camp, left: s.left, wake: s.wake } as Ground }, seed = num(s.seed, 0, 2 ** 32) ? Math.floor(s.seed) : undefined;
    return {
      isle: isPlace(s.isle) ? s.isle : 'epave',
      ...(isPlace(s.from) && { from: s.from }),
      warmth: num(s.warmth, 0.001, 1) ? Math.max(0.3, s.warmth) : 0.7,
      food: num(s.food, 0, 1) ? s.food : 0.65,
      water: num(s.water, 0, 1) ? s.water : 0.8,
      belt: s.belt,
      ...(num(s.oil, 0, 1e4) && { oil: s.oil }),
      ...(typeof s.beasts === 'object' ? { beasts: s.beasts } : {}),
      held: typeof s.held === 'string' ? s.held : null,
      ...(s.strain && typeof s.strain === 'object' && { strain: Object.fromEntries(Object.entries(s.strain).filter(([, n]) => num(n, 0, 1)).slice(0, 40)) }),
      days: num(s.days, DAWN, 1e6) ? s.days : DAWN,
      ...(seed !== undefined && { seed }),
      ...(Array.isArray(s.knacks) && { knacks: s.knacks.filter(isKnack).slice(0, 400) }),
      looted: list(s.looted, (id) => typeof id === 'string'),
      known: list(s.known, (id) => typeof id === 'string'),
      ...(Array.isArray(s.diary) && { diary: s.diary }),
      ...(s.thoughts && typeof s.thoughts === 'object' && { thoughts: Object.fromEntries(Object.entries(s.thoughts).filter(([, n]) => num(n, 1, 20)).slice(0, 200)) }),
      raft: { ...(num(s.raft?.x, -1e3, 1e3) && num(s.raft?.z, -1e3, 1e3) && { x: s.raft!.x, z: s.raft!.z }), ...(num(s.raft?.yaw, -7, 7) && { yaw: s.raft!.yaw }), parts: list(s.raft?.parts, isMatter) },
      lands: Object.fromEntries(Object.entries(lands).flatMap(([id, g]) => (isPlace(id) && g ? [[id, ground(g, id, seed, num(s.days, DAWN, 1e6) ? s.days : DAWN)]] : []))),
    };
  } catch {
    return null;
  }
}

/** Jours de mer d'une île à l'autre, en radeau. */
export const PASSAGE = 3;

/** La même partie, trois jours plus tard, à l'aube, sur une autre rive. L'île quittée reste comme on l'a laissée. */
export function crossTo(s: Save, to: Place, sea = PASSAGE): Save {
  const { at: _, ...land } = ground(s.lands[to], to, s.seed);
  return {
    ...s, isle: to, from: s.isle, days: Math.floor(s.days - DAWN) + sea + DAWN,
    warmth: Math.min(s.warmth, 0.6), food: Math.max(s.food, 0.5), water: Math.max(s.water ?? 0.8, 0.5), raft: { parts: s.raft.parts }, lands: { ...s.lands, [to]: land },
  };
}

/** Copie à garder ailleurs, sac compris, et sa relecture. */
export const pack = (state: string, bag: string): string => JSON.stringify({ jeu: 'funn', state: JSON.parse(state), bag: JSON.parse(bag) });
export function unpack(text: string): { state: string; bag: string } | null {
  try {
    const c = JSON.parse(text);
    if (c?.jeu !== 'funn' || !parse(JSON.stringify(c.state)) || !Array.isArray(c.bag)) return null;
    return { state: JSON.stringify(c.state), bag: JSON.stringify(c.bag.filter((s: Stack) => s?.count > 0 && isMatter(s.matter))) };
  } catch {
    return null;
  }
}

export const SAVE_KEY = 'funn.bag';
export const STATE_KEY = 'funn.state';

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // stockage bloqué : la partie ne sera pas conservée
  }
}

/** Partie effacée ou remplacée : plus rien ne s'écrit avant le rechargement. */
let sealed = false;

/** Faux si le stockage a refusé. */
export function write(key: string, value: string): boolean {
  if (sealed) return true;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Dernière écriture avant de recharger la page. */
export function leaveWith(state: string | null, bag: string | null): void {
  sealed = false;
  for (const [key, value] of [[STATE_KEY, state], [SAVE_KEY, bag]] as const) {
    if (value !== null) write(key, value);
    else localStorage.removeItem(key);
  }
  sealed = true;
  location.reload();
}

export const load = (): Save | null => parse(read(STATE_KEY));
