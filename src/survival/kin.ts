import { assemble } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { draw } from './eras';
import type { Who } from './meeting';
import type { Guest } from './village';

/**
 * Les proches : une fois le village connu, la famille de ceux qui y vivent les rejoint, l'un après l'autre et sans fin.
 * Sans Three.js. Une personne est un rang (`proche-7-potiere`) ; la graine de la partie en tire tout le reste.
 */
export type KinId = `proche-${number}-${Guest}`;
export const TRADES: Guest[] = ['passeur', 'semeuse', 'charpentier', 'potiere', 'pisteur', 'tisseuse'];

export type Bond = 'ainesse' | 'cadet' | 'cousin' | 'parent';
export interface Relative {
  id: KinId; n: number;
  /** À qui il ressemble. */
  like: Guest; bond: Bond;
  /** Le métier de la famille, et l'autre, appris ailleurs. */
  trades: [Guest, Guest];
  /** Taille rapportée à celle de qui il ressemble, et ce qui le distingue de lui : étoffes, cheveux, teint, en facteurs. */
  tall: number; cloth: [number, number, number]; hair: [number, number, number]; skin: number;
}

/** Teintures que l'on sait faire au village : ocre, garance, indigo, mousse, cendre, safran. */
const DYES: [number, number, number][] = [[1.15, 0.8, 0.5], [1.15, 0.5, 0.42], [0.5, 0.66, 1.1], [0.66, 0.92, 0.5], [0.72, 0.7, 0.74], [1.3, 1.02, 0.45]];
const SALT = 40000;
/** Tire de quoi nourrir les autres : une famille d'artisans mourrait de faim. */
const FEEDS: Guest[] = ['passeur', 'semeuse', 'pisteur'];

/** Un ordre des six familles, refait à chaque tour : personne ne ressemble à tout le monde. */
function family(seed: number, n: number): Guest {
  const round = Math.floor((n - 1) / 6), left = [...TRADES];
  let who = left[0];
  for (let k = 0; k <= (n - 1) % 6; k++) [who] = left.splice(Math.floor(draw(seed, SALT + round, k) * left.length), 1);
  return who;
}

export function relative(seed: number, n: number): Relative {
  const like = family(seed, n), roll = (k: number) => draw(seed, SALT + 5000 + n, k), pick = <T>(of: readonly T[], k: number): T => of[Math.floor(roll(k) * of.length)];
  const other = pick(FEEDS.includes(like) ? TRADES.filter((g) => g !== like) : FEEDS, 0), bond = pick(['ainesse', 'cadet', 'cousin', 'parent'] as const, 1);
  // Les parents ont blanchi ; les autres ont le poil un peu plus clair ou plus sombre.
  const grey = bond === 'parent' ? 3.2 + roll(2) * 2.4 : 0.6 + roll(2) * 1.1, warm = bond === 'parent' ? 1.05 : 1 + roll(3) * 0.35;
  return { id: `proche-${n}-${like}`, n, like, bond, trades: [like, other], tall: 0.94 + roll(4) * 0.11, cloth: pick(DYES, 5), hair: [grey * warm, grey, grey / warm], skin: 0.88 + roll(6) * 0.26 };
}

export const isKin = (who: string): who is KinId => who.startsWith('proche-');
/** Celui dont une personne a le corps, les manies et la famille : elle-même, ou qui elle rappelle. */
export function rootOf<T extends Who | Guest>(who: T | KinId): T | Guest {
  return isKin(who) ? (who.split('-')[2] as Guest) : who;
}
export const rankOf = (who: KinId): number => +who.split('-')[1];

/** Ceux que l'on croise ce jour-là : `room` au plus, un par famille. Les autres sont aux champs, au large, chez eux ; demain, ce sera leur tour. */
export function outing(kin: readonly { id: KinId }[], day: number, room: number): KinId[] {
  const out: KinId[] = [], seen = new Set<Guest>(), many = kin.length;
  for (let i = 0; i < many && out.length < room; i++) {
    const { id } = kin[(((day * room) % many) + i) % many], like = rootOf(id) as Guest;
    if (seen.has(like)) continue;
    seen.add(like);
    out.push(id);
  }
  return out;
}

/** Ce que deux métiers savent faire ensemble, et qu'aucun ne ferait seul. */
const { bois, liane, fougere, argile, poisson, sel, igname, chair, peau, resine, silex, bambou, os } = BASES;
const made = (...p: Matter[]) => assemble(p).item, claie = () => made(bois, bois, liane), lame = () => made(silex, os);
const BLENDS: [Guest, Guest, () => Matter][] = [
  ['charpentier', 'passeur', () => made(bambou, bambou, bambou, liane)],
  ['charpentier', 'semeuse', () => made(lame(), lame(), bois, liane)],
  ['charpentier', 'potiere', () => made(claie(), made(argile, fougere))],
  ['charpentier', 'pisteur', () => made(lame(), bois, bois, liane)],
  ['charpentier', 'tisseuse', () => made(fougere, bois, liane)],
  ['passeur', 'semeuse', () => made(poisson, igname, sel)],
  ['passeur', 'potiere', () => made(poisson, poisson, sel)],
  ['passeur', 'pisteur', () => made(poisson, chair, sel)],
  ['passeur', 'tisseuse', () => made(claie(), claie(), bambou)],
  ['semeuse', 'potiere', () => made(claie(), fougere, resine)],
  ['semeuse', 'pisteur', () => made(chair, igname, sel)],
  ['semeuse', 'tisseuse', () => made(fougere, fougere)],
  ['potiere', 'pisteur', () => made(peau, resine, liane)],
  ['potiere', 'tisseuse', () => made(peau, resine, liane)],
  ['pisteur', 'tisseuse', () => made(peau, peau, liane)],
];
const known = new Map<string, Matter>();
export function blend([a, b]: readonly [Guest, Guest]): Matter {
  const key = [a, b].sort().join();
  let m = known.get(key);
  if (!m) known.set(key, (m = BLENDS.find(([x, y]) => (x === a && y === b) || (x === b && y === a))![2]()));
  return m;
}

const WHOM: Record<Guest, string> = { passeur: 'du passeur', semeuse: 'de la semeuse', charpentier: 'du charpentier', potiere: 'de la potière', pisteur: 'du pisteur', tisseuse: 'de la tisseuse' };
/** Ce que l'on se dit en les voyant pour la première fois. */
export const lookalike = (r: Relative): string => ({
  ainesse: `Quelqu’un arrive, le front ${WHOM[r.like]} et dix ans de plus.`, cadet: `Quelqu’un arrive. Le rire ${WHOM[r.like]}, en plus jeune.`,
  cousin: `Quelqu’un arrive. La démarche ${WHOM[r.like]}, à s’y tromper de loin.`, parent: `Quelqu’un arrive, les cheveux blancs et les yeux ${WHOM[r.like]}.`,
}[r.bond]);
/** Ce que ses mains disent de son autre métier. */
export const CRAFT: Record<Guest, string> = {
  passeur: 'tire un filet qui n’est pas là', semeuse: 'sème à la volée, dans le vide', charpentier: 'plane une planche invisible',
  potiere: 'monte un pot entre ses paumes', pisteur: 'suit une piste du bout du doigt', tisseuse: 'noue un fil entre deux doigts',
};
