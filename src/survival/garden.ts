import { breeds, cross } from '../craft/breed';
import { BASES, pieceCount, type BaseId, type Matter } from '../craft/matter';
import { stormAt } from './climate';
import { bounty, vigour } from './seasons';

/**
 * Cultiver : ce qui vit encore pousse, d'autant plus vite que la terre a bu. Tout se calcule d'après `days` ;
 * rien ne tourne quand on est loin. Sans Three.js.
 */
export interface Crop {
  matter: Matter;
  /** Jour où l'on a planté, et jours où l'on a arrosé. */
  since: number;
  water: number[];
  /** Ce qui poussait à côté : les fleurs se sont mêlées. */
  beside?: Matter;
  /** Depuis quand une conduite la mouille sans relâche. */
  fed?: number;
  /** Semée dans une terre qu'un troupeau engraisse. */
  rich?: boolean;
}

/** Ce que l'île éveillée change au sol : `rich` hâte la pousse, `bold` rend les croisements plus surprenants. De 0 à 1. */
export const soil = { rich: 0, bold: 0 };
/** Distance où deux semis se mêlent, en mètres. */
export const DRIFT = 4;

/** Jours pour mûrir dans une terre toujours sèche, ou toujours humide. */
const DRY = 1.6, WET = 0.7;
/** Temps que la terre garde l'eau. */
const SOAK = 0.35;
const STEP = 0.02;

/** Le sol retourné à la houe, tel qu'un ouvrage. */
export const PLOT: Matter = { key: 'parcelle', name: 'Parcelle', plan: 'parcelle', mass: 0, content: {}, props: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 } };

/** Ce qui prend racine : assez vivant, d'un seul tenant, ferme comme une graine ou long comme un brin. Une chair pourrirait. */
export function sprouts(m: Matter): boolean {
  if (m.plan || m.cooked || pieceCount(m) !== 1 || m.props.vivant < 0.4) return false;
  // Une variété reste une plante, si loin que le croisement l'ait menée.
  const root = BASES[Object.keys(m.content)[0] as BaseId].props;
  return root.vivant >= 0.5 && (root.souplesse < 0.4 || root.souplesse >= 0.7);
}

/** La terre est-elle encore humide ? Une averse vaut un arrosage. */
export const damp = (c: Pick<Crop, 'water' | 'fed'>, days: number): boolean =>
  (c.fed !== undefined && days >= c.fed) ||   c.water.some((w) => days >= w && days - w < SOAK) || [0, 0.5, 1].some((k) => stormAt(days - k * SOAK) > 0.6);

/** De 0, planté, à 1, mûr. L'instable pousse plus vite que de raison. */
export function growth(c: Crop, days: number): number {
  let g = 0;
  const rate = (1 + c.matter.props.instabilite) * (1 + soil.rich) * (c.rich ? 1.3 : 1);
  for (let t = c.since; t < days && g < 1; t += STEP) g += (Math.min(STEP, days - t) * rate * vigour(t)) / (damp(c, t) ? WET : DRY);
  return Math.min(1, g);
}

/** Ce que rend un pied : toujours plus qu'on n'a planté. */
export const yieldOf = (m: Matter): number => 2 + Math.round(2 * m.props.vivant);

/** Ce que l'on cueille ce jour-là : la plante semée et, si une autre poussait à côté, leur enfant. */
export function reap(c: Crop, days = 0): [Matter, number][] {
  const n = yieldOf(c.matter) + bounty(days) + (c.rich ? 1 : 0), child = c.beside ? cross(c.matter, c.beside, soil.bold) : c.matter;
  return child.key === c.matter.key ? [[c.matter, n]] : [[c.matter, Math.ceil(n / 2)], [child, Math.floor(n / 2)]];
}

/** L'eau d'une conduite arrive, ou se tait : ce qu'elle a déjà mouillé reste acquis. */
export function irrigate(c: Crop, on: boolean, days: number): void {
  if (on) c.fed ??= days;
  else if (c.fed !== undefined) {
    for (let t = Math.max(c.fed, days - 4); t < days; t += SOAK * 0.98) c.water.push(t);
    delete c.fed;
  }
}

/** Deux semis voisins se mêlent, quel que soit le premier semé. */
export function mingle(a: Crop, b: Crop): void {
  if (a.matter.key === b.matter.key || !breeds(a.matter) || !breeds(b.matter)) return;
  a.beside = b.matter;
  b.beside = a.matter;
}

/** Une culture relue d'une sauvegarde, ou undefined si elle est illisible. */
export function readCrop(c: unknown): Crop | undefined {
  const o = c as Partial<Crop> | undefined;
  if (!o?.matter?.props || !o.matter.content || !Number.isFinite(o.since)) return undefined;
  return { matter: o.matter, since: o.since!, water: Array.isArray(o.water) ? o.water.filter((w) => Number.isFinite(w)) : [], ...(o.beside?.props && o.beside.content && { beside: o.beside }), ...(Number.isFinite(o.fed) && { fed: o.fed }), ...(o.rich === true && { rich: true }) };
}
