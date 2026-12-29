/**
 * Les saisons : quatre, de cinq jours, qui tournent sans fin. Comme le reste du temps, elles se déduisent de `days`.
 * Une partie commence dans la saison claire ; chaque saison se fond dans la suivante en un peu plus d'un jour. Sans Three.js.
 */
export const SEASONS = ['claire', 'rousse', 'brumes', 'pluies'] as const;
export type Season = (typeof SEASONS)[number];
/** Part de chaque saison à un instant ; leur somme vaut 1. */
export type Year = Record<Season, number>;

export const SEASON_DAYS = 5;
/** Demi-durée du passage de l'une à l'autre, en jours. */
const BLEND = 0.6;

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export const seasonOf = (days: number): Season => SEASONS[Math.floor(Math.max(0, days) / SEASON_DAYS) % SEASONS.length];

export function yearAt(days: number): Year {
  const out: Year = { claire: 0, rousse: 0, brumes: 0, pluies: 0 }, at = Math.max(0, days) / SEASON_DAYS, k = Math.floor(at), into = (at - k) * SEASON_DAYS, left = SEASON_DAYS - into;
  const of = (i: number) => SEASONS[(i + SEASONS.length) % SEASONS.length];
  // Rien ne précède le premier matin : il est clair tout de suite.
  const before = k > 0 && into < BLEND ? 1 - smooth(0.5 + into / BLEND / 2) : 0, after = left < BLEND ? 1 - smooth(0.5 + left / BLEND / 2) : 0;
  out[of(k - 1)] += before;
  out[of(k + 1)] += after;
  out[of(k)] += 1 - before - after;
  return out;
}

/** Moyenne d'une grandeur propre à chaque saison. */
const blend = (table: Year) => (days: number): number => {
  const y = yearAt(days);
  return SEASONS.reduce((sum, s) => sum + y[s] * table[s], 0);
};

/** Part des demi-journées sans dépression. */
export const calmDays: Year = { claire: 0.5, rousse: 0.58, brumes: 0.6, pluies: 0.16 };
/** Hauteur du soleil, rapportée à celle de la saison claire. */
export const sunShare = blend({ claire: 1, rousse: 0.9, brumes: 0.66, pluies: 0.92 });
/** Ce que la saison ajoute au froid. */
export const bite = blend({ claire: 0, rousse: 0.12, brumes: 0.42, pluies: 0.05 });
/** Vitesse à laquelle tout pousse, et repousse. */
export const vigour = blend({ claire: 1, rousse: 0.9, brumes: 0.55, pluies: 1.35 });
/** Le poisson : la brume le fait monter, la pluie aussi, un peu. */
export const shoals = blend({ claire: 1, rousse: 1, brumes: 1.35, pluies: 1.15 });
/** Obscurité de l'eau en plein jour : dans la brume, ce qui luit monte mordre. */
export const gloom = blend({ claire: 0, rousse: 0, brumes: 0.5, pluies: 0 });
/** Un pied mûri dans la saison rousse porte davantage. */
export const bounty = (days: number): number => (seasonOf(days) === 'rousse' ? 1 : 0);

/** Part des bêtes dehors : l'hiver, les râles s'en vont, les crabes s'enfouissent, les lapins se terrent. */
export const ASTIR = {
  crabe: blend({ claire: 1, rousse: 0.8, brumes: 0.35, pluies: 1 }),
  lapin: blend({ claire: 0.85, rousse: 1, brumes: 0.55, pluies: 0.85 }),
  rale: blend({ claire: 1, rousse: 0.7, brumes: 0.2, pluies: 1 }),
  sanglier: blend({ claire: 0.8, rousse: 1, brumes: 0.7, pluies: 0.9 }),
  chevre: blend({ claire: 1, rousse: 1, brumes: 0.7, pluies: 0.9 }),
  sarcelle: blend({ claire: 0.6, rousse: 1, brumes: 1, pluies: 0.7 }),
  tortue: blend({ claire: 1, rousse: 0.5, brumes: 0, pluies: 1 }),
  heron: blend({ claire: 1, rousse: 1, brumes: 0.6, pluies: 1 }),
  grenouille: blend({ claire: 0.6, rousse: 0.4, brumes: 0, pluies: 1 }),
  lezard: blend({ claire: 1, rousse: 0.6, brumes: 0, pluies: 0.7 }),
  cerf: blend({ claire: 0.9, rousse: 1, brumes: 0.8, pluies: 0.9 }),
  faisan: blend({ claire: 0.8, rousse: 1, brumes: 0.6, pluies: 0.8 }),
  iguane: blend({ claire: 1, rousse: 0.6, brumes: 0, pluies: 0.6 }),
  renard: blend({ claire: 0.9, rousse: 1, brumes: 1, pluies: 0.9 }),
  phoque: blend({ claire: 0.7, rousse: 0.8, brumes: 1, pluies: 0.7 }),
  bernard: blend({ claire: 1, rousse: 0.8, brumes: 0.4, pluies: 1 }),
};

/** Ce qu'on remarque en se levant, quand la saison a tourné. */
export const TURNS: Record<Season, string> = {
  claire: 'Le ciel s’est lavé. Les jours sont longs et doux.',
  rousse: 'L’herbe a blondi. L’air sent la feuille sèche.',
  brumes: 'Le soleil ne monte plus guère, et l’herbe est blanche au matin.',
  pluies: 'La terre sent l’eau. Partout, des bourgeons.',
};

const NAMES: Record<Season, string> = { claire: 'Saison claire', rousse: 'Saison rousse', brumes: 'Saison des brumes', pluies: 'Saison des pluies' };
const RANK = ['premier', 'deuxième', 'troisième', 'quatrième', 'dernier'];

/** Une ligne pour le carnet. */
export function almanac(days: number): string {
  const year = Math.floor(days / (SEASON_DAYS * SEASONS.length));
  return `${NAMES[seasonOf(days)]}, ${RANK[Math.floor(days % SEASON_DAYS)]} jour${year ? `. ${year === 1 ? 'Deuxième' : `${year + 1}e`} année` : ''}.`;
}

/** Gelée blanche : elle se dépose la nuit, dans la saison des brumes, et fond en milieu de matinée. */
export function frostAt(days: number): number {
  const at = days % 1;
  return yearAt(days).brumes * (at < 0.5 ? 1 - smooth((at - 0.17) / 0.1) : smooth((at - 0.72) / 0.2));
}
