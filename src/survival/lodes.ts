import { might } from '../craft/make';
import { BASES, type BaseId, type Matter } from '../craft/matter';
import { draw } from './eras';
import type { Place } from './save';

/**
 * Les filons : des veines qui affleurent, jamais aux mêmes endroits d'une partie à l'autre. Sans Three.js.
 * Vidé, un filon se tait, et un autre s'ouvre ailleurs : il y a toujours quelque chose à trouver.
 */
export interface Lode { /** Rang du filon : sa pierre, sa richesse et sa place s'en déduisent. */ n: number; taken: number; x: number; z: number; /** Jour où il s'est vidé. */ gone?: number }

/** Ce que chaque île porte à la fois : de chaque pierre, toujours au moins un filon en vue. */
const DECK: Record<Place, BaseId[]> = { grande: ['minerai', 'lourde', 'rouge', 'lourde', 'rouge'], epave: ['lourde', 'rouge'] };
export const veins = (isle: Place): number => DECK[isle].length;
/** Jours avant qu'un autre ne s'ouvre. */
export const REST = 1.2;

/** Pierre que porte un filon : le jeu est rebattu à chaque tour. */
export function oreOf(seed: number, isle: Place, n: number): BaseId {
  const deck = [...DECK[isle]], lap = Math.floor(n / deck.length), salt = isle === 'grande' ? 900 : 950;
  let ore = deck[0];
  for (let k = 0; k <= n % DECK[isle].length; k++) [ore] = deck.splice(Math.floor(draw(seed, salt + lap, k) * deck.length), 1);
  return ore;
}
/** Combien il en rend. */
export const wealth = (seed: number, isle: Place, n: number): number => 5 + Math.floor(5 * draw(seed, isle === 'grande' ? 910 : 960, n));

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
export function readLodes(v: unknown, isle: Place): (Lode | null)[] {
  return DECK[isle].map((_, i) => {
    const l = Array.isArray(v) ? (v[i] as Partial<Lode> | null) : null;
    return l && num(l.n) && l.n >= 0 && l.n % DECK[isle].length === i && num(l.x) && num(l.z) && num(l.taken) ? { n: l.n, taken: Math.max(0, l.taken), x: l.x, z: l.z, ...(num(l.gone) && { gone: l.gone }) } : null;
  });
}
