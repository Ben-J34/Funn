import type { Matter, Properties } from './matter';

/** Les poissons : ce qu'ils sont dans le sac. Où et quand ils mordent : `survival/fishing.ts`. */
export const FISH_IDS = ['sardine', 'sar', 'mulet', 'bar', 'dorade', 'maquereau', 'congre', 'raie', 'lanterne', 'perche', 'anguille', 'perroquet'] as const;
export type FishId = (typeof FISH_IDS)[number];

const make = (fish: FishId, name: string, mass: number, flesh: number, props: Partial<Properties> = {}, feminine = false): Matter => ({
  key: `poisson:${fish}`, name, mass, fish, flesh, content: { poisson: 1 }, ...(!feminine && { masculine: true }),
  props: { durete: 0.14, inflammabilite: 0.08, souplesse: 0.5, vivant: 0.54, instabilite: 0.14, ...props },
});

/** Les deux premiers connus gardent leur nom dans le sac : ils sont dans `matter.ts`. */
export const FISH: Record<Exclude<FishId, 'sar' | 'lanterne'>, Matter> = {
  sardine: make('sardine', 'Sardine', 0.1, 0.6, { inflammabilite: 0.3, durete: 0.1 }, true),
  mulet: make('mulet', 'Mulet', 0.9, 1.3, { durete: 0.16 }),
  bar: make('bar', 'Bar', 1.6, 1.8, { durete: 0.2 }),
  dorade: make('dorade', 'Dorade', 1.1, 1.5, { durete: 0.2 }, true),
  maquereau: make('maquereau', 'Maquereau', 0.5, 1.1, { inflammabilite: 0.32 }),
  congre: make('congre', 'Congre', 4, 2.6, { souplesse: 0.62, durete: 0.12 }),
  raie: make('raie', 'Raie', 3, 2.2, { durete: 0.28, souplesse: 0.58 }, true),
  perche: make('perche', 'Perche', 0.6, 1.1, { durete: 0.18 }, true),
  anguille: make('anguille', 'Anguille', 0.6, 1.2, { inflammabilite: 0.24, souplesse: 0.66 }, true),
  perroquet: make('perroquet', 'Poisson-perroquet', 0.9, 1.2, { durete: 0.3, instabilite: 0.2 }),
};
