import { BASES, PROPERTIES, pieceCount, type BaseId, type Matter, type Properties, type Property } from './matter';

/**
 * Ce qui vit se croise. Deux plantes voisines donnent une variété qui tient des deux, et qui dérive un peu :
 * même union, même enfant, mais les enfants s'unissent à leur tour, sans fin. Aucune matière n'est nommée.
 */
const GRAIN = 20;
const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * GRAIN) / GRAIN;

/** Ce que l'on remarque d'une variété : [en plus, en moins], chacun au masculin puis au féminin. */
const TRAITS: Record<Property, [[string, string], [string, string]]> = {
  durete: [['coriace', 'coriace'], ['tendre', 'tendre']],
  inflammabilite: [['résineux', 'résineuse'], ['gorgé d’eau', 'gorgée d’eau']],
  souplesse: [['souple', 'souple'], ['raide', 'raide']],
  vivant: [['vigoureux', 'vigoureuse'], ['pâle', 'pâle']],
  instabilite: [['frémissant', 'frémissante'], ['paisible', 'paisible']],
};

/** Une variété, et non la matière telle qu'on la trouve d'abord. */
export const isVariety = (m: Matter): boolean => !m.plan && m.key.includes('~') && pieceCount(m) === 1;

/** Matière d'origine d'une variété ; elle-même si c'en est une. */
export const origin = (m: Matter): Matter => BASES[Object.keys(m.content)[0] as BaseId];

/** La même plante, avec d'autres propriétés. Trop proche de l'original, elle redevient lui. */
export function variety(m: Matter, props: Properties): Matter {
  const root = origin(m), made = Object.fromEntries(PROPERTIES.map((k) => [k, round(props[k])])) as Properties;
  const drift = PROPERTIES.map((k) => ({ k, d: made[k] - root.props[k] })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  if (Math.abs(drift[0].d) < 0.075) return root;
  const many = /es$/.test(root.name);
  const say = ({ k, d }: (typeof drift)[number]) => {
    const word = TRAITS[k][d > 0 ? 0 : 1][root.masculine ? 0 : 1];
    return many ? word.replace(/^(\S*[^sx])(?=\s|$)/, '$1s') : word;
  };
  const said = drift.filter(({ d }, i) => i === 0 || (i === 1 && Math.abs(d) >= 0.18)).map(say);
  return { ...root, key: `${root.key}~${PROPERTIES.map((k) => Math.round(made[k] * GRAIN).toString(36)).join('')}`, name: `${root.name} ${said.join(' et ')}`, props: made };
}

/** Se croise ce qui est encore d'un seul tenant, cru et sans façon. */
export const breeds = (m: Matter): boolean => !m.plan && !m.cooked && pieceCount(m) === 1 && m.props.vivant >= 0.4;

function chance(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** L'enfant de `mother`, poussée près de `father`. `bold`, de 0 à 1 : ce que l'île ajoute d'imprévu. */
export function cross(mother: Matter, father: Matter, bold = 0): Matter {
  if (mother.key === father.key || !breeds(mother) || !breeds(father)) return mother;
  const reach = 0.12 + 0.28 * bold;
  return variety(mother, Object.fromEntries(PROPERTIES.map((k) => {
    const { [k]: a } = mother.props, { [k]: b } = father.props;
    return [k, a + (b - a) * 0.4 + (chance(`${mother.key}|${father.key}|${k}`) - 0.5) * 2 * reach];
  })) as Properties);
}
