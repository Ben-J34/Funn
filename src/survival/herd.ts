import type { BaseId, Matter } from '../craft/matter';
import { sprouts } from './garden';

/**
 * Le bétail : approcher sans courir, tendre à manger, et la bête suit. Dans un enclos nourri, elle donne et se multiplie. Sans Three.js.
 * Tout se calcule d'après `days`. L'auge vide, elle ne donne plus rien ; elle ne meurt ni ne s'en va.
 */
export type Stock = 'chevre' | 'rale' | 'lapin';
interface Breed {
  /** Bouchées avant qu'elle suive. */
  shy: number;
  /** Ce qu'elle donne, à la main ou dans un pot, et tous les combien de jours, par tête. */
  gives: BaseId | 'lait' | null;
  every: number;
  /** Jours bien nourris avant une naissance, et têtes que tient un enclos. */
  young: number;
  most: number;
  many: string;
}
export const STOCK: Record<Stock, Breed> = {
  chevre: { shy: 3, gives: 'lait', every: 0.7, young: 4, most: 4, many: 'chèvres' },
  rale: { shy: 2, gives: 'oeuf', every: 0.55, young: 2.5, most: 6, many: 'râles' },
  lapin: { shy: 2, gives: null, every: 1, young: 1.6, most: 6, many: 'lapins' },
};
export const isStock = (s: string): s is Stock => s in STOCK;

export interface Herd {
  species: Stock;
  n: number;
  /** Jour jusqu'où l'auge suffit, jour depuis lequel ce qu'elle donne s'accumule, et jour depuis lequel un petit se prépare. */
  fed: number;
  since: number;
  grow: number;
}

/** L'auge pleine tient trois jours, quel que soit le nombre. */
export const TROUGH = 3;
/** Ce qui l'attend au plus : après, elle ne donne plus tant qu'on n'a rien pris. */
const WAITS = 2;

/** Ce qu'une bête à l'herbe accepte : une plante, crue ou sèche, jamais ce qui remue tout seul. */
export const tempts = (m: Matter): boolean =>
  !m.plan && !m.cooked && !m.fish && m.props.instabilite < 0.5 && (sprouts(m) || (m.props.souplesse >= 0.7 && m.props.vivant >= 0.2 && m.props.durete < 0.35));

export const founded = (species: Stock, days: number): Herd => ({ species, n: 1, fed: days, since: days, grow: days });

/** Une bouchée de plus dans l'auge. Le temps passé le ventre vide ne compte pas ; faux si elle est déjà pleine. */
export function feed(h: Herd, days: number): boolean {
  const gap = days - h.fed;
  if (-gap > TROUGH - 0.25) return false;
  if (gap > 0) {
    h.since += gap;
    h.grow += gap;
    h.fed = days;
  }
  h.fed = Math.min(days + TROUGH, h.fed + 1 / h.n);
  return true;
}
export const hungry = (h: Herd, days: number): boolean => h.fed <= days;

/** Combien de choses attendent qu'on les prenne. */
export function given(h: Herd, days: number): number {
  const b = STOCK[h.species];
  return b.gives ? Math.max(0, Math.min(h.n * WAITS, Math.floor(((Math.min(days, h.fed) - h.since) * h.n) / b.every + 1e-6))) : 0;
}
/** On en prend `k` : le reste attend. */
export function take(h: Herd, k: number, days: number): void {
  const each = STOCK[h.species].every / h.n, n = given(h, days);
  // Au-delà de ce qui attend, rien ne s'était ajouté.
  if (n === h.n * WAITS) h.since = Math.min(days, h.fed) - n * each;
  h.since += k * each;
}

/** Les naissances jusqu'à ce jour ; rend le nombre de petits venus depuis la dernière fois. */
export function breedOn(h: Herd, days: number): number {
  const b = STOCK[h.species];
  let born = 0;
  while (h.n >= 2 && h.n < b.most && Math.min(days, h.fed) - h.grow >= b.young) {
    // Ce qui attendait reste acquis.
    const kept = given(h, h.grow + b.young);
    h.grow += b.young;
    h.n++;
    born++;
    h.since = Math.min(h.since, h.grow - (kept * b.every) / h.n);
  }
  if (h.n < 2 || h.n >= b.most) h.grow = Math.max(h.grow, Math.min(days, h.fed));
  return born;
}
export const room = (h: Herd | undefined, species: Stock): boolean => !h || h.n === 0 || (h.species === species && h.n < STOCK[species].most);

/** Une bande relue d'une sauvegarde, ou undefined si elle est illisible. */
export function readHerd(h: unknown): Herd | undefined {
  const o = h as Partial<Herd> | undefined, ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!o || !isStock(String(o.species)) || !ok(o.n) || o.n < 1 || !ok(o.fed) || !ok(o.since)) return undefined;
  const species = o.species as Stock;
  return { species, n: Math.min(STOCK[species].most, Math.floor(o.n)), fed: o.fed, since: o.since, grow: ok(o.grow) ? o.grow : o.since };
}
