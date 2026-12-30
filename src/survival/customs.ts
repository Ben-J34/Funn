import { assemble } from '../craft/assemble';
import { bake } from '../craft/kiln';
import { BASES, type Matter } from '../craft/matter';
import { draw } from './eras';
import type { Who } from './meeting';
import type { Guest } from './village';
import { isKin, rankOf, rootOf, type KinId } from './kin';
import type { Colony } from './neighbours';

/**
 * Les mœurs : ce que les gens portent, tiennent et bâtissent d'une époque à l'autre. Sans Three.js.
 * Une époque ne tombe pas sur tout le monde le même jour : elle passe de main en main, les curieux d'abord, les anciens en dernier.
 * Au-delà des époques nommées, chacune a sa teinte et son motif, tirés de la graine : cela ne finit pas.
 */
export type Soul = Who | Guest | KinId;
/** L'époque qui gagne un lieu : depuis quand, ce que l'on portait avant, et ceux que l'on a devancés d'un présent. */
export interface Vogue { era: number; from: number; since: number; keen?: Record<string, number>; /** L'époque dont le journal a parlé. */ told?: number }

/** Où en est la vague, ce jour. Au premier regard, tout le monde est déjà de son temps. */
export function tide(v: Vogue | undefined, era: number, days: number): Vogue {
  if (!v) return { era, from: era, since: 0 };
  return era > v.era ? { ...v, era, from: v.era, since: days } : v;
}

/** Jours que met chacun à prendre le pli. */
const SLOW: Record<Who | Guest, number> = { passeur: 0.2, charpentier: 0.35, tisseuse: 0.5, pisteur: 0.6, potiere: 0.9, semeuse: 1, vanniere: 1.2, pecheur: 1.4, ancienne: 2.6 };
const lag = (seed: number, who: Soul) => SLOW[rootOf(who)] + 0.7 * draw(seed, 6100, isKin(who) ? rankOf(who) : Object.keys(SLOW).indexOf(who));

/** L'époque de cette personne-ci. */
export function manners(seed: number, v: Vogue, who: Soul, days: number): number {
  return days - v.since >= lag(seed, who) || v.from >= v.era ? v.era : Math.max(v.from, Math.min(v.era, v.keen?.[who] ?? 0));
}
/** Vient-elle de changer ? Cela se montre volontiers. */
export const proud = (seed: number, v: Vogue, who: Soul, days: number): boolean => v.from < v.era && manners(seed, v, who, days) === v.era && days - v.since < lag(seed, who) + 0.6;
/** Le premier qui adopte l'époque, parmi ceux qui sont là. */
export const first = <S extends Soul>(seed: number, all: readonly S[]): S | null => all.reduce<S | null>((a, b) => (a && lag(seed, a) <= lag(seed, b) ? a : b), null);

/** Un outil de métal tendu à quelqu'un qui n'en a pas encore : il n'attend plus les autres. Rend la vague ainsi changée, ou null s'il n'y gagne rien. */
export function lend(seed: number, v: Vogue, who: Soul, m: Matter, days: number): Vogue | null {
  if (!m.forged || v.era < METAL || manners(seed, v, who, days) >= v.era) return null;
  return { ...v, keen: { ...v.keen, [who]: v.era } };
}

/** Première époque où l'on coule le métal. */
export const METAL = 3;
export type Motif = 0 | 1 | 2 | 3 | 4 | 5;
export interface Garb {
  /** Teinture, et combien elle couvre la toile brute, de 0 à 1. */
  dye: string; strength: number;
  /** Fil du motif : 0 rien, 1 rayures, 2 chevrons, 3 losanges, 4 carreaux, 5 semis de points. */
  motif: Motif; thread: string;
  /** Ce qui brille au cou et aux poignets : de la terre cuite, puis le métal du moment. */
  jewel: 'terre' | 'metal' | null;
  /** Bijoux portés : le cou, un poignet, l'autre. */
  worn: number;
  hat: boolean;
}
/** Teintures de chaque époque, au choix de chacun ; et le fil clair qui les relève. */
const DYES: Record<number, { dyes: string[]; thread: string; motif: Motif; strength: number }> = {
  2: { dyes: ['#c8743a', '#b85a34', '#d29a4a'], thread: '#f0dcae', motif: 1, strength: 0.75 },
  3: { dyes: ['#3f8f7c', '#5f9a62', '#c9863a'], thread: '#f2dfb0', motif: 2, strength: 0.85 },
  4: { dyes: ['#a83a34', '#8c3150', '#c46a2c'], thread: '#f1cf7a', motif: 3, strength: 0.92 },
  5: { dyes: ['#34548c', '#4a6a72', '#6c3f3a'], thread: '#d8dcd6', motif: 4, strength: 0.95 },
  6: { dyes: ['#2c3170', '#3b2f63', '#20506e'], thread: '#dfe8ff', motif: 5, strength: 1 },
};
export const NAMED = 6;

/** Teinte d'une époque sans nom : jamais deux voisines pareilles. */
function later(seed: number, era: number): { dyes: string[]; thread: string; motif: Motif; strength: number } {
  const hue = (((era - NAMED) * 0.382 + draw(seed, 6200)) % 1) * 360;
  return { dyes: [0, 26, -30].map((d, i) => hex(hue + d, 0.42 + 0.1 * i, 0.4 + 0.05 * i)), thread: hex(hue + 40, 0.5, 0.86), motif: (1 + ((era + Math.floor(5 * draw(seed, 6201))) % 5)) as Motif, strength: 1 };
}
function hex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (((n + h / 30) % 12) + 12) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
export const huesOf = (seed: number, era: number) => (era < 2 ? null : DYES[era] ?? later(seed, era));

/** Ceux du foyer tiennent à leur toile : elle ne prend qu'un peu de la teinture des autres. */
const HOMELY: ReadonlySet<string> = new Set<Who>(['ancienne', 'pecheur', 'vanniere']);
const HATS: ReadonlySet<string> = new Set<Guest>(['semeuse', 'passeur']);
/** Ce que porte cette personne quand elle est de cette époque. Toujours la même réponse. */
export function garbOf(seed: number, who: Soul, era: number): Garb {
  const h = huesOf(seed, era), root = rootOf(who), key = isKin(who) ? 20 + rankOf(who) : Object.keys(SLOW).indexOf(who), roll = (k: number) => draw(seed, 6300 + key, k + era * 8);
  const jewel = era < 2 ? null : era < METAL ? 'terre' : 'metal';
  if (!h) return { dye: '#ffffff', strength: 0, motif: 0, thread: '#ffffff', jewel, worn: 0, hat: false };
  return {
    dye: h.dyes[Math.floor(roll(0) * h.dyes.length)], strength: h.strength * (HOMELY.has(root) ? 0.4 : 1), motif: h.motif, thread: h.thread,
    jewel, worn: 1 + Math.floor(roll(1) * 3), hat: HATS.has(root) && (!isKin(who) || roll(2) < 0.5),
  };
}

const { silex, pierre, bois, liane, cuivre, etain, ferbrut, astre, argile } = BASES, made = (...p: Matter[]) => assemble(p).item, shard = made(silex, pierre);
/** Le métal d'une époque ; après le ciel, ce que l'on marie de mieux change à chaque fois. */
const POURS: [Matter, Matter][] = [[cuivre, cuivre], [cuivre, etain], [ferbrut, ferbrut], [astre, ferbrut], [astre, cuivre], [astre, etain]];
const blades = new Map<number, Matter>();
export function bladeOf(era: number): Matter {
  if (era < METAL) return shard;
  const i = era <= NAMED ? era - METAL : 3 + ((era - NAMED) % 3), known = blades.get(i);
  if (known) return known;
  const blade = bake(made(bake(made(argile, shard))!, ...POURS[i]))!;
  blades.set(i, blade);
  return blade;
}
/** Ce que chacun a sous la main pour son métier : de la pierre d'abord, puis ce que l'on sait couler. */
export type Craft = 'cogner' | 'bêcher' | 'chasser' | 'couper';
export const CRAFTS: Record<Who | Guest, Craft> = { charpentier: 'cogner', semeuse: 'bêcher', pisteur: 'chasser', passeur: 'couper', potiere: 'couper', tisseuse: 'couper', ancienne: 'couper', pecheur: 'couper', vanniere: 'couper' };
const tools = new Map<string, Matter>();
export function toolOf(who: Soul, era: number): Matter {
  const craft = CRAFTS[rootOf(who)], blade = bladeOf(era), key = `${craft},${blade.key}`;
  let t = tools.get(key);
  if (!t) tools.set(key, (t = { cogner: () => made(blade, bois, liane), bêcher: () => made(blade, shard, bois, liane), chasser: () => made(blade, bois, bois, liane), couper: () => made(blade, liane) }[craft]()));
  return t;
}

/** Ce qu'un bon outil gagne sur l'ouvrage ; de moins en moins, d'un métal au suivant. */
export const ease = (era: number): number => (era < METAL ? 1 : 1.12 + 0.05 * Math.min(4, era - METAL));

/** Loin de chez toi, un village suit son propre chemin : ses ouvrages disent où il en est. Jamais plus loin que ce que l'on sait nommer. */
export function townEra(c: Colony, days: number): number {
  const n = c.stages.filter((s) => s.day <= days).length;
  return n < 10 ? 1 : Math.min(NAMED - 1, 2 + Math.floor((n - 10) / 6));
}

/** Celui qui vient de changer le montre avec les mains. */
export function boast(era: number, she: boolean): string {
  const he = she ? 'Elle' : 'Il';
  if (era < METAL) return `${he} tourne sur ${she ? 'elle-même' : 'lui-même'} pour montrer sa toile : elle a la couleur de la terre cuite.`;
  return era <= NAMED ? [`${he} fait tinter le cuivre à son poignet, puis tapote son outil : tu l’avais avant tout le monde.`, `${he} passe le pouce sur sa lame neuve, et siffle. Elle ne plie plus.`, `${he} frappe deux fois sa lame sombre contre une pierre : c’est la pierre qui cède.`, `${he} lève son outil vers le ciel, puis te montre du doigt, et rit.`][era - METAL] : `${he} te montre sa toile, fil après fil. Personne n’avait encore osé cette couleur-là.`;
}
/** Ce qu'en retient le journal quand le premier s'y met. */
export const SPREAD = (name: string, era: number): string => `Au village, ${name} ${era < METAL ? 'a teint sa toile avec de la terre' : era <= NAMED ? `travaille maintenant avec ${['du cuivre', 'du bronze', 'du fer', 'du métal tombé du ciel'][era - METAL]}` : 'porte une couleur que l’on n’avait jamais vue'}. Les autres regardent.`;

export function readVogue(v: unknown): Vogue | undefined {
  const o = v as Partial<Vogue> | undefined, whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1e5;
  if (!o || !whole(o.era) || !whole(o.from) || typeof o.since !== 'number' || !Number.isFinite(o.since)) return undefined;
  const keen = Object.fromEntries(Object.entries(o.keen ?? {}).filter(([k, n]) => k.length < 40 && whole(n)).slice(0, 400));
  return { era: o.era, from: Math.min(o.from, o.era), since: o.since, ...(Object.keys(keen).length && { keen }), ...(whole(o.told) && { told: o.told }) };
}
