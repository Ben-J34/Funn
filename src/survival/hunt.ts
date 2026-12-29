import type { BaseId } from '../craft/matter';

/**
 * Les bêtes à terre et sur l'eau : leurs forces, leur humeur, et ce qu'elles laissent. Sans Three.js.
 * Certaines ne se chassent pas : aucune arme n'y peut rien, et le jeu ne le propose jamais.
 */
export const GAME = ['crabe', 'lapin', 'rale', 'lezard', 'sanglier', 'chevre', 'sarcelle', 'tortue', 'heron', 'grenouille', 'cerf', 'faisan', 'iguane', 'renard', 'phoque', 'bernard'] as const;
export type Species = (typeof GAME)[number];

export interface Nature {
  /** Comme on le dirait : « le lapin ». */
  name: string;
  hp: number;
  walk: number;
  flee: number;
  /** Distance à laquelle elle s'enfuit d'un marcheur ; le double devant un coureur. */
  wary: number;
  radius: number;
  /** Trop petite pour valoir un coup de lance. */
  tiny?: boolean;
  /** Ne se chasse pas. */
  spared?: boolean;
  /** Rien ne la fait fuir : elle rentre la tête. */
  placid?: boolean;
  /** Blessée ou serrée de trop près, elle fonce. */
  fierce?: boolean;
  /** Quand l'une s'enfuit, les autres suivent. */
  herd?: boolean;
  /** Elle s'envole au lieu de courir. */
  wings?: boolean;
  /** Ne sort que la nuit, ou que le jour. */
  hours?: 'nuit' | 'jour';
  /** Assez grande pour se voir de loin. */
  large?: boolean;
  /** Hauteur où un trait l'atteint ; à défaut, au ras du sol. */
  heart?: number;
}

export const NATURE: Record<Species, Nature> = {
  crabe: { name: 'le crabe', hp: 0.35, walk: 0.25, flee: 1.5, wary: 2.6, radius: 0.32 },
  lapin: { name: 'le lapin', hp: 0.9, walk: 0.7, flee: 5.2, wary: 5.5, radius: 0.36 },
  rale: { name: 'le râle', hp: 0.7, walk: 0.55, flee: 4.1, wary: 4.6, radius: 0.32 },
  lezard: { name: 'le lézard', hp: 0.1, walk: 0.3, flee: 2.8, wary: 2.2, radius: 0.1, tiny: true },
  sanglier: { name: 'le sanglier', hp: 3.4, walk: 0.75, flee: 5.4, wary: 4.4, radius: 0.55, fierce: true, large: true, heart: 0.45 },
  chevre: { name: 'la chèvre', hp: 1.9, walk: 0.7, flee: 6, wary: 8.5, radius: 0.5, herd: true, large: true, heart: 0.45 },
  sarcelle: { name: 'la sarcelle', hp: 0.6, walk: 0.35, flee: 1.2, wary: 7, radius: 0.36, herd: true, wings: true },
  tortue: { name: 'la tortue', hp: 1, walk: 0.11, flee: 0.16, wary: 1.8, radius: 0.55, spared: true, placid: true, hours: 'nuit' },
  heron: { name: 'le héron', hp: 1, walk: 0.3, flee: 0.8, wary: 9.5, radius: 0.35, spared: true, wings: true, hours: 'jour', large: true },
  grenouille: { name: 'la grenouille', hp: 1, walk: 0.5, flee: 1.7, wary: 1.7, radius: 0.08, tiny: true, spared: true },
  cerf: { name: 'le cerf', hp: 2.8, walk: 0.8, flee: 7, wary: 10.5, radius: 0.6, herd: true, large: true, heart: 0.92 },
  faisan: { name: 'le faisan', hp: 0.6, walk: 0.5, flee: 3, wary: 5.2, radius: 0.34, wings: true },
  iguane: { name: 'l’iguane', hp: 0.8, walk: 0.3, flee: 3.4, wary: 3.8, radius: 0.36, hours: 'jour' },
  renard: { name: 'le renard', hp: 1, walk: 0.95, flee: 5.6, wary: 8.5, radius: 0.35, spared: true },
  phoque: { name: 'le phoque', hp: 1, walk: 0.18, flee: 1.1, wary: 5, radius: 0.6, spared: true, herd: true, large: true },
  bernard: { name: 'le bernard-l’ermite', hp: 1, walk: 0.12, flee: 0.2, wary: 1.5, radius: 0.08, tiny: true, spared: true, placid: true },
};

/** Ce qui reste d'une bête : à la main, puis ce qu'une lame sauve en plus. */
const SPOILS: Partial<Record<Species, { hand: BaseId[]; blade?: BaseId[] }>> = {
  crabe: { hand: ['chair'] },
  rale: { hand: ['chair', 'os'] },
  lapin: { hand: ['chair'], blade: ['chair', 'peau', 'os'] },
  sarcelle: { hand: ['chair', 'plume', 'plume'], blade: ['chair', 'graisse'] },
  chevre: { hand: ['chair', 'corne'], blade: ['chair', 'chair', 'peau', 'peau', 'corne', 'os'] },
  faisan: { hand: ['chair', 'plume', 'plume'], blade: ['chair', 'os'] },
  iguane: { hand: ['chair'], blade: ['chair', 'peau'] },
  cerf: { hand: ['chair', 'chair'], blade: ['chair', 'chair', 'peau', 'peau', 'corne', 'corne', 'os', 'os'] },
  sanglier: { hand: ['chair', 'chair'], blade: ['chair', 'chair', 'graisse', 'graisse', 'peau', 'peau', 'os'] },
};
export const spoils = (s: Species, blade: boolean): BaseId[] => [...(SPOILS[s]?.hand ?? []), ...(blade ? SPOILS[s]?.blade ?? [] : [])];
/** Une lame aurait-elle sauvé davantage ? */
export const wasted = (s: Species, blade: boolean): boolean => !blade && !!SPOILS[s]?.blade;

/** Fonce-t-elle ? Acculée, blessée, ou d'un naturel ombrageux. `near` : part de sa distance de fuite où l'on se trouve. */
export const charges = (n: Nature, hp: number, near: number, nerve: number): boolean => !!n.fierce && (hp < n.hp ? near < 3 : near < 0.55 && nerve < 1.05);
