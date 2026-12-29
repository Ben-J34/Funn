import type { FishId } from './fish';
import type { Make } from './make';
import type { PlanId } from './plans';

/** Matières et objets : un objet assemblé est lui-même une matière, donc réassemblable. */
export const PROPERTIES = ['durete', 'inflammabilite', 'souplesse', 'vivant', 'instabilite'] as const;
export type Property = (typeof PROPERTIES)[number];
export type Properties = Record<Property, number>;

export const PROPERTY_LABELS: Record<Property, string> = {
  durete: 'Dureté',
  inflammabilite: 'Inflammabilité',
  souplesse: 'Souplesse',
  vivant: 'Vivant',
  instabilite: 'Instabilité',
};

export type BaseId = 'pierre' | 'bois' | 'liane' | 'algue' | 'silex' | 'fougere' | 'resine' | 'argile' | 'baies'
  | 'chair' | 'peau' | 'os' | 'toile' | 'cuivre' | 'fer' | 'poisson' | 'lanterne'
  | 'bambou' | 'sel' | 'nacre' | 'obsidienne' | 'igname' | 'minerai'
  | 'palourde' | 'loupe' | 'etoile'
  | 'lourde' | 'rouge' | 'etain' | 'ferbrut' | 'astre'
  | 'graisse' | 'corne' | 'plume'
  | 'oeuf' | 'epis';

export interface Matter {
  /** Identité d'empilement : deux matières de même clé sont interchangeables. */
  key: string;
  name: string;
  props: Properties;
  /** Masse en kilogrammes. */
  mass: number;
  /** Nombre de chaque matière brute contenue ; sert à l'aspect, jamais aux règles. */
  content: Partial<Record<BaseId, number>>;
  /** Aptitudes mesurées à l'assemblage ; absentes d'une matière brute. */
  uses?: Record<Use, number>;
  /** Plan reconnu à la fabrication (voir plans.ts). */
  plan?: PlanId;
  cooked?: boolean;
  /** Séché à la fumée : plus léger, et plus nourrissant. */
  smoked?: boolean;
  /** Passé au four : plus rien n'y change. */
  fired?: boolean;
  /** Matière que cette pierre rend quand elle fond. */
  melts?: BaseId;
  /** Chaleur qu'il lui faut pour couler : 1 (un four) si rien n'est dit, 2 pour un four que l'on attise. */
  heat?: number;
  /** Pour ce qui tranche avec du métal : de quoi c'est fait (« de bronze »), et ce que ce métal vaut ; 1, le plus simple. */
  forged?: { of: string; grade: number };
  /** Ce qui ressort intact une fois l'objet vidé ou défait par le feu : un pot, un moule. */
  keeps?: Matter;
  /** Espèce de ce poisson, et combien de repas il porte. */
  fish?: FishId;
  flesh?: number;
  /** Ce que valent ensemble les pièces d'un outil (voir make.ts). */
  make?: Make;
  /** Gorgées qui restent dans ce qui porte à boire ; absent quand c'est vide. */
  gulps?: number;
  /** Usure du fil ; absente d'un outil neuf (voir wear.ts). */
  wear?: { dull: number; thin: number };
  /** Accord du nom, pour « cuit » ou « cuite ». */
  masculine?: boolean;
}

export const USES = ['frapper', 'trancher', 'lier', 'bruler', 'eclairer', 'nourrir'] as const;
export type Use = (typeof USES)[number];

function base(id: BaseId, name: string, mass: number, props: Properties): Matter {
  return { key: id, name, mass, props, content: { [id]: 1 } };
}

export const BASES: Record<BaseId, Matter> = {
  pierre: base('pierre', 'Pierre', 1.2, {
    durete: 0.92, inflammabilite: 0, souplesse: 0.03, vivant: 0, instabilite: 0.06,
  }),
  bois: { ...base('bois', 'Bois', 0.6, {
    durete: 0.52, inflammabilite: 0.75, souplesse: 0.25, vivant: 0.25, instabilite: 0.04,
  }), masculine: true },
  liane: base('liane', 'Liane', 0.25, {
    durete: 0.12, inflammabilite: 0.4, souplesse: 0.94, vivant: 0.62, instabilite: 0.08,
  }),
  algue: base('algue', 'Algue étrange', 0.2, {
    durete: 0.04, inflammabilite: 0.15, souplesse: 0.7, vivant: 0.9, instabilite: 0.88,
  }),
  silex: { ...base('silex', 'Silex', 0.5, {
    durete: 0.97, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0.1,
  }), masculine: true },
  fougere: base('fougere', 'Fougère sèche', 0.15, {
    durete: 0.08, inflammabilite: 0.7, souplesse: 0.74, vivant: 0.24, instabilite: 0.03,
  }),
  resine: base('resine', 'Résine', 0.2, {
    durete: 0.16, inflammabilite: 0.96, souplesse: 0.5, vivant: 0.12, instabilite: 0.16,
  }),
  argile: base('argile', 'Argile', 0.9, {
    durete: 0.24, inflammabilite: 0, souplesse: 0.6, vivant: 0, instabilite: 0.02,
  }),
  baies: base('baies', 'Baies', 0.1, {
    durete: 0.05, inflammabilite: 0.05, souplesse: 0.35, vivant: 0.72, instabilite: 0.1,
  }),
  // La chasse.
  chair: base('chair', 'Chair crue', 0.4, {
    durete: 0.16, inflammabilite: 0.12, souplesse: 0.52, vivant: 0.6, instabilite: 0.3,
  }),
  peau: base('peau', 'Peau', 0.3, {
    durete: 0.16, inflammabilite: 0.2, souplesse: 0.84, vivant: 0.1, instabilite: 0.03,
  }),
  os: { ...base('os', 'Os', 0.3, {
    durete: 0.62, inflammabilite: 0.06, souplesse: 0.08, vivant: 0.08, instabilite: 0.05,
  }), masculine: true },
  graisse: base('graisse', 'Graisse', 0.3, {
    durete: 0.06, inflammabilite: 0.92, souplesse: 0.56, vivant: 0.14, instabilite: 0.07,
  }),
  corne: base('corne', 'Corne', 0.25, {
    durete: 0.67, inflammabilite: 0.09, souplesse: 0.09, vivant: 0.04, instabilite: 0.03,
  }),
  plume: base('plume', 'Plumes', 0.06, {
    durete: 0.03, inflammabilite: 0.5, souplesse: 0.8, vivant: 0.08, instabilite: 0.04,
  }),
  // Le bétail et les hautes herbes.
  oeuf: { ...base('oeuf', 'Œuf', 0.06, {
    durete: 0.24, inflammabilite: 0.04, souplesse: 0.45, vivant: 0.6, instabilite: 0.05,
  }), masculine: true },
  epis: base('epis', 'Graines', 0.12, {
    durete: 0.26, inflammabilite: 0.32, souplesse: 0.28, vivant: 0.58, instabilite: 0.03,
  }),
  // La pêche. Le second ne monte que la nuit, au large. Les autres espèces : `fish.ts`.
  poisson: { ...base('poisson', 'Sar', 0.5, {
    durete: 0.14, inflammabilite: 0.08, souplesse: 0.5, vivant: 0.54, instabilite: 0.14,
  }), masculine: true, fish: 'sar' },
  lanterne: { ...base('lanterne', 'Poisson-lanterne', 0.4, {
    durete: 0.1, inflammabilite: 0.1, souplesse: 0.52, vivant: 0.76, instabilite: 0.74,
  }), masculine: true, fish: 'lanterne' },
  // Ces trois-là ne se trouvent qu'à l'épave.
  toile: base('toile', 'Toile à voile', 0.4, {
    durete: 0.08, inflammabilite: 0.85, souplesse: 0.88, vivant: 0, instabilite: 0.03,
  }),
  cuivre: { ...base('cuivre', 'Cuivre', 0.8, {
    durete: 0.7, inflammabilite: 0, souplesse: 0.42, vivant: 0, instabilite: 0.36,
  }), masculine: true },
  fer: base('fer', 'Clous de forge', 0.4, {
    durete: 0.95, inflammabilite: 0, souplesse: 0.12, vivant: 0, instabilite: 0.05,
  }),
  // La grande île.
  bambou: { ...base('bambou', 'Bambou', 0.3, {
    durete: 0.5, inflammabilite: 0.68, souplesse: 0.3, vivant: 0.3, instabilite: 0.03,
  }), masculine: true },
  sel: { ...base('sel', 'Sel', 0.2, {
    durete: 0.2, inflammabilite: 0, souplesse: 0.04, vivant: 0, instabilite: 0.02,
  }), masculine: true },
  nacre: base('nacre', 'Nacre', 0.15, {
    durete: 0.68, inflammabilite: 0, souplesse: 0.04, vivant: 0.04, instabilite: 0.03,
  }),
  obsidienne: base('obsidienne', 'Obsidienne', 0.45, {
    durete: 0.99, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0.12,
  }),
  igname: base('igname', 'Igname', 0.5, {
    durete: 0.3, inflammabilite: 0.05, souplesse: 0.2, vivant: 0.55, instabilite: 0.08,
  }),
  minerai: { ...base('minerai', 'Pierre verte', 1.3, {
    durete: 0.74, inflammabilite: 0, souplesse: 0.04, vivant: 0, instabilite: 0.28,
  }), melts: 'cuivre' },
  // Ce que l'île n'amène que certains jours : la grande marée, l'échouage, la pluie d'étoiles.
  palourde: base('palourde', 'Palourde', 0.12, {
    durete: 0.32, inflammabilite: 0.02, souplesse: 0.45, vivant: 0.74, instabilite: 0.06,
  }),
  loupe: { ...base('loupe', 'Verre poli', 0.15, {
    durete: 0.7, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0.02,
  }), masculine: true },
  etoile: { ...base('etoile', 'Pierre tombée', 0.9, {
    durete: 0.93, inflammabilite: 0, souplesse: 0.02, vivant: 0, instabilite: 0.92,
  }), melts: 'astre', heat: 2 },
  // Ce que rendent les filons, et les métaux qui en coulent.
  lourde: { ...base('lourde', 'Pierre lourde', 1.8, {
    durete: 0.78, inflammabilite: 0, souplesse: 0.03, vivant: 0, instabilite: 0.05,
  }), melts: 'etain' },
  rouge: { ...base('rouge', 'Pierre rouge', 1.6, {
    durete: 0.84, inflammabilite: 0, souplesse: 0.03, vivant: 0, instabilite: 0.08,
  }), melts: 'ferbrut', heat: 2 },
  etain: { ...base('etain', 'Étain', 0.7, {
    durete: 0.66, inflammabilite: 0, souplesse: 0.52, vivant: 0, instabilite: 0.04,
  }), masculine: true },
  ferbrut: { ...base('ferbrut', 'Fer brut', 0.9, {
    durete: 0.9, inflammabilite: 0, souplesse: 0.18, vivant: 0, instabilite: 0.05,
  }), masculine: true, heat: 2 },
  astre: { ...base('astre', 'Métal tombé', 0.8, {
    durete: 0.96, inflammabilite: 0, souplesse: 0.32, vivant: 0, instabilite: 0.42,
  }), masculine: true, heat: 2 },
};

/** Comment se nomme ce que l'on coule, seul ou à deux ; l'ordre ne compte pas. */
const METALS: Record<string, string> = {
  cuivre: 'de cuivre', etain: 'd’étain', fer: 'de fer', ferbrut: 'de fer', astre: 'd’étoile',
  'cuivre+etain': 'de bronze', 'cuivre+fer': 'de fer rose', 'cuivre+ferbrut': 'de fer rose', 'astre+cuivre': 'd’or pâle',
  'etain+fer': 'de fer blanc', 'etain+ferbrut': 'de fer blanc', 'astre+etain': 'd’argent sourd', 'fer+ferbrut': 'de fer', 'astre+fer': 'd’acier bleu', 'astre+ferbrut': 'd’acier bleu',
};
export const metalOf = (ids: readonly string[]): string => METALS[[...ids].sort().join('+')] ?? 'de métal';

export function pieceCount(m: Matter): number {
  return Object.values(m.content).reduce((a, b) => a + b, 0);
}
