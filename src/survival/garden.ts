import { pieceCount, type Matter } from '../craft/matter';
import { stormAt } from './climate';

/**
 * Cultiver : ce qui vit encore pousse, d'autant plus vite que la terre a bu. Tout se calcule d'après `days` ;
 * rien ne tourne quand on est loin. Sans Three.js.
 */
export interface Crop {
  matter: Matter;
  /** Jour où l'on a planté, et jours où l'on a arrosé. */
  since: number;
  water: number[];
}

/** Jours pour mûrir dans une terre toujours sèche, ou toujours humide. */
const DRY = 1.6, WET = 0.7;
/** Temps que la terre garde l'eau. */
const SOAK = 0.35;
const STEP = 0.02;

/** Le sol retourné à la houe, tel qu'un ouvrage. */
export const PLOT: Matter = { key: 'parcelle', name: 'Parcelle', plan: 'parcelle', mass: 0, content: {}, props: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 } };

/** Ce qui prend racine : assez vivant, d'un seul tenant, ferme comme une graine ou long comme un brin. Une chair pourrirait. */
export const sprouts = (m: Matter): boolean =>
  !m.plan && !m.cooked && pieceCount(m) === 1 && m.props.vivant >= 0.5 && (m.props.souplesse < 0.4 || m.props.souplesse >= 0.7);

/** La terre est-elle encore humide ? Une averse vaut un arrosage. */
export const damp = (c: Pick<Crop, 'water'>, days: number): boolean =>
  c.water.some((w) => days >= w && days - w < SOAK) || [0, 0.5, 1].some((k) => stormAt(days - k * SOAK) > 0.6);

/** De 0, planté, à 1, mûr. L'instable pousse plus vite que de raison. */
export function growth(c: Crop, days: number): number {
  let g = 0;
  const rate = 1 + c.matter.props.instabilite;
  for (let t = c.since; t < days && g < 1; t += STEP) g += (Math.min(STEP, days - t) * rate) / (damp(c, t) ? WET : DRY);
  return Math.min(1, g);
}

/** Ce que rend un pied : toujours plus qu'on n'a planté. */
export const yieldOf = (m: Matter): number => 2 + Math.round(2 * m.props.vivant);

/** Une culture relue d'une sauvegarde, ou undefined si elle est illisible. */
export function readCrop(c: unknown): Crop | undefined {
  const o = c as Partial<Crop> | undefined;
  if (!o?.matter?.props || !o.matter.content || !Number.isFinite(o.since)) return undefined;
  return { matter: o.matter, since: o.since!, water: Array.isArray(o.water) ? o.water.filter((w) => Number.isFinite(w)) : [] };
}
