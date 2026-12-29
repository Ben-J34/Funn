import { BRANCHES, type DiscoveryId } from './plans';

/**
 * Vivre, vu d'ensemble : chaque trouvaille répond à un besoin. Le carnet s'en sert pour dire où l'on en est, et trier les idées.
 * On ne nomme jamais ce qui manque : des points à remplir, rien de plus.
 */
export type Need = 'boire' | 'manger' | 'chauffer' | 'abriter' | 'outiller' | 'cultiver' | 'elever' | 'ensemble' | 'voyager' | 'connaitre';
type Ways = DiscoveryId[];
/** Nom, et les assises : chacune se gagne par l'une ou l'autre de ces trouvailles. */
export const NEEDS: Record<Need, { name: string; base: Ways[] }> = {
  boire: { name: 'Boire', base: [['source', 'eau'], ['outre', 'pot'], ['citerne', 'puits', 'roue']] },
  manger: { name: 'Manger', base: [['cuisson'], ['canne', 'lance', 'nasse'], ['potage', 'pain', 'fumoir', 'salaison', 'fromage']] },
  chauffer: { name: 'Se chauffer', base: [['feu'], ['foyer'], ['manteau', 'bottes', 'torche', 'fanal']] },
  abriter: { name: 'S’abriter', base: [['abri', 'roche'], ['litiere'], ['cabane', 'logis']] },
  outiller: { name: 'Façonner', base: [['eclat', 'couteau'], ['hache', 'masse'], ['four'], ['metal', 'fonte', 'forge']] },
  cultiver: { name: 'Cultiver', base: [['parcelle'], ['recolte'], ['irrigation', 'faucille']] },
  elever: { name: 'Élever', base: [['apprivoise'], ['enclos'], ['betail', 'lait']] },
  ensemble: { name: 'Vivre ensemble', base: [['rencontre'], ['amitie', 'grenier'], ['voisin'], ['bourg', 'village'], ['ouvrage', 'famille']] },
  voyager: { name: 'Prendre la mer', base: [['radeau'], ['voile', 'rame'], ['large'], ['pirogue', 'double', 'voilier', 'goelette']] },
  connaitre: { name: 'Connaître l’île', base: [['epave', 'page1'], ['echouage', 'maree', 'banc', 'etoiles'], ['cratere', 'pierres', 'variete']] },
};
export const ALL_NEEDS = Object.keys(NEEDS) as Need[];

const BY_BRANCH: Record<string, Need> = {
  Tailler: 'outiller', Chasser: 'manger', 'S’abriter': 'chauffer', Bâtir: 'abriter', 'Prendre la mer': 'voyager', 'L’autre terre': 'connaitre', 'Ce que l’île amène': 'connaitre',
  'Le feu et la terre': 'outiller', Cultiver: 'cultiver', 'L’eau': 'boire', 'Le troupeau': 'elever', 'Le village': 'ensemble', 'L’île qui change': 'connaitre', 'Se souvenir': 'connaitre',
};
/** Celles qui répondent à autre chose que leur chapitre. */
const ELSEWHERE: Partial<Record<DiscoveryId, Need>> = {
  toit: 'abriter', roche: 'abriter', abri: 'abriter', litiere: 'abriter', panier: 'outiller', lance: 'outiller', balancier: 'voyager', large: 'voyager', terre: 'voyager', cap: 'voyager', epave: 'connaitre', bord: 'connaitre',
  salaison: 'manger', nasse: 'manger', fumoir: 'manger', potage: 'manger', pain: 'manger', pate: 'manger', fromage: 'manger', parure: 'ensemble', muet: 'ensemble', rencontre: 'ensemble', echange: 'ensemble', natte: 'ensemble', amitie: 'ensemble',
  coupecoupe: 'outiller', pelle: 'outiller', potcru: 'boire', pot: 'boire', eau: 'boire', puits: 'boire', conduite: 'cultiver', irrigation: 'cultiver', roue: 'cultiver', houe: 'cultiver',
};
const OF = new Map(BRANCHES.flatMap((b) => b.items.map((d): [DiscoveryId, Need] => [d.id, ELSEWHERE[d.id] ?? BY_BRANCH[b.name]])));
export const needOf = (id: DiscoveryId): Need => OF.get(id)!;

/** Assises gagnées, et combien il y en a. */
export function footing(need: Need, known: ReadonlySet<DiscoveryId>): [have: number, of: number] {
  const { base } = NEEDS[need];
  return [base.filter((ways) => ways.some((id) => known.has(id))).length, base.length];
}
/** Trouvailles déjà faites pour ce besoin. */
export const gained = (need: Need, known: ReadonlySet<DiscoveryId>): number => [...known].filter((id) => OF.get(id) === need).length;
