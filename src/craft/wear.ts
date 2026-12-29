import { BASES, type BaseId, type Matter } from './matter';
import { might, stamina } from './make';
import type { PlanId } from './plans';

/**
 * L'usure : à force de mordre, un fil s'arrondit. Rien ne casse et rien ne se perd, l'outil mord seulement moins.
 * Sans Three.js, et sans nommer de matière : la tenue d'une lame se lit dans ce qui la compose.
 */
export interface Wear {
  /** Fil : 0 vif, 3 mort. */
  dull: number;
  /** Ce que la roche a mangé de la lame : plus mince, elle tient moins longtemps. */
  thin: number;
}

export const DULLEST = 3;
export const THINNEST = 3;
/** Ce qu'il reste de mordant à chaque état du fil ; la facture de l'outil s'y ajoute. */
const KEEN = [1, 0.8, 0.6, 0.42];
/** Seul un tranchant s'émousse : une masse cogne aussi bien ronde. */
const EDGED: PlanId[] = ['eclat', 'couteau', 'hache', 'lance', 'coupecoupe', 'cognee', 'fonte', 'faucille'];
/** Coups que tient un fil ordinaire avant de s'arrondir d'un cran. */
const BLOWS = 40;

export const edged = (m: Matter): boolean => !!m.plan && EDGED.includes(m.plan);
/** Un nombre venu d'une sauvegarde abîmée ne doit pas rendre l'outil inutile. */
const notch = (n: unknown, most: number) => Math.min(most, Math.max(0, Math.round(Number(n)) || 0));
export const wearOf = (m: Matter): Wear => ({ dull: notch(m.wear?.dull, DULLEST), thin: notch(m.wear?.thin, THINNEST) });
export const keenness = (m: Matter): number => KEEN[wearOf(m).dull] * might(m);

/** La clé d'un outil sans son usure, ou d'une outre sans ses gorgées : même aspect, même image. */
export const plainKey = (m: Matter): string => m.key.replace(/#(\d\d|g\d)$/, '');

/** Le même outil, dans un autre état ; neuf, il s'empile de nouveau avec les neufs. */
function worn(m: Matter, wear: Wear): Matter {
  const { wear: _, ...rest } = m, key = plainKey(m);
  return wear.dull || wear.thin ? { ...rest, key: `${key}#${wear.dull}${wear.thin}`, wear } : { ...rest, key };
}

/**
 * Coups avant le cran suivant. La pièce la plus dure porte le fil : un peu ductile, elle se déforme au lieu de s'écailler
 * et tient trois fois plus ; dure à l'extrême, elle coupe mieux que tout mais s'ébrèche vite.
 */
export function lasts(m: Matter): number {
  const { durete, souplesse } = (Object.keys(m.content) as BaseId[]).map((id) => BASES[id].props).reduce((a, b) => (b.durete > a.durete ? b : a));
  return BLOWS * (souplesse >= 0.1 ? 3 : durete >= 0.98 ? 0.6 : 1) * (m.forged?.grade ?? 1) * stamina(m) * (1 - 0.2 * wearOf(m).thin);
}

/** Un cran de moins ; au plus bas, il n'y a plus rien à perdre. */
export function dulled(m: Matter): Matter {
  const { dull, thin } = wearOf(m);
  return dull < DULLEST ? worn(m, { dull: dull + 1, thin }) : m;
}

/** Une passe d'affûtage. `gentle` : le grain fin d'un établi ; la roche brute, elle, mange un peu de lame en finissant. */
export function honed(m: Matter, gentle: boolean): Matter {
  const { dull, thin } = wearOf(m);
  if (!dull) return m;
  return worn(m, { dull: dull - 1, thin: dull === 1 && !gentle ? Math.min(THINNEST, thin + 1) : thin });
}

/** L'état d'une lame, en une phrase ; rien pour ce qui n'a pas de fil. */
export function edgeState(m: Matter): string | null {
  if (!edged(m)) return null;
  const { dull, thin } = wearOf(m);
  return `Fil : ${['vif', 'un peu rond', 'émoussé', 'mort'][dull]}${thin ? `. ${thin === THINNEST ? 'Lame très mince : le fil tient peu' : 'Lame amincie par la roche'}` : ''}`;
}
