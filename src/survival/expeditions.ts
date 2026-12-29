import type { Matter } from '../craft/matter';
import { BASES } from '../craft/matter';
import { draw } from './eras';
import { farOf } from './isles';

/**
 * D'une île à l'autre : quand un feu guide le retour, le passeur s'en va vers une terre que tu as trouvée, et en rapporte ce qu'elle a de propre.
 * Sans Three.js. Il ne va que là où tu es allé ; il revient toujours.
 */
export interface Trip { to: number; from: number; until: number }

/** Jours entre deux départs possibles, durée d'un voyage, et ce que l'on emporte. */
const EVERY = 3, OFTEN = 2, AWAY = 1.6;
export const RATION = 3;

/** Le départ de ce moment-là, s'il y en a un : `known` donne le rang des îles découvertes. `quay` : d'un vrai port, on part plus souvent. */
export function sailing(seed: number, known: readonly number[], from: number, to: number, quay = false): Trip | null {
  if (!known.length) return null;
  const every = quay ? OFTEN : EVERY, k = Math.floor(from / every), at = k * every + 0.12 + 0.1 * draw(seed, 48000, k);
  if (!(at > from && at <= to)) return null;
  const sorted = [...known].sort((a, b) => a - b);
  return { to: sorted[Math.floor(draw(seed, 48001, k) * sorted.length)], from: at, until: at + AWAY + 0.2 * draw(seed, 48002, k) };
}

/** Ce qu'il rapporte : surtout ce qui ne pousse que là, et parfois un peu de ce que le sol y donne. */
export function haul(seed: number, t: Trip): [Matter, number][] {
  const { kin, ores } = farOf(seed, t.to), roll = (n: number) => draw(seed, 48100 + Math.floor(t.from), n), first = Math.floor(roll(0) * kin.length);
  const out: [Matter, number][] = [[kin[first], 2 + Math.floor(roll(1) * 2)]];
  if (roll(2) < 0.5) out.push([kin[(first + 1) % kin.length], 1]);
  else if (ores.length) out.push([BASES[ores[Math.floor(roll(3) * ores.length)]], 1]);
  return out;
}

export const departed = (seed: number, t: Trip): string => `Le passeur a pris la mer avant l’aube, vers ${farOf(seed, t.to).name}. Il a emporté de quoi manger.`;
export const returned = (seed: number, t: Trip, goods: [Matter, number][]): string => `Le passeur est rentré de ${farOf(seed, t.to).name}, guidé par le feu. Au fond de sa coque : ${goods.map(([m, n]) => (n > 1 ? `${n} × ${m.name.toLowerCase()}` : m.name.toLowerCase())).join(', ')}.`;

export function readTrip(v: unknown): Trip | undefined {
  const o = v as Partial<Trip> | undefined, ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  return o && ok(o.to) && o.to >= 1 && Number.isInteger(o.to) && ok(o.from) && ok(o.until) && o.until > o.from && o.until - o.from < 9 ? { to: o.to, from: o.from, until: o.until } : undefined;
}
