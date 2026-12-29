import { might } from '../craft/make';
import { BASES, type BaseId, type Matter } from '../craft/matter';
import { draw } from './eras';
import { farNumber, farOf } from './isles';
import type { Place } from './save';

/**
 * Les filons : des veines qui affleurent, jamais aux mêmes endroits d'une partie à l'autre. Sans Three.js.
 * Vidé, un filon se tait, et un autre s'ouvre ailleurs : il y a toujours quelque chose à trouver.
 */
export interface Lode { /** Rang du filon : sa pierre, sa richesse et sa place s'en déduisent. */ n: number; taken: number; x: number; z: number; /** Jour où il s'est vidé. */ gone?: number }

/** Ce que chaque île porte à la fois : de chaque pierre, toujours au moins un filon en vue. */
const DECK: Record<'grande' | 'epave', readonly BaseId[]> = { grande: ['minerai', 'lourde', 'rouge', 'lourde', 'rouge'], epave: ['lourde', 'rouge'] };
const deckOf = (seed: number, isle: Place): readonly BaseId[] => (isle === 'grande' || isle === 'epave' ? DECK[isle] : farOf(seed, farNumber(isle)!).ores);
/** Tirages propres à chaque île. */
const saltOf = (isle: Place): number => (isle === 'grande' ? 900 : isle === 'epave' ? 950 : 30000 + farNumber(isle)! * 100);
export const veins = (seed: number, isle: Place): number => deckOf(seed, isle).length;
/** Jours avant qu'un autre ne s'ouvre. */
export const REST = 1.2;

/** Pierre que porte un filon : le jeu est rebattu à chaque tour. */
export function oreOf(seed: number, isle: Place, n: number): BaseId {
  const all = deckOf(seed, isle), deck = [...all], lap = Math.floor(n / deck.length), salt = saltOf(isle);
  let ore = deck[0];
  for (let k = 0; k <= n % all.length; k++) [ore] = deck.splice(Math.floor(draw(seed, salt + lap, k) * deck.length), 1);
  return ore;
}
/** Combien il en rend. */
export const wealth = (seed: number, isle: Place, n: number): number => 5 + Math.floor(5 * draw(seed, saltOf(isle) + 10, n));

/** Valeur qu'il faut au métal d'un pic pour mordre une pierre : les plus dures refusent les plus tendres. */
const toughness = (ore: BaseId): number => (BASES[ore].props.durete >= 0.8 ? 1.4 : 0);
/** Ce que vaut un coup contre un filon, en part de pierre arrachée ; nul s'il rebondit, null si l'outil n'y est pas fait. */
export function bite(tool: Matter | null, ore: BaseId): number | null {
  if (tool?.plan === 'pic') {
    const grade = tool.forged?.grade ?? 1;
    return grade < toughness(ore) ? 0 : 0.5 * grade * might(tool);
  }
  // Une masse ne fait qu'écraser : cinq coups pour une pierre tendre.
  return tool?.plan === 'masse' ? (toughness(ore) ? 0 : 0.2 * might(tool)) : null;
}

export const LODE_NAMES: Partial<Record<BaseId, string>> = { minerai: 'veine verte', lourde: 'veine grise', rouge: 'veine rouge' };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Filons relus d'une sauvegarde, un par emplacement ; un emplacement illisible repart de zéro. */
export function readLodes(v: unknown, isle: Place, seed = 0): (Lode | null)[] {
  const deck = deckOf(seed, isle);
  return deck.map((_, i) => {
    const l = Array.isArray(v) ? (v[i] as Partial<Lode> | null) : null;
    return l && num(l.n) && l.n >= 0 && l.n % deck.length === i && num(l.x) && num(l.z) && num(l.taken) ? { n: l.n, taken: Math.max(0, l.taken), x: l.x, z: l.z, ...(num(l.gone) && { gone: l.gone }) } : null;
  });
}
