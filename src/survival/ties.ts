import { usesOf } from '../craft/assemble';
import type { Bag } from '../craft/bag';
import { BASES, type Matter } from '../craft/matter';
import { FOLK, WARES, type Who } from './meeting';
import type { Guest } from './village';
import { edible } from './voyage';

/**
 * Ce qui lie les gens entre eux, avec ou sans toi : on se rend visite du foyer au village, on y laisse une chose, on en remporte une autre.
 * Sans Three.js. Tout découle du jour : loin de l'île, les visites ont lieu quand même.
 */
export type Home = 'foyer' | 'village';
export interface Visit { /** Jour où elle a lieu : il n'y en a qu'une. */ day: number; who: Who | Guest; to: Home; from: number; until: number; gift: Matter }

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 57.31 + salt * 19.7 + 2.3) * 31415.927;
  return s - Math.floor(s);
};
/** Durée d'une visite, en jours : un peu plus de trois minutes. */
const STAY = 0.17;
const isWho = (w: Who | Guest): w is Who => (FOLK as readonly string[]).includes(w);

/** Ce que ceux du village emportent quand ils vont au foyer : ce que leurs mains savent faire. */
const TAKES: Record<Guest, () => Matter> = { passeur: () => BASES.poisson, semeuse: () => BASES.igname, charpentier: () => BASES.bois, potiere: () => BASES.argile, pisteur: () => BASES.chair, tisseuse: () => BASES.liane };

/** La visite de ce jour-là, s'il y en a une. `settled` : ceux du village, et depuis quand. */
export function visitOf(day: number, settled: readonly { who: Guest; since: number }[]): Visit | null {
  const here = settled.filter((f) => f.since < day);
  if (day < 0 || !here.length || chance(day, 1) > 0.62) return null;
  // Plus il y a de monde au village, plus on en part ; mais on y vient plus souvent qu'on ne le quitte.
  const out = chance(day, 2) < Math.min(0.4, 0.12 * here.length), pool: (Who | Guest)[] = out ? here.map((f) => f.who) : FOLK, who = pool[Math.floor(chance(day, 3) * pool.length)];
  const from = day + 0.1 + 0.28 * chance(day, 4);
  return { day, who, to: out ? 'foyer' : 'village', from, until: from + STAY, gift: isWho(who) ? wareOf(who, day) : TAKES[who]() };
}
const wareOf = (who: Who, day: number): Matter => {
  const plain = WARES[who].filter((w) => !w.from && w.rare <= 1.6);
  return plain[Math.floor(chance(day, 5) * plain.length)].matter;
};

export const visitAt = (days: number, settled: readonly { who: Guest; since: number }[]): Visit | null => {
  const v = visitOf(Math.floor(days), settled);
  return v && days >= v.from && days < v.until ? v : null;
};

/** Vivres que l'on garde toujours pour soi, par personne. */
const SPARE = 3;
/** Un coffre plein ne reçoit plus rien : l'échange attendra. */
const ROOM = 24;
const full = (b: Bag) => b.list().reduce((n, s) => n + s.count, 0) >= ROOM;
export interface Trace { who: Who | Guest; to: Home; left: Matter | null; took: Matter | null }
/** La visite finie, ce qu'il en reste : une chose de plus au village, un repas de moins s'il y en a de trop. */
export function settleVisit(v: Visit, store: Bag, bench: Bag | null, people: number): Trace {
  const food = store.list().filter((s) => edible(s.matter)), many = food.reduce((n, s) => n + s.count, 0);
  if (full(!bench || (isWho(v.who) && edible(v.gift)) ? store : bench)) return { who: v.who, to: v.to, left: null, took: null };
  // On donne ce que l'on a en nombre, jamais le dernier.
  const spare = many > SPARE * people + 2 ? food.filter((s) => s.count > 1).sort((a, b) => b.count - a.count || usesOf(b.matter).nourrir - usesOf(a.matter).nourrir)[0]?.matter ?? null : null;
  const back = isWho(v.who) ? v.gift : wareOf(FOLK[Math.floor(chance(v.day, 6) * FOLK.length)], v.day);
  // Celui qui part les mains vides revient les mains vides : au foyer aussi, on rend ce que l'on reçoit.
  const left = isWho(v.who) || spare ? back : null;
  if (spare) store.take([spare]);
  if (left) (edible(left) || !bench ? store : bench).add(left);
  return { who: v.who, to: v.to, left, took: spare };
}

/** Quand une pirogue mouille au large, le passeur y va aussi : deux repas du grenier contre une chose de là-bas. */
export function offshore(goods: readonly { matter: Matter }[], store: Bag, bench: Bag | null, people: number): { left: Matter; took: Matter } | null {
  const food = store.list().filter((s) => edible(s.matter)), many = food.reduce((n, s) => n + s.count, 0), took = food.filter((s) => s.count > 3).sort((a, b) => b.count - a.count)[0]?.matter;
  const left = goods.map((g) => g.matter).find((m) => !m.plan && m.key !== took?.key);
  if (!took || !left || many <= SPARE * people + 4 || full(bench ?? store) || !store.take([took, took])) return null;
  (edible(left) || !bench ? store : bench).add(left);
  return { left, took };
}

const NAMES: Record<Who | Guest, string> = { ancienne: 'L’ancienne', pecheur: 'Le pêcheur', vanniere: 'La vannière', passeur: 'Le passeur', semeuse: 'La semeuse', charpentier: 'Le charpentier', potiere: 'La potière', pisteur: 'Le pisteur', tisseuse: 'La tisseuse' };
export const nameOf = (who: Who | Guest): string => NAMES[who];
/** Ce qu'en garde le journal. */
export function told({ who, to, left, took }: Trace): string {
  const name = nameOf(who);
  if (to === 'foyer') return left ? `${name} est allé${/^La |ancienne/.test(name) ? 'e' : ''} au foyer. Au retour, une chose de plus : ${left.name.toLowerCase()}.` : `${name} a passé un moment au foyer.`;
  return `${name} est passé${/^La |ancienne/.test(name) ? 'e' : ''} au village. ${left ? `Il en reste une chose : ${left.name.toLowerCase()}` : 'Rien n’a changé de mains'}${took ? `, contre un peu à manger` : ''}.`;
}
