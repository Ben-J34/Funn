import type { BaseId } from '../craft/matter';
import { STORMS, stormAt, stormOf } from './climate';
import { seasonOf, type Season } from './seasons';

/**
 * Ce que l'île amène sans qu'on le demande : un échouage ou un arbre couché après la tempête, un banc de poissons, une grande marée,
 * une pluie d'étoiles. Comme le reste du temps, tout se déduit de `days` : même jour, même surprise.
 * Chacun s'annonce par un signe, et aucun ne prend rien à personne. Sans Three.js.
 */
export const EVENTS = ['echouage', 'banc', 'maree', 'etoiles', 'natte', 'chablis'] as const;
export type EventId = (typeof EVENTS)[number];

/** `n` le distingue des autres du même genre ; le signe paraît à `omen`, l'événement va de `from` à `to`. */
export interface Happening { id: EventId; n: number; omen: number; from: number; to: number }

/** Chances, par dépression pour l'échouage, par jour ou par nuit pour les autres. */
const ODDS: Record<EventId, Record<Season, number>> = {
  echouage: { claire: 0.65, rousse: 0.6, brumes: 0.6, pluies: 0.38 },
  banc: { claire: 0.75, rousse: 0.85, brumes: 1, pluies: 0.85 },
  maree: { claire: 0.6, rousse: 0.5, brumes: 0.45, pluies: 0.65 },
  etoiles: { claire: 0.55, rousse: 0.8, brumes: 0.25, pluies: 0.6 },
  natte: { claire: 0.7, rousse: 0.75, brumes: 0.4, pluies: 0.5 },
  chablis: { claire: 0.55, rousse: 0.7, brumes: 0.6, pluies: 0.4 },
};
/** Chaque chose arrive une première fois de bonne heure, pour qu'on la connaisse. */
const FIRST: Record<EventId, number> = { echouage: 1, banc: 1, maree: 2, etoiles: 0, natte: 2, chablis: 1 };

/** Durées, en jours. */
const LEFT_ASHORE = 1.8, SHOAL = 0.14, FALL = 0.045, LOW = 0.16, RISE = 0.06, SHOWER = 0.12, STONE = 0.95;

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 91.7 + salt * 37.3 + 4.1) * 24634.6345;
  return s - Math.floor(s);
};
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** Jamais deux jours de suite : ce qui revient tous les matins ne surprend plus. */
const comes = (id: EventId, n: number, days: number): boolean =>
  n === FIRST[id] || (n > FIRST[id] && chance(n, EVENTS.indexOf(id)) < ODDS[id][seasonOf(days)] && (id === 'echouage' || id === 'chablis' || !comes(id, n - 1, days - 1)));

/** L'échouage que laisse la dépression de rang `i`. */
function wreckage(i: number): Happening | null {
  const s = stormOf(i);
  if (!s || !comes('echouage', i, s.center)) return null;
  const from = s.center + s.width * 0.7;
  return { id: 'echouage', n: i, omen: s.center, from, to: from + LEFT_ASHORE };
}

/** Au plus fort du vent, un grand arbre cède. Il reste là près de deux jours, puis la jungle le recouvre. */
function windfall(i: number): Happening | null {
  const s = stormOf(i);
  if (!s || !comes('chablis', i, s.center)) return null;
  const omen = s.center + s.width * 0.3, from = omen + 0.03;
  return { id: 'chablis', n: i, omen, from, to: from + LEFT_ASHORE };
}
/** Coups qu'il faut pour le débiter, et ce qui est tombé avec lui. */
export const LOGS = 6;
export const STREWN: BaseId[] = ['bois', 'liane', 'bois', 'fougere', 'liane', 'resine', 'bois'];

function springTide(day: number): Happening | null {
  if (!comes('maree', day, day)) return null;
  const omen = day + 0.1 + 0.24 * chance(day, 11);
  return { id: 'maree', n: day, omen, from: omen + FALL, to: omen + FALL + LOW + RISE };
}

/** Par temps calme seulement, et jamais quand la mer se retire. */
function shoal(day: number): Happening | null {
  if (!comes('banc', day, day)) return null;
  const tide = springTide(day);
  for (let k = 0; k < 4; k++) {
    const from = day + 0.14 + 0.32 * chance(day, 13 + k * 5);
    // Sous la pluie, les oiseaux qui l'annoncent restent à terre.
    if (Math.max(stormAt(from - 0.04), stormAt(from), stormAt(from + SHOAL / 2)) > 0.25) continue;
    if (tide && from < tide.to + 0.03 && from + SHOAL > tide.omen) continue;
    return { id: 'banc', n: day, omen: from - 0.04, from, to: from + SHOAL };
  }
  return null;
}

while (!shoal(FIRST.banc)) FIRST.banc++;

const DUSK = 0.76;
const clear = (day: number) => stormAt(day + DUSK) < 0.25 && stormAt(day + DUSK + SHOWER) < 0.25;
// La première nuit dégagée, la toute première mise à part.
while (!FIRST.etoiles || !clear(FIRST.etoiles)) FIRST.etoiles++;
/** Il faut un ciel dégagé. La pierre, elle, reste au sol presque un jour. */
function shower(day: number): Happening | null {
  const from = day + DUSK;
  return comes('etoiles', day, day) && clear(day) ? { id: 'etoiles', n: day, omen: from - 0.03, from, to: from + STONE } : null;
}

/** Une pirogue au mouillage, une natte sur la plage : elle passe la nuit et repart au matin. */
function visit(day: number): Happening | null {
  if (!comes('natte', day, day)) return null;
  const from = day + 0.16 + 0.2 * chance(day, 17);
  return { id: 'natte', n: day, omen: from - 0.03, from, to: day + 0.98 };
}

/** L'événement d'un genre en cours ou qui s'annonce ; le plus récent s'il y en a deux. */
export function eventAt(id: EventId, days: number): Happening | null {
  const day = Math.floor(days), make = { echouage: wreckage, banc: shoal, maree: springTide, etoiles: shower, natte: visit, chablis: windfall }[id];
  const last = id === 'echouage' || id === 'chablis' ? Math.floor(days * STORMS) + 1 : day + 1;
  for (let n = last; n >= 0 && n > last - 7; n--) {
    const h = make(n);
    if (h && days >= h.omen && days < h.to) return h;
  }
  return null;
}

/** De combien la mer s'est retirée, de 0 à 1. */
export function ebbAt(days: number): number {
  const h = eventAt('maree', days);
  return h ? smooth((days - h.omen) / FALL) * smooth((h.to - days) / RISE) : 0;
}
/** La mer remonte-t-elle ? */
export const flowing = (h: Happening, days: number): boolean => days > h.to - RISE;

/** Densité des étoiles filantes, de 0 à 1 : quelques-unes d'abord. */
export function showerAt(days: number): number {
  const h = eventAt('etoiles', days);
  if (!h || days > h.from + SHOWER) return 0;
  return days < h.from ? 0.18 : 0.35 + 0.65 * smooth((days - h.from) / 0.02) * smooth((h.from + SHOWER - days) / 0.03);
}
/** Instant où l'une d'elles touche terre. */
export const landing = (h: Happening): number => h.from + 0.05;

/** Un tirage propre à un événement : le même à chaque fois. */
export const lot = (h: Happening, salt: number): number => chance(h.n * 3 + EVENTS.indexOf(h.id) * 101, 50 + salt);

export type Haul = [BaseId, number][];
export type WreckId = 'caisse' | 'tonneau' | 'voile';
/** Ce que la mer rend. Le verre poli ne vient que de là. */
export function washedUp(h: Happening, what: WreckId): Haul {
  if (what === 'voile') return [['toile', 3]];
  const r = lot(h, what === 'caisse' ? 1 : 2);
  if (what === 'caisse') return [['loupe', 1], r < 0.35 ? ['fer', 3] : r < 0.7 ? ['cuivre', 2] : ['etain', 2]];
  return r < 0.5 ? [['resine', 3], ['fer', 1]] : [['sel', 3], ['fer', 1]];
}

/** Trous que la mer découvre, et ce qu'il y a dessous. */
export const HOLES = 5;
export function buried(h: Happening, i: number): Haul {
  const all: Haul[] = [[['nacre', 2]], [['palourde', 4]], [['cuivre', 2]], [['fer', 3]], [['os', 2], ['nacre', 1]], [['loupe', 1]], [['palourde', 3], ['argile', 1]]];
  return all[Math.floor(lot(h, 20) * all.length + i * 2) % all.length];
}

/** Ce qu'on remarque : le signe, l'arrivée, le retour. */
export const OMENS: Record<EventId, string> = {
  echouage: 'Au large, des choses sombres flottent, que le vent pousse vers l’île.',
  banc: 'Des oiseaux tournent au-dessus de l’eau, toujours au même endroit.',
  maree: 'Le ressac s’éloigne. La mer se retire, bien plus loin que d’ordinaire.',
  etoiles: 'Une lueur file au-dessus de la mer, sans un bruit. Puis une autre.',
  natte: 'Une pirogue a mouillé au large, sans accoster. Sur la plage, quelque chose est déroulé.',
  chablis: 'Un long craquement, sous les arbres. Quelque chose de très grand vient de céder.',
};
/** Ce qu'en garde le journal. */
export const TRACES: Record<EventId, string> = {
  echouage: 'La mer a rendu des débris.',
  banc: 'Un banc a tourné tout le jour devant la plage.',
  maree: 'La mer s’est retirée très loin, puis elle est revenue.',
  etoiles: 'Il a plu des étoiles, et l’une est tombée ici.',
  natte: 'Une pirogue est venue, une natte s’est déroulée sur la plage.',
  chablis: 'Le vent a couché un géant, dans la jungle.',
};
export const FLOOD = 'Un grondement, au large. La mer revient.';
