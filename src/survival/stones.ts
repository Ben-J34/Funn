import { rng } from '../core/noise';
import { assemble } from '../craft/assemble';
import { isVariety, variety } from '../craft/breed';
import { BASES, PROPERTIES, type BaseId, type Matter, type Properties, type Property } from '../craft/matter';

/**
 * Le cercle de pierres. À chaque âge, trois pierres appellent : une qualité, jamais une matière.
 * Chaque offrande change l'île pour de bon, dans le sens de ce qu'on a donné ; puis d'autres pierres appellent.
 * Il n'y a pas de dernier âge. Sans Three.js.
 */
/** Neuf pierres ; celle-ci est couchée, et se tait. */
export const STONES = 9, FALLEN = 3;
/** Pierres éveillées par âge. */
export const CALLS = 3;
/** Jours avant qu'un appel sans réponse ne change, et silence entre deux âges. */
const PATIENCE = 2, REST = 0.5;

/** Ce que l'on trouve sur la grande île : tout appel se répond avec cela. */
const FOUND: BaseId[] = ['pierre', 'bois', 'liane', 'algue', 'silex', 'fougere', 'argile', 'baies', 'chair', 'peau', 'os', 'poisson', 'bambou', 'sel', 'nacre', 'obsidienne', 'igname', 'minerai', 'cuivre'];
const MEAN = Object.fromEntries(PROPERTIES.map((k) => [k, FOUND.reduce((s, id) => s + BASES[id].props[k], 0) / FOUND.length])) as Properties;

export interface Want { prop: Property; value: number }
export interface Call { stone: number; wants: Want[] }
export type Gifts = Record<Property, number>;
export interface Waking { age: number; /** Appels déjà comblés, dans l'âge en cours. */ lit: number[]; /** Jour où l'âge a commencé, ou commencera. */ since: number; gifts: Gifts; /** Variétés déjà recueillies, par leur clé. */ seen: string[] }

/** Ce qui ressort le plus d'une matière : ce qu'elle a de plus que les autres. */
export const salient = (p: Properties): Property => PROPERTIES.reduce((a, b) => (p[b] - MEAN[b] > p[a] - MEAN[a] ? b : a));

/** Effet des dons reçus, de 0 à 1 : chacun compte, de moins en moins. */
export const boon = (n: number): number => n / (n + 2);
/** Ce qu'il reste d'un don à l'âge suivant : l'île penche vers ce qu'on lui donne maintenant, et ne se fige jamais. */
const FADE = 0.8;

/** Écart admis : large au début, plus exigeant d'âge en âge. */
export const leeway = (age: number): number => Math.max(0.11, 0.2 - 0.015 * age);

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)];

/** Les trois appels d'un âge. Chacun naît d'un vrai mélange : il a donc toujours au moins une réponse. */
export function callsOf(age: number, shift = 0): Call[] {
  const seat = rng(7001 + age * 131), stones = Array.from({ length: STONES }, (_, i) => i).filter((i) => i !== FALLEN).map((i) => [seat(), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const calls: Call[] = [], leads = new Set<Property>();
  const rand = rng(9101 + age * 977 + shift * 7919), pieces = age === 0 ? 1 : age < 4 ? 2 : 3;
  for (let tries = 0; calls.length < CALLS; tries++) {
    const parts = Array.from({ length: pieces }, () => BASES[pick(FOUND, rand())]), props = pieces === 1 ? parts[0].props : assemble(parts).item.props, lead = salient(props);
    // Trois appels différents, et qui disent chacun quelque chose de net.
    if (tries < 200 && (leads.has(lead) || props[lead] < 0.4)) continue;
    leads.add(lead);
    const rest = PROPERTIES.filter((k) => k !== lead).sort((a, b) => Math.abs(props[b] - MEAN[b]) - Math.abs(props[a] - MEAN[a])).slice(0, age < 6 ? 1 : 2);
    calls.push({ stone: stones[calls.length], wants: [lead, ...rest].map((prop) => ({ prop, value: props[prop] })) });
  }
  return calls;
}

const WORDS: Record<Property, [low: string, mid: string, high: string]> = {
  durete: ['de très tendre', 'd’à demi dur', 'de très dur'],
  inflammabilite: ['que le feu ignore', 'qui brûle un peu', 'qui s’enflamme vite'],
  souplesse: ['de raide', 'd’un peu souple', 'de très souple'],
  vivant: ['sans vie', 'où reste un peu de vie', 'de bien vivant'],
  instabilite: ['de calme', 'qui frémit un peu', 'qui ne tient pas en place'],
};
const NAMES: Record<Property, [more: string, less: string]> = {
  durete: ['ce n’est pas assez dur', 'c’est trop dur'], inflammabilite: ['cela ne brûle pas assez', 'cela brûle trop bien'], souplesse: ['ce n’est pas assez souple', 'c’est trop souple'], vivant: ['ce n’est pas assez vivant', 'c’est trop vivant'], instabilite: ['c’est trop calme', 'c’est trop instable'],
};
const level = (v: number) => (v < 0.25 ? 0 : v < 0.6 ? 1 : 2);

/** Ce que l'on sent, la paume sur la pierre. */
export function murmur(c: Call): string {
  const said = c.wants.map(({ prop, value }) => WORDS[prop][level(value)]).sort((a, b) => +b.startsWith('d') - +a.startsWith('d'));
  return `quelque chose ${said.length > 1 ? `${said.slice(0, -1).join(', ')} et ${said.at(-1)}` : said[0]}`;
}

/** À quel point une matière répond à un appel : `accord` de 0 à 1, et ce qui cloche. */
export function hear(m: Matter, c: Call, age: number): { accord: number; wrong: string[] } {
  const tol = leeway(age) + 1e-6, off = c.wants.map((w) => ({ ...w, d: m.props[w.prop] - w.value }));
  const far = Math.max(...off.map(({ d }) => Math.max(0, Math.abs(d) - tol)));
  return { accord: Math.max(0, 1 - far / 0.6), wrong: off.filter(({ d }) => Math.abs(d) > tol).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).map(({ prop, d }) => NAMES[prop][d < 0 ? 0 : 1]) };
}

export interface Answer { gift: Property; /** Premier don de ce genre depuis longtemps. */ first: boolean; /** L'âge s'achève. */ closes: boolean }

export class Circle {
  private readonly w: Waking;

  constructor(w: Waking | undefined, days: number) {
    this.w = w ? { ...w, lit: [...w.lit], gifts: { ...w.gifts }, seen: [...w.seen] } : { age: 0, lit: [], since: days, gifts: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 }, seen: [] };
  }

  get age(): number {
    return this.w.age;
  }
  get gifts(): Readonly<Gifts> {
    return this.w.gifts;
  }
  toJSON(): Waking {
    return this.w;
  }

  /** Une variété passe entre les mains du joueur ; vrai si elle est nouvelle. */
  note(m: Matter): boolean {
    if (!isVariety(m) || this.w.seen.includes(m.key)) return false;
    this.w.seen.push(m.key);
    return true;
  }

  /** Entre deux âges, le cercle se tait. */
  rests(days: number): boolean {
    return days < this.w.since;
  }

  /** Les appels du moment ; `lit` : déjà comblé. */
  calls(days: number): (Call & { lit: boolean })[] {
    if (this.rests(days)) return [];
    return callsOf(this.w.age, Math.floor((days - this.w.since) / PATIENCE)).map((c, i) => ({ ...c, lit: this.w.lit.includes(i) }));
  }

  /** Offre `m` à une pierre. Null si elle n'en veut pas : on le garde. */
  offer(m: Matter, stone: number, days: number): Answer | null {
    const { w } = this, i = this.calls(days).findIndex((c) => c.stone === stone && !c.lit);
    if (i < 0 || hear(m, this.calls(days)[i], w.age).wrong.length) return null;
    const gift = salient(m.props), first = w.gifts[gift] < 0.5;
    w.gifts[gift]++;
    w.lit.push(i);
    const closes = w.lit.length >= CALLS;
    if (closes) Object.assign(w, { age: w.age + 1, lit: [], since: days + REST, gifts: Object.fromEntries(PROPERTIES.map((k) => [k, +(w.gifts[k] * FADE).toFixed(3)])) });
    return { gift, first, closes };
  }

  /** Force d'un don sur l'île, de 0 à 1. */
  force(k: Property): number {
    return boon(this.w.gifts[k]);
  }

  /** Vers quoi l'île penche, ou null si rien ne l'emporte. */
  get leaning(): Property | null {
    const [a, b] = [...PROPERTIES].sort((x, y) => this.w.gifts[y] - this.w.gifts[x]);
    return this.w.gifts[a] > this.w.gifts[b] ? a : null;
  }

  /** Ce que l'île fait naître d'elle-même : la même matière, un peu autre à chaque âge. */
  strain(m: Matter): Matter {
    const { age } = this.w;
    if (!age) return m;
    // Chaque matière dérive à sa façon. Une pierre ne prend pas vie, et ce qui ne brûle pas ne s'enflamme pas.
    const rand = rng([...m.key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5501 + age * 37)), room = (k: Property) => (k === 'vivant' || k === 'inflammabilite' ? Math.min(1, m.props[k] * 4) : 1);
    return variety(m, Object.fromEntries(PROPERTIES.map((k) => [k, m.props[k] + ((rand() - 0.5) * 0.36 + 0.12 * this.force(k)) * room(k) * (k === 'instabilite' ? 0.6 : 1)])) as Properties);
  }
}

const RANKS = ['Premier', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième', 'Septième', 'Huitième', 'Neuvième', 'Dixième'];
export const LEANS: Record<Property, string> = { durete: 'la pierre', inflammabilite: 'le feu', souplesse: 'l’eau', vivant: 'le vivant', instabilite: 'le ciel' };

/** Une ligne pour le carnet : où en est l'île. */
export function chronicle(c: Circle, days: number): string {
  const n = c.toJSON().seen.length, seen = n ? ` ${n > 1 ? `${n} variétés recueillies` : 'Une variété recueillie'}.` : '';
  const rank = `${RANKS[c.age] ?? `${c.age + 1}e`} âge.`, lean = c.leaning ? ` L’île penche vers ${LEANS[c.leaning]}.` : '';
  if (c.rests(days)) return `${rank}${lean} Le cercle se tait, le temps de reprendre souffle.${seen}`;
  const left = c.calls(days).filter((x) => !x.lit).length;
  return `${rank}${lean} ${left === 1 ? 'Une pierre appelle' : `${['', '', 'Deux', 'Trois'][left]} pierres appellent`} encore.${seen}`;
}

/** Un éveil relu d'une sauvegarde, ou undefined s'il est illisible. */
export function readWaking(o: unknown): Waking | undefined {
  const w = o as Partial<Waking> | undefined, whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e5;
  if (!w || !whole(w.age) || !Number.isFinite(w.since)) return undefined;
  const lit = Array.isArray(w.lit) ? [...new Set(w.lit.filter((i) => whole(i) && i < CALLS))] : [];
  return { age: w.age, since: w.since!, lit: lit.length < CALLS ? lit : [], gifts: Object.fromEntries(PROPERTIES.map((k) => [k, typeof w.gifts?.[k] === 'number' && w.gifts[k] >= 0 && w.gifts[k] < 1e3 ? w.gifts[k] : 0])) as Gifts, seen: Array.isArray(w.seen) ? w.seen.filter((k) => typeof k === 'string').slice(-2000) : [] };
}
