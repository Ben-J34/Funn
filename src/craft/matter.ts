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

export type BaseId = 'pierre' | 'bois' | 'liane' | 'algue';

export interface Matter {
  /** Identité d'empilement : deux matières de même clé sont interchangeables. */
  key: string;
  name: string;
  props: Properties;
  /** Masse en kilogrammes. */
  mass: number;
  /** Nombre de chaque matière brute contenue ; sert à l'aspect, jamais aux règles. */
  content: Partial<Record<BaseId, number>>;
}

function base(id: BaseId, name: string, mass: number, props: Properties): Matter {
  return { key: id, name, mass, props, content: { [id]: 1 } };
}

export const BASES: Record<BaseId, Matter> = {
  pierre: base('pierre', 'Pierre', 1.2, {
    durete: 0.92, inflammabilite: 0, souplesse: 0.03, vivant: 0, instabilite: 0.06,
  }),
  bois: base('bois', 'Bois', 0.6, {
    durete: 0.52, inflammabilite: 0.75, souplesse: 0.25, vivant: 0.25, instabilite: 0.04,
  }),
  liane: base('liane', 'Liane', 0.25, {
    durete: 0.12, inflammabilite: 0.4, souplesse: 0.94, vivant: 0.62, instabilite: 0.08,
  }),
  algue: base('algue', 'Algue étrange', 0.2, {
    durete: 0.04, inflammabilite: 0.15, souplesse: 0.7, vivant: 0.9, instabilite: 0.88,
  }),
};

export function pieceCount(m: Matter): number {
  return Object.values(m.content).reduce((a, b) => a + b, 0);
}
