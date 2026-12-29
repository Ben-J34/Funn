import type { Matter, Use } from './matter';

/**
 * Arbre des créations. RÈGLE D'OR, comme pour assemble.ts : aucune matière n'est nommée ici.
 * Un plan décrit des rôles (un manche, une lame, un lien…) et un rôle se lit dans les propriétés :
 * toute matière qui convient fait l'affaire, y compris un objet déjà fabriqué.
 */
export const ROLES = ['lame', 'dur', 'manche', 'lien', 'nappe', 'poix', 'terre', 'crochet', 'tige', 'verre', 'perle', 'cristal', 'vivre', 'metal', 'eau', 'moule', 'fonte', 'claie', 'torchis', 'toit', 'toitepais', 'membrure', 'bordage', 'lentille', 'grain', 'lait', 'fanal', 'coque'] as const;
export type Role = (typeof ROLES)[number];

type Uses = Record<Use, number>;

/** Pièces d'ouvrage : elles ne valent plus que pour ce qu'elles sont, jamais comme simple lien ou simple nappe. */
const PIECES: PlanId[] = ['claie', 'torchis', 'mur', 'moellon', 'toit', 'toitepais', 'toitetanche', 'ossature', 'litiere', 'abri', 'porte', 'coffre', 'gouvernail', 'balancier', 'nasse', 'salaison', 'parure',
  'four', 'potcru', 'pot', 'eau', 'potage', 'moulecru', 'moule', 'coulee', 'parcelle', 'soufflet', 'grenier', 'atelier', 'puits', 'ponton', 'fumoir', 'panier', 'fanal', 'bottes', 'longuevue',
  'outre', 'citerne', 'roue', 'conduite', 'enclos', 'lait', 'fromage', 'pate', 'pain', 'reverbere', 'membrure', 'bordage', 'pirogue', 'voilier', 'double', 'goelette'];

/** Comment un rôle s'appelle, ce qu'on y cherche, et où. */
export const ROLE_INFO: Record<Role, { name: string; many: string; sense: string; where: string }> = {
  lame: { name: 'lame', many: 'lames', sense: 'ce qui tranche', where: 'naît de deux pièces dures frappées l’une contre l’autre' },
  dur: { name: 'pièce dure', many: 'pièces dures', sense: 'ce qui cogne sans céder', where: 'sur la plage' },
  manche: { name: 'perche', many: 'perches', sense: 'long et rigide : poteau ou manche', where: 'sur le rivage et au pied des arbres' },
  lien: { name: 'lien', many: 'liens', sense: 'souple et solide : ce qui attache', where: 'au pied des arbres' },
  nappe: { name: 'nappe', many: 'nappes', sense: 'souple et large : ce qui couvre', where: 'dans les sous-bois, ou sur le dos du gibier si tu as une lame' },
  poix: { name: 'poix', many: 'poix', sense: 'colle, bouche et brûle longtemps', where: 'au pied des pins' },
  terre: { name: 'terre', many: 'terres', sense: 'se pétrit et ne brûle pas', where: 'juste au bord de l’eau' },
  crochet: { name: 'hameçon', many: 'hameçons', sense: 'ce qui retient', where: 'tu sais déjà le faire' },
  tige: { name: 'tige creuse', many: 'tiges creuses', sense: 'raide et si légère qu’elle flotte', where: 'au pied des hautes touffes, près de l’eau' },
  verre: { name: 'verre noir', many: 'verres noirs', sense: 'plus dur que tout, et fin comme un rasoir', where: 'dans le cratère et sur ses flancs' },
  perle: { name: 'perle', many: 'perles', sense: 'petit, dur et léger : ce qui s’enfile', where: 'dans le lagon, sous un mètre d’eau' },
  cristal: { name: 'cristal', many: 'cristaux', sense: 'ce qui dessèche et conserve', where: 'au bord de la vase, dans la mangrove' },
  vivre: { name: 'vivre', many: 'vivres', sense: 'ce qui se mange', where: 'les buissons, la chasse et la mer en donnent' },
  metal: { name: 'métal', many: 'métaux', sense: 'dur, et qui plie sans rompre', where: 'dans certaines pierres, quand la chaleur est assez forte ; sur une épave ; ou sur la natte de qui passe' },
  eau: { name: 'eau douce', many: 'eaux douces', sense: 'ce qui fait pousser et mijoter', where: 'à la rivière ou sous l’averse, avec un pot' },
  moule: { name: 'moule', many: 'moules', sense: 'un creux qui donne sa forme', where: 'une empreinte crue, passée au four' },
  fonte: { name: 'lame de métal', many: 'lames de métal', sense: 'un tranchant qui ne s’ébrèche pas', where: 'tu sais déjà la couler' },
  claie: { name: 'claie', many: 'claies', sense: 'un panneau tressé', where: 'tu sais déjà le faire' },
  torchis: { name: 'torchis', many: 'torchis', sense: 'ce qui garnit un mur', where: 'tu sais déjà le faire' },
  toit: { name: 'toit', many: 'toits', sense: 'ce qui abrite', where: 'tu sais déjà le faire' },
  toitepais: { name: 'toit épais', many: 'toits épais', sense: 'ce qui abrite mieux', where: 'tu sais déjà le faire' },
  membrure: { name: 'membrure', many: 'membrures', sense: 'la carcasse d’une coque', where: 'tu sais déjà la faire' },
  bordage: { name: 'bordage', many: 'bordages', sense: 'des planches qui se tiennent', where: 'tu sais déjà le faire' },
  coque: { name: 'coque légère', many: 'coques légères', sense: 'ce qui fend l’eau', where: 'tu sais déjà la faire' },
  grain: { name: 'grain', many: 'grains', sense: 'sec et vivant à la fois : ce qui se moud et se garde', where: 'dans les hautes herbes, pour qui a de quoi les faucher' },
  lait: { name: 'lait', many: 'laits', sense: 'ce que donne une bête qui a confiance', where: 'dans un enclos nourri, un pot à la main' },
  fanal: { name: 'lampe close', many: 'lampes closes', sense: 'une flamme que le vent n’éteint pas', where: 'tu sais déjà la faire' },
  lentille: { name: 'verre poli', many: 'verres polis', sense: 'clair, dur et bombé : ce qui rapproche', where: 'dans une caisse que la tempête a laissée sur la plage' },
};

const NONE: Uses = { frapper: 0, trancher: 0, lier: 0, bruler: 0, eclairer: 0, nourrir: 0 };

const FITS: Record<Role, (m: Matter, u: Uses) => boolean> = {
  lame: (m, u) => u.trancher >= 0.4 && m.props.durete >= 0.6 && m.plan !== 'hamecon',
  dur: (m, u) => m.props.durete >= 0.65 && u.trancher < 0.4,
  // Rigide sans être cassant : ce qui fait levier.
  manche: (m) => m.props.durete >= 0.35 && m.props.durete < 0.65 && m.props.souplesse < 0.35 && !m.plan,
  lien: (m, u) => u.lier >= 0.5 && !isSheet(m),
  nappe: (m) => isSheet(m),
  poix: (m) => m.props.inflammabilite >= 0.9 && m.props.durete < 0.35,
  terre: (m) => m.props.inflammabilite < 0.05 && m.props.vivant < 0.05 && m.props.souplesse >= 0.5,
  crochet: (m) => m.plan === 'hamecon',
  tige: (m) => FITS.manche(m, NONE) && m.props.durete < 0.6 && m.mass <= 0.35,
  verre: (m) => m.props.durete >= 0.98 && !m.plan,
  perle: (m) => m.props.durete >= 0.6 && m.props.souplesse < 0.1 && m.mass <= 0.3 && !m.plan,
  cristal: (m) => m.props.durete < 0.35 && m.props.souplesse < 0.2 && m.props.inflammabilite < 0.05 && m.props.vivant < 0.05,
  vivre: (m, u) => !m.plan && m.props.instabilite < 0.5 && u.nourrir >= 0.4 && u.nourrir >= 1.3 * Math.max(u.bruler, u.lier),
  // Dur et ductile à la fois : une pierre ne plie pas du tout.
  metal: (m) => !m.plan && m.props.durete >= 0.65 && m.props.souplesse >= 0.1 && m.props.inflammabilite < 0.05 && m.props.vivant < 0.05,
  eau: (m) => m.plan === 'eau',
  moule: (m) => m.plan === 'moule',
  fonte: (m) => m.plan === 'fonte',
  claie: (m) => m.plan === 'claie',
  torchis: (m) => m.plan === 'torchis',
  toit: (m) => m.plan === 'toit',
  toitepais: (m) => m.plan === 'toitepais',
  membrure: (m) => m.plan === 'membrure',
  bordage: (m) => m.plan === 'bordage',
  coque: (m) => m.plan === 'pirogue',
  // Une graine : assez vivante pour lever, assez sèche pour brûler.
  grain: (m) => !m.plan && !m.cooked && m.props.vivant >= 0.5 && m.props.inflammabilite >= 0.2 && m.props.inflammabilite < 0.5 && m.props.souplesse < 0.4 && m.props.durete < 0.4,
  lait: (m) => m.plan === 'lait',
  fanal: (m) => m.plan === 'fanal',
  // Taillé et poli : dur sans la moindre souplesse, léger, et bien moins dur que ce que la terre donne brut.
  lentille: (m) => !m.plan && m.props.durete >= 0.65 && m.props.durete < 0.9 && m.props.souplesse <= 0.01 && m.mass <= 0.3 && m.props.vivant < 0.05,
};
const PIECE_ROLES: Role[] = ['lait', 'fanal', 'eau', 'moule', 'fonte', 'claie', 'torchis', 'toit', 'toitepais', 'membrure', 'bordage', 'coque'];

/** Cette matière peut-elle tenir ce rôle ? */
export const fits = (role: Role, m: Matter, u: Uses): boolean =>
  (PIECE_ROLES.includes(role) || !m.plan || !PIECES.includes(m.plan)) && FITS[role](m, u);

/** Les rôles qu'une matière peut tenir ; une pièce d'ouvrage n'a que son nom. */
export const rolesOf = (m: Matter, u: Uses): Role[] => ROLES.filter((r) => !PIECE_ROLES.includes(r) && fits(r, m, u));

const isSheet = (m: Matter) => m.props.souplesse >= 0.7 && m.props.vivant < 0.3 && m.props.durete < 0.35;

export type PlanId =
  | 'eclat' | 'corde' | 'foyer' | 'torche' | 'couteau' | 'hache' | 'masse' | 'lance' | 'abri' | 'manteau' | 'flotteur' | 'voile' | 'hamecon' | 'canne'
  | 'claie' | 'torchis' | 'mur' | 'moellon' | 'toit' | 'toitepais' | 'toitetanche' | 'ossature' | 'litiere' | 'porte' | 'coffre' | 'rame' | 'gouvernail'
  | 'membrure' | 'bordage' | 'pirogue' | 'voilier' | 'double' | 'goelette' | 'balancier' | 'nasse' | 'salaison' | 'coupecoupe' | 'parure'
  | 'grenier' | 'atelier' | 'puits' | 'ponton'
  | 'pelle' | 'panier' | 'fanal' | 'fumoir' | 'bottes' | 'longuevue'
  | 'four' | 'potcru' | 'potage' | 'moulecru' | 'coulee' | 'cognee' | 'houe' | 'pic' | 'soufflet'
  | 'outre' | 'citerne' | 'roue' | 'conduite' | 'enclos' | 'faucille' | 'pate' | 'fromage' | 'reverbere'
  // Ceux-là ne s'assemblent pas : le four, l'eau, la houe ou une bête les donnent.
  | 'pain' | 'lait' | 'pot' | 'eau' | 'moule' | 'fonte' | 'parcelle';

/** Découvertes qui ne sont pas des objets, mais des gestes. */
export type DiscoveryId = PlanId | 'visite' | 'ailleurs' | 'famille' | 'ouvrage' | 'traversee' | 'horizon' | 'endemique' | 'vestige' | 'archipel' | 'bras' | 'source' | 'irrigation' | 'apprivoise' | 'betail' | 'faux' | 'bourg' | 'maison' | 'foule' | 'batir' | 'etage' | 'logis' | 'fil' | 'feu' | 'cuisson' | 'depouille' | 'radeau' | 'epave' | 'peche' | 'bord' | 'page1' | 'page2' | 'page3' | 'roche' | 'cabane' | 'cap' | 'large' | 'terre' | 'braises' | 'cratere' | 'pierres' | 'muet' | 'rencontre' | 'echange' | 'amitie' | 'metal' | 'recolte' | 'voisin' | 'village' | 'eveil' | 'age' | 'variete' | 'sauvage' | 'echouage' | 'maree' | 'banc' | 'etoiles' | 'filon' | 'alliage' | 'natte' | 'forge' | 'tombe';

export interface Plan {
  id: PlanId;
  name: string;
  roles: Role[];
  /** Autre façon d'y arriver. */
  or?: Role[];
  /** Se pose dans le monde au lieu de se tenir. */
  structure?: boolean;
  /** Se mange, et nourrit pour tant de portions. */
  portions?: number;
  /** Trop grand pour qu'on le porte vraiment : ses pièces peuvent dépasser la mesure ordinaire. */
  vast?: boolean;
  /** Pièce qui ressort intacte quand l'objet est vidé ou passé au four. */
  keeps?: Role;
}

/** Du plus exigeant au plus simple : le premier qui convient l'emporte. */
export const PLANS: Plan[] = [
  { id: 'lance', name: 'Lance', roles: ['lame', 'manche', 'manche', 'lien'] },
  { id: 'coupecoupe', name: 'Coupe-coupe', roles: ['verre', 'verre', 'manche', 'lien'] },
  { id: 'pic', name: 'Pic', roles: ['fonte', 'fonte', 'manche', 'lien'] },
  { id: 'houe', name: 'Houe', roles: ['lame', 'lame', 'manche', 'lien'] },
  { id: 'four', name: 'Four', roles: ['dur', 'dur', 'terre', 'terre'], structure: true },
  { id: 'puits', name: 'Puits', roles: ['dur', 'dur', 'manche', 'lien'], structure: true },
  { id: 'grenier', name: 'Grenier', roles: ['claie', 'claie', 'toit', 'manche'], structure: true },
  { id: 'atelier', name: 'Établi', roles: ['claie', 'dur', 'manche', 'manche'], structure: true },
  { id: 'ponton', name: 'Ponton', roles: ['claie', 'claie', 'manche', 'manche'], structure: true },
  { id: 'roue', name: 'Roue à eau', roles: ['claie', 'claie', 'manche', 'lien'], structure: true },
  { id: 'enclos', name: 'Enclos', roles: ['claie', 'claie', 'claie', 'lien'], structure: true },
  { id: 'citerne', name: 'Citerne', roles: ['nappe', 'poix', 'manche', 'manche'], structure: true },
  { id: 'pirogue', name: 'Pirogue', roles: ['membrure', 'nappe', 'nappe', 'poix'] },
  { id: 'voilier', name: 'Voilier', roles: ['membrure', 'bordage', 'bordage', 'poix'] },
  { id: 'double', name: 'Pirogue double', roles: ['coque', 'coque', 'claie', 'lien'], vast: true },
  { id: 'goelette', name: 'Goélette', roles: ['membrure', 'membrure', 'bordage', 'bordage'], vast: true },
  { id: 'membrure', name: 'Membrure', roles: ['manche', 'manche', 'lien', 'lien'] },
  { id: 'pelle', name: 'Pelle', roles: ['dur', 'manche', 'manche', 'lien'] },
  { id: 'panier', name: 'Panier', roles: ['manche', 'lien', 'lien', 'lien'] },
  { id: 'longuevue', name: 'Longue-vue', roles: ['lentille', 'lentille', 'nappe', 'lien'] },
  { id: 'bottes', name: 'Bottes', roles: ['nappe', 'nappe', 'lien', 'lien'] },
  { id: 'balancier', name: 'Flotteur creux', roles: ['tige', 'tige', 'tige', 'lien'] },
  { id: 'flotteur', name: 'Flotteur', roles: ['manche', 'manche', 'manche', 'lien'] },
  { id: 'abri', name: 'Tente', roles: ['nappe', 'manche', 'manche', 'lien'], or: ['toit', 'manche'], structure: true },
  { id: 'voile', name: 'Voile', roles: ['nappe', 'nappe', 'manche', 'lien'] },
  { id: 'canne', name: 'Canne à pêche', roles: ['crochet', 'manche', 'lien'] },
  { id: 'cognee', name: 'Cognée', roles: ['fonte', 'manche', 'lien'] },
  { id: 'coulee', name: 'Moule garni', roles: ['moule', 'metal', 'metal'], keeps: 'moule' },
  { id: 'pate', name: 'Pâte', roles: ['grain', 'grain', 'eau'], keeps: 'eau' },
  { id: 'potage', name: 'Potage', roles: ['eau', 'vivre', 'vivre'], portions: 2, keeps: 'eau' },
  { id: 'bordage', name: 'Bordage', roles: ['metal', 'manche', 'manche'] },
  { id: 'faucille', name: 'Faucille', roles: ['lame', 'lame', 'lien'] },
  { id: 'conduite', name: 'Conduite', roles: ['tige', 'tige', 'manche'] },
  { id: 'outre', name: 'Outre', roles: ['nappe', 'poix', 'lien'] },
  { id: 'hache', name: 'Hache', roles: ['lame', 'manche', 'lien'] },
  { id: 'porte', name: 'Porte', roles: ['claie', 'nappe', 'manche', 'lien'] },
  { id: 'coffre', name: 'Coffre', roles: ['claie', 'claie', 'nappe', 'lien'], structure: true },
  { id: 'gouvernail', name: 'Gouvernail', roles: ['claie', 'manche', 'manche', 'lien'] },
  { id: 'ossature', name: 'Ossature', roles: ['claie', 'claie', 'lien'], structure: true },
  { id: 'nasse', name: 'Nasse', roles: ['claie', 'claie', 'tige'], structure: true },
  { id: 'rame', name: 'Rame', roles: ['claie', 'manche', 'lien'] },
  { id: 'claie', name: 'Claie', roles: ['manche', 'manche', 'lien'] },
  { id: 'toit', name: 'Toit', roles: ['nappe', 'manche', 'lien'], structure: true },
  { id: 'masse', name: 'Masse', roles: ['dur', 'manche', 'lien'] },
  { id: 'parure', name: 'Parure', roles: ['perle', 'perle', 'lien'] },
  { id: 'salaison', name: 'Salaison', roles: ['vivre', 'vivre', 'cristal'], portions: 3 },
  { id: 'manteau', name: 'Manteau', roles: ['nappe', 'nappe', 'lien'] },
  { id: 'moellon', name: 'Mur de pierre', roles: ['dur', 'dur', 'torchis'] },
  { id: 'foyer', name: 'Foyer', roles: ['dur', 'dur', 'terre'], structure: true },
  { id: 'soufflet', name: 'Soufflet', roles: ['nappe', 'nappe', 'claie'] },
  { id: 'fanal', name: 'Lanterne', roles: ['claie', 'nappe', 'poix'] },
  { id: 'fromage', name: 'Fromage', roles: ['lait', 'cristal'], portions: 3, keeps: 'lait' },
  { id: 'reverbere', name: 'Lampe de chemin', roles: ['fanal', 'manche'], structure: true },
  { id: 'fumoir', name: 'Fumoir', roles: ['claie', 'toit'], structure: true },
  { id: 'toitepais', name: 'Toit épais', roles: ['toit', 'nappe'], structure: true },
  { id: 'toitetanche', name: 'Toit étanche', roles: ['toitepais', 'poix'], structure: true },
  { id: 'mur', name: 'Mur de torchis', roles: ['claie', 'torchis'] },
  { id: 'torchis', name: 'Torchis', roles: ['terre', 'nappe'] },
  { id: 'moulecru', name: 'Moule cru', roles: ['terre', 'lame'], keeps: 'lame' },
  { id: 'potcru', name: 'Pot cru', roles: ['terre', 'terre'] },
  { id: 'litiere', name: 'Litière', roles: ['nappe', 'nappe'] },
  { id: 'couteau', name: 'Couteau', roles: ['lame', 'lien'] },
  { id: 'hamecon', name: 'Hameçon', roles: ['lame', 'manche'] },
  { id: 'torche', name: 'Torche', roles: ['manche', 'poix'] },
  { id: 'eclat', name: 'Éclat', roles: ['dur', 'dur'] },
  { id: 'corde', name: 'Corde', roles: ['lien', 'lien'] },
];

/** Ce qui se mange sans être un plan : combien de portions. */
const SERVED: Partial<Record<PlanId, number>> = { pain: 3, lait: 1 };
export const servings = (plan: PlanId): number => PLANS.find((p) => p.id === plan)?.portions ?? SERVED[plan] ?? 0;

const RECIPES = PLANS.flatMap((plan) => [plan.roles, plan.or].flatMap((r) => (r ? [{ plan, roles: r.map((x) => ROLES.indexOf(x)) }] : [])));
/** Les rôles que chaque matière peut tenir, calculés une fois par matière : l'atelier et le carnet les redemandent sans cesse. */
const known = new WeakMap<Matter, boolean[]>();
function talents(m: Matter, usesOf: (m: Matter) => Uses): boolean[] {
  let able = known.get(m);
  if (!able) {
    const uses = usesOf(m);
    known.set(m, (able = ROLES.map((r) => fits(r, m, uses))));
  }
  return able;
}

/** Reconnaît le plan suivi, quel que soit l'ordre des pièces, et le rôle que chacune y tient. */
export function castOf(parts: readonly Matter[], usesOf: (m: Matter) => Uses): { plan: Plan; seats: Role[] } | null {
  const n = parts.length, able = parts.map((m) => talents(m, usesOf)), seats: Role[] = [];
  const fill = (roles: readonly number[], k: number, left: number): boolean => {
    if (k === n) return true;
    for (let i = 0; i < n; i++) if (left & (1 << i) && able[i][roles[k]] && fill(roles, k + 1, left & ~(1 << i))) {
      seats[i] = ROLES[roles[k]];
      return true;
    }
    return false;
  };
  for (const { plan, roles } of RECIPES) if (roles.length === n && fill(roles, 0, (1 << n) - 1)) return { plan, seats };
  return null;
}
export const planOf = (parts: readonly Matter[], usesOf: (m: Matter) => Uses): Plan | null => castOf(parts, usesOf)?.plan ?? null;

/**
 * Réunit dans le sac de quoi refaire un plan déjà connu, ou null s'il manque une pièce.
 * Le plus simple d'abord : on ne démonte pas une hache quand un caillou suffit.
 */
export function gather(id: PlanId, stacks: readonly { matter: Matter; count: number }[], usesOf: (m: Matter) => Uses): Matter[] | null {
  const plan = PLANS.find((p) => p.id === id)!;
  const pieces = (m: Matter) => Object.values(m.content).reduce((a, b) => a + b, 0);
  const pool = stacks.map((s) => ({ m: s.matter, left: s.count, u: usesOf(s.matter), n: pieces(s.matter) })).sort((a, b) => a.n - b.n || a.m.props.instabilite - b.m.props.instabilite || b.left - a.left);
  const parts: Matter[] = [], most = plan.vast ? Infinity : 12;
  const fill = (roles: Role[], k: number, size: number): boolean => {
    // Un autre plan, plus exigeant, pourrait se reconnaître dans les mêmes pièces : on vérifie.
    if (k === roles.length) return planOf(parts, usesOf)?.id === id;
    for (const s of pool) {
      if (!s.left || size + s.n > most || !fits(roles[k], s.m, s.u)) continue;
      s.left--;
      parts.push(s.m);
      if (fill(roles, k + 1, size + s.n)) return true;
      parts.pop();
      s.left++;
    }
    return false;
  };
  return fill(plan.roles, 0, 0) || (plan.or && fill(plan.or, 0, 0)) ? parts : null;
}

/** Une recette en clair, rôle par rôle, et ce qui dans le sac peut le tenir. */
export function formula(roles: readonly Role[], owned: readonly Matter[], usesOf: (m: Matter) => Uses): { count: number; name: string; with: string[] }[] {
  return [...new Set(roles)].map((r) => {
    const count = roles.filter((x) => x === r).length;
    return { count, name: count > 1 ? ROLE_INFO[r].many : ROLE_INFO[r].name, with: owned.filter((m) => fits(r, m, usesOf(m))).map((m) => m.name) };
  });
}

/** De quoi mener une création à bout, si l'on a tout sous la main : les pièces, ou rien. Écarte d'abord les rôles que rien ne tient. */
export function handy(id: DiscoveryId, stacks: readonly { matter: Matter; count: number }[], usesOf: (m: Matter) => Uses): Matter[] | null {
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) return null;
  const owned = stacks.map((s) => ({ m: s.matter, u: usesOf(s.matter) }));
  return [plan.roles, plan.or].some((roles) => roles?.every((r) => owned.some(({ m, u }) => fits(r, m, u)))) ? gather(plan.id, stacks, usesOf) : null;
}

/** Ces pièces sont-elles le début d'un des plans donnés ? Il en manque au moins une. */
export function begins(parts: readonly Matter[], ids: ReadonlySet<DiscoveryId>, usesOf: (m: Matter) => Uses): boolean {
  const uses = parts.map(usesOf);
  const fill = (k: number, roles: Role[]): boolean =>
    k === parts.length ? roles.length > 0 : roles.some((r, i) => fits(r, parts[k], uses[k]) && fill(k + 1, roles.filter((_, j) => j !== i)));
  return parts.length > 0 && PLANS.some((p) => ids.has(p.id) && [p.roles, p.or].some((r) => r && fill(0, r)));
}

export interface Discovery {
  id: DiscoveryId;
  name: string;
  /** Il faut les connaître toutes pour que l'idée vienne. */
  after: DiscoveryId[];
  /** Pressentiment, tant que ce n'est pas trouvé. */
  hint: string;
  /** En y réfléchissant : pour un geste ou un lieu, qui n'a pas de plan d'où tirer l'idée. */
  aid?: string;
  /** Ce qu'on a compris, une fois trouvé. */
  note: string;
}

export const BRANCHES: { name: string; items: Discovery[] }[] = [
  {
    name: 'Tailler',
    items: [
      { id: 'eclat', name: 'Éclat', after: [], hint: 'Que se passe-t-il quand deux choses dures se rencontrent ?', note: 'Du dur contre du dur : une arête coupante.' },
      { id: 'couteau', name: 'Couteau', after: ['eclat'], hint: 'L’éclat entaille aussi la main. Il lui faudrait une prise souple.', note: 'Un éclat gainé d’un lien. Il dépouille le gibier.' },
      { id: 'hache', name: 'Hache', after: ['eclat'], hint: 'Au bout d’un bras de levier bien lié, l’éclat mordrait le bois.', note: 'Une lame au bout d’une perche. Les arbres cèdent vite.' },
      { id: 'fil', name: 'Le fil', after: ['hache'], hint: 'À force de mordre, l’arête s’arrondit. Ce qui l’a faite saurait la refaire.', aid: 'Un tranchant émoussé en main, face à un rocher : quelques passes, et le fil revient. Un établi le fait aussi, sans rien manger de la lame.', note: 'La roche rend le fil, mais amincit la lame. Le grain d’un établi est plus doux, et le métal tient bien plus longtemps que la pierre.' },
      { id: 'masse', name: 'Masse', after: ['corde'], hint: 'Lourd au bout d’un manche, solidement attaché.', note: 'Du lourd au bout d’une perche. Elle assomme et brise.' },
      { id: 'panier', name: 'Panier', after: ['corde'], hint: 'Deux mains ne suffisent pas. Des brins croisés sur un arceau en feraient une troisième.', note: 'Une perche courbée, trois liens. Dans le sac, il offre deux places de plus à la ceinture, et l’on ramasse d’un geste tout ce qui se ressemble alentour.' },
    ],
  },
  {
    name: 'Chasser',
    items: [
      { id: 'lance', name: 'Lance', after: ['eclat', 'corde'], hint: 'Pour toucher ce qui fuit, il faut un éclat au bout d’une longue portée.', note: 'Une lame, deux perches bout à bout. Elle se jette et se reprend.' },
      { id: 'depouille', name: 'Dépouille', after: ['couteau'], hint: 'Un gibier, une lame dans le sac : rien ne se perd.', aid: 'Une bête à fourrure, chassée avec une lame dans le sac. Les crabes et les oiseaux n’ont pas de peau à donner.', note: 'Avec une lame, le gibier donne aussi sa peau et ses os.' },
      { id: 'cuisson', name: 'Cuisson', after: ['feu'], hint: 'La chair crue pèse sur l’estomac. Et près des flammes ?', aid: 'Tiens ce qui se mange en main, devant un feu allumé.', note: 'Cuit, ce qui vivait nourrit bien mieux et s’apaise.' },
      { id: 'hamecon', name: 'Hameçon', after: ['eclat'], hint: 'Une arête coupante peut courber une pointe dans ce qui est rigide.', note: 'Une lame, une tige rigide : une pointe qui retient.' },
      { id: 'canne', name: 'Canne à pêche', after: ['hamecon', 'corde'], hint: 'La pointe est prête. Il faut la porter loin, au bout d’un fil.', note: 'Un hameçon au bout d’une perche. Face à l’eau, lance et regarde le bouchon. Une perche souple pardonne davantage.' },
      { id: 'peche', name: 'Pêche', after: ['canne'], hint: 'Le bouchon frémit, puis plonge. Pas avant.', aid: 'Face à l’eau profonde, lance. Attends que le bouchon s’enfonce tout à fait, puis ferre. Tiens appuyé pour ramener ; quand il fuit, relâche.', note: 'On ferre au milieu de la plongée. Quand il se repose, on tire ; quand il fuit, on le laisse courir : trop tendu, le fil casse, trop mou, il se décroche. Chaque eau, chaque heure, chaque saison a ses poissons : le bestiaire s’en souvient.' },
    ],
  },
  {
    name: 'S’abriter',
    items: [
      { id: 'feu', name: 'Feu', after: [], hint: 'Quelque chose qui brûle, et de quoi faire jaillir une étincelle.', aid: 'Garde deux pièces dures dans le sac, prends en main ce qui brûle bien, et utilise-le au sec, loin de l’eau.', note: 'Un combustible en main, deux choses dures dans le sac.' },
      { id: 'torche', name: 'Torche', after: ['feu'], hint: 'Certains pins pleurent une matière qui brûle longtemps.', note: 'Une perche enduite de poix. Elle réchauffe et allume sans étincelle.' },
      { id: 'foyer', name: 'Foyer', after: ['feu'], hint: 'Le vent dévore les flammes. De la pierre jointoyée les protégerait.', note: 'Deux pierres et de la terre. Le feu y dure trois fois plus.' },
      { id: 'manteau', name: 'Manteau', after: ['corde'], hint: 'Deux épaisseurs cousues garderaient la chaleur.', note: 'Deux nappes, un lien. Porté dans le sac, il retient la chaleur.' },
      { id: 'bottes', name: 'Bottes', after: ['manteau'], hint: 'Le froid monte aussi par le sol. Deux enveloppes, chacune serrée à la cheville.', note: 'Deux nappes, deux liens. Dans le sac, elles suffisent : l’eau et le froid des brumes ne mordent presque plus.' },
      { id: 'fanal', name: 'Lanterne', after: ['torche', 'claie'], hint: 'La pluie mange la torche. Une petite cage, tendue de quelque chose de mince, garderait la flamme au sec.', note: 'Une claie roulée, une nappe, de la poix. La pluie n’y peut rien ; elle brûle longtemps et reprend de la poix dans le sac.' },
    ],
  },
  {
    name: 'Bâtir',
    items: [
      { id: 'toit', name: 'Toit', after: ['corde'], hint: 'Quelque chose de large, tendu sur une perche, arrêterait la pluie.', note: 'Une nappe tendue sur une perche. Il lui faut un appui.' },
      { id: 'roche', name: 'Abri sous roche', after: ['toit'], hint: 'Un toit n’a pas besoin de murs s’il trouve où s’appuyer. L’île ne manque pas de rochers.', aid: 'Tiens un toit en main, face à un rocher plus haut que toi.', note: 'Un toit adossé au rocher : le plus simple des abris. On y dort, et on s’y réveille.' },
      { id: 'abri', name: 'Tente', after: ['toit'], hint: 'Une perche de plus, et le toit tiendrait debout tout seul.', note: 'Elle se pose n’importe où. On y dort, et on s’y réveille.' },
      { id: 'litiere', name: 'Litière', after: ['roche'], hint: 'Le sol boit la chaleur de celui qui y dort. Deux épaisseurs l’en sépareraient.', note: 'À étendre sous un abri : on y dort mieux.' },
      { id: 'toitepais', name: 'Toit épais', after: ['toit'], hint: 'Un toit laisse encore passer des gouttes. Et avec une couche de plus ?', note: 'Un toit doublé. Il remplace le premier sur un abri déjà bâti.' },
      { id: 'toitetanche', name: 'Toit étanche', after: ['toitepais', 'torche'], hint: 'Ce qui nourrit la torche colle aussi. Il boucherait les derniers trous.', note: 'Un toit épais enduit de poix. Plus une goutte.' },
      { id: 'claie', name: 'Claie', after: ['corde'], hint: 'Des perches croisées, liées aux nœuds : cela ferait un panneau.', note: 'Un panneau tressé. Seule, elle coupe le vent sur le côté d’un abri.' },
      { id: 'torchis', name: 'Torchis', after: ['claie'], hint: 'La terre se fend en séchant. Il lui faudrait de quoi la retenir.', note: 'De la terre armée d’une nappe effilochée. Elle garnit les murs.' },
      { id: 'mur', name: 'Mur de torchis', after: ['torchis'], hint: 'Le panneau est plein de trous, la terre ne tient pas debout. Et ensemble ?', note: 'Une claie garnie de torchis : le froid reste dehors.' },
      { id: 'moellon', name: 'Mur de pierre', after: ['mur', 'foyer'], hint: 'La terre armée tient une claie. Entre deux pierres, elle tiendrait bien plus lourd.', note: 'Deux pierres jointoyées de torchis. Rien ne passe au travers, et cela porte tous les étages qu’on veut.' },
      { id: 'batir', name: 'Construction', after: ['claie'], hint: 'Un panneau tient aussi bien à plat que debout. Et un second s’accrocherait au premier.', aid: 'Tiens une claie, un mur ou des planches loin de tout abri, puis pose. La forme se change, la pièce se tourne ; la suivante s’accroche d’elle-même.', note: 'Plancher, mur, fenêtre, clôture, escalier, table : une même pièce sait tout devenir. Ce que tu poses se reprend.' },
      { id: 'etage', name: 'Étage', after: ['batir'], hint: 'Un plancher repose sur la terre. Il reposerait aussi bien sur des murs.', aid: 'Une claie en main, choisis l’escalier, puis le plancher, et lève les yeux au-dessus des murs.', note: 'Un plancher au-dessus de ta tête. Il n’y a pas de raison de s’arrêter là.' },
      { id: 'logis', name: 'Logis', after: ['batir', 'toit'], hint: 'Des murs tout autour, un toit d’un bord à l’autre : ce serait chez toi, à ta façon.', aid: 'Ferme chaque bord d’une construction, sans oublier une porte, et couvre chaque case d’un toit ou d’un plancher.', note: 'Clos et couvert, comme tu l’as voulu. Le froid reste dehors ; une litière, et l’on y dort.' },
      { id: 'ossature', name: 'Ossature', after: ['claie', 'toit'], hint: 'Deux panneaux dressés face à face, bien attachés, porteraient bien plus qu’une toile.', note: 'Le squelette d’une cabane. Il attend un toit et trois murs.' },
      { id: 'cabane', name: 'Cabane', after: ['ossature'], hint: 'L’ossature est debout. Il reste à la couvrir et à la fermer.', aid: 'Sur l’ossature, pose un toit, puis un mur sur trois côtés : regarde le côté à garnir.', note: 'Un toit et trois murs. Une vraie maison, ou presque.' },
      { id: 'porte', name: 'Porte', after: ['cabane'], hint: 'Trois côtés tiennent, mais la nuit entre encore par-devant.', note: 'Une claie doublée, pendue à un montant. Fermée, elle garde la chaleur dans la cabane.' },
      { id: 'coffre', name: 'Coffre', after: ['claie', 'toit'], hint: 'Le sac déborde. Des panneaux repliés et doublés garderaient le reste au sec.', note: 'Des claies doublées d’une nappe. Ouvert, le carnet y puise aussi ses pièces.' },
    ],
  },
  {
    name: 'Prendre la mer',
    items: [
      { id: 'corde', name: 'Corde', after: [], hint: 'Un brin casse. Deux brins tordus ensemble ?', note: 'Deux liens tressés : plus solides qu’un seul.' },
      { id: 'flotteur', name: 'Flotteur', after: ['corde'], hint: 'Un tronc roule sous le pied. Trois, serrés ensemble, non.', note: 'Trois perches et un lien. Trois flotteurs portent un homme.' },
      { id: 'radeau', name: 'Radeau', after: ['flotteur'], hint: 'Au bord de l’eau : des flotteurs, et de quoi les tenir entre eux.', aid: 'Tiens un flotteur face à la mer. Il en faut trois, puis deux liens.', note: 'Trois flotteurs reliés par deux liens.' },
      { id: 'voile', name: 'Voile', after: ['flotteur'], hint: 'Le vent du large pousse tout ce qui lui résiste.', note: 'Deux nappes, une vergue, un lien. Ajoutée au radeau, elle le lance.' },
      { id: 'rame', name: 'Rame', after: ['radeau', 'claie'], hint: 'Les mains brassent peu d’eau. Un panneau au bout d’un bras de levier en prendrait davantage.', note: 'Une claie au bout d’une perche. Tenue à bord, elle ajoute ta force à celle du vent.' },
      { id: 'epave', name: 'L’épave', after: ['radeau'], hint: 'Elle attend au large.', aid: 'Monte sur le radeau et va jusqu’à la coque.', note: 'De la toile et du cuivre flottent contre sa coque.' },
      { id: 'bord', name: 'À bord', after: ['epave'], hint: 'Du côté où elle penche, un filet pend jusqu’à l’eau.', aid: 'Amène le radeau contre le côté le plus bas de la coque : le filet s’y grimpe.', note: 'Le pont tient encore. Tout n’a pas été emporté.' },
      { id: 'gouvernail', name: 'Gouvernail', after: ['voile', 'rame'], hint: 'Le vent pousse, mais il choisit la route. Une rame plus longue, fixée à la poupe, déciderait à sa place.', note: 'Une claie au bout de deux perches. Fixé au radeau, il tient le cap jusque dans la barre.' },
      { id: 'large', name: 'Le large', after: ['gouvernail', 'cap'], hint: 'Le cap est connu, le radeau obéit. Reste à choisir son jour, et à remplir le sac pour la route.', aid: 'Un gouvernail et une voile sur le radeau, un ciel calme, de quoi manger, un sac pas trop lourd. Puis droit sur le couchant.', note: 'La barre s’est ouverte. Tu sais maintenant que l’île se quitte.' },
      { id: 'membrure', name: 'Membrure', after: ['radeau', 'gouvernail'], hint: 'Le radeau pousse l’eau devant lui. Une coque la fendrait ; il lui faut d’abord des côtes et une échine.', note: 'Deux perches ployées, deux liens. La carcasse d’une coque ; reste à l’habiller.' },
      { id: 'pirogue', name: 'Pirogue', after: ['membrure'], hint: 'Sur des côtes, on tend une peau. Et ce qui colle ferme les coutures.', note: 'Une membrure, deux nappes, de la poix. Au bord de l’eau, elle remplace le radeau et garde sa voile et son gouvernail. Seule, elle roule.' },
      { id: 'bras', name: 'Le bras de mer', after: ['pirogue'], hint: 'Si fine, elle se coucherait à la première lame. Il lui faudrait un bras posé sur l’eau.', aid: 'Un seul flotteur suffit, creux de préférence, tenu près de la pirogue ; puis un lien.', note: 'Le flotteur court à côté, et la coque ne roule plus. Deux jours de mer au lieu de trois.' },
      { id: 'double', name: 'Pirogue double', after: ['bras'], hint: 'Le flotteur ne porte rien, il suit. Et si c’était une autre pirogue ?', note: 'Deux pirogues, une claie pour plancher, un lien. Elle ne roule pas, porte presque deux fois plus, et tend une voile plus haute.' },
      { id: 'bordage', name: 'Bordage', after: ['pirogue', 'metal'], hint: 'La peau s’use au sel. Du bois plat tiendrait des années, si quelque chose de dur le clouait.', note: 'Deux perches fendues, un peu de métal en clous. De quoi border une coque.' },
      { id: 'voilier', name: 'Voilier', after: ['bordage'], hint: 'Des côtes, des bordages des deux côtés, et de quoi fermer les joints.', note: 'Une membrure, deux bordages, de la poix. Il porte deux voiles, remonte le vent, et l’autre île n’est plus qu’à un jour.' },
      { id: 'goelette', name: 'Goélette', after: ['voilier', 'forge'], hint: 'Un seul mât, une seule échine. Mets deux carcasses bout à bout, et couvre-les.', note: 'Deux membrures, deux bordages. Deux mâts, trois voiles, et de la place pour tout un village. À sa proue, une parure ; à son mât, une lampe close : on la reconnaît de loin.' },
    ],
  },
  {
    name: 'L’autre terre',
    items: [
      { id: 'terre', name: 'La grande île', after: ['large'], hint: 'Une fumée, à l’horizon. Une fumée ne s’allume pas toute seule.', aid: 'Elle est au bout des trois jours de mer, droit sur le couchant.', note: 'Un lagon, une rivière, une montagne éteinte. L’île à l’épave est à trois jours, droit sur le levant.' },
      { id: 'horizon', name: 'D’autres terres', after: ['terre'], hint: 'Au soir, des oiseaux passent au-dessus de la grande île et filent vers le couchant. Ils se posent bien quelque part.', aid: 'Sur la grande île, prends la mer comme au premier départ, mais sors par le couchant. Choisis le signe qui te plaît : l’autre attendra.', note: 'Une île de plus, et personne pour la nommer. Plus loin au couchant, il y en a encore. Le levant ramène toujours à la grande île.' },
      { id: 'endemique', name: 'Nulle part ailleurs', after: ['horizon'], hint: 'Autre terre, autres pluies. Ce qui pousse ici ressemble à ce que tu connais, sans l’être tout à fait.', aid: 'Sur une île lointaine, regarde le nom de ce que tu ramasses : certaines choses n’existent que là. Une plante vivante se ressème chez toi.', note: 'Presque la même, et pourtant non. Chaque île a la sienne ; ce qui vit se ressème ailleurs.' },
      { id: 'vestige', name: 'Avant toi', after: ['horizon'], hint: 'Si tu es venu jusqu’ici, d’autres ont pu le faire.', aid: 'Chaque île lointaine garde la trace de quelqu’un, le plus souvent loin de la plage. Cherche ce qui est trop droit pour être naturel.', note: 'Quelqu’un a vécu là, puis il est reparti.' },
      { id: 'ailleurs', name: 'Une fumée ailleurs', after: ['horizon'], hint: 'Une île que l’on a quittée ne reste pas forcément vide. D’autres suivent les mêmes oiseaux.', aid: 'Laisse passer quelques jours, puis regarde vers le couchant au moment de prendre la mer : si une fumée monte d’une terre que tu connais, retournes-y. Donne avant de demander : on te rendra ce que l’on a de meilleur.', note: 'Tu as trouvé cette plage le premier, et quelqu’un y a mis une porte. Rien n’est à toi ici ; tout est ouvert, pourtant. Ce que tu donnes revient, autrement.' },
      { id: 'visite', name: 'Une voile chez toi', after: ['ailleurs', 'village'], hint: 'Tu es allé chez eux. La mer se traverse dans les deux sens.', aid: 'Quand une île que tu as trouvée se peuple, ses gens prennent la mer à leur tour. Il leur faut un grenier où quelqu’un vit, sur la grande île, et une plage ouverte sur le large. Mains vides, salue qui débarque : il montre ce qui manque chez lui.', note: 'Une pirogue sur le sable, et une voile que tu reconnaîtras. Ce que tu leur donnes, leur île s’en ressent : retournes-y voir.' },
      { id: 'archipel', name: 'L’archipel', after: ['horizon'], hint: 'Une terre en cache une autre. Combien y en a-t-il ?', aid: 'Pose le pied sur trois îles lointaines. Au couchant de chacune, il y en a toujours une de plus.', note: 'Tu en connais trois, et tu en devines d’autres. Ce ne sont plus des îles perdues : c’est un pays, avec de l’eau au milieu.' },
      { id: 'braises', name: 'Le foyer tiède', after: ['terre'], hint: 'La fumée monte de la plaine, de l’autre côté de la rivière. En amont, l’eau est basse.', aid: 'Dos au lagon, la plaine est à droite, de l’autre côté de la rivière. Remonte l’eau jusqu’au gué.', note: 'Les braises vivent encore, le poisson sèche. Ils t’ont vu venir, et ils ont préféré regarder de loin.' },
      { id: 'muet', name: 'Le troc muet', after: ['braises'], hint: 'Une pierre plate, près du foyer, et rien dessus. On dirait qu’elle attend.', aid: 'Pose quelque chose sur la pierre plate, puis éloigne-toi d’une dizaine de pas, sans courir, et attends.', note: 'Tu as posé, tu t’es écarté. On a pris, et laissé autre chose à la place. Personne n’a rien dit.' },
      { id: 'rencontre', name: 'Face à face', after: ['muet'], hint: 'Il vient quand tu t’éloignes. Un jour, peut-être, il ne repartira pas.', aid: 'Laisse encore de quoi sur la pierre plate. Ne cours pas vers eux, ne lance rien.', note: 'Ils sont trois. Ils ont levé la main, paume ouverte, et ils ont attendu.' },
      { id: 'echange', name: 'De la main à la main', after: ['rencontre'], hint: 'Leurs mains dessinent dans l’air ce qui leur manque.', aid: 'Mains vides, salue l’un d’eux et regarde son geste. Puis tends-lui ce qui y répond.', note: 'Pas un mot, et pourtant le compte y est. Chacun manque de ce que l’autre sait trouver.' },
      { id: 'natte', name: 'La natte de passage', after: ['muet'], hint: 'Certains jours, une pirogue mouille au large sans accoster. Elle ne vient pas pour rien.', aid: 'Quand une pirogue est à l’ancre, longe la plage : une natte y est déroulée, avec trois choses dessus. Regarde celle qui te plaît, et propose en échange ce que tu tiens. Le travail des mains vaut plus que la matière.', note: 'Tu as posé, tu as pris. Au large, quelqu’un a hoché la tête. Il reviendra avec autre chose.' },
      { id: 'amitie', name: 'Une place au feu', after: ['echange'], hint: 'Ils te regardent encore du coin de l’œil. Cela se gagne à force.', aid: 'Échange encore, avec chacun des trois. Ce qui est beau et ne sert à rien les touche davantage.', note: 'L’ancienne a montré le cap, au bout de la plaine, puis sa poitrine, puis le ciel. Les pierres dressées ne sont pas mortes.' },
      { id: 'cratere', name: 'La montagne éteinte', after: ['terre'], hint: 'Une ancienne coulée ouvre le flanc de la montagne. On doit pouvoir la remonter.', aid: 'Dos au lagon, la montagne est devant toi, à gauche. Cherche l’ouverture dans sa pente, du côté de la rivière.', note: 'Le feu est parti depuis longtemps. Il a laissé du verre noir, plus tranchant que tout ce que tu connais.' },
      { id: 'pierres', name: 'Les pierres dressées', after: ['terre'], hint: 'Au bout de la plaine, sur le cap, quelque chose se dresse qui n’est pas un arbre.', aid: 'Du foyer, traverse la plaine en tournant le dos au lagon : le cap est tout au bout.', note: 'Quelqu’un a taillé ces pierres, il y a longtemps. Ce qui y est gravé bat au même rythme que l’algue.' },
      { id: 'balancier', name: 'Flotteur creux', after: ['terre'], hint: 'Au bord de l’eau poussent des tiges creuses. Le bois flotte ; elles, elles refusent de couler.', note: 'Trois tiges creuses et un lien. Tiens-le en main près du radeau : ajouté, ou à la place d’un flotteur de bois, il porte presque deux fois plus et file mieux.' },
      { id: 'salaison', name: 'Salaison', after: ['terre'], hint: 'La mer se retire des vasières et laisse une croûte blanche. Elle dessèche les lèvres. Et la chair ?', note: 'Deux vivres et du sel : trois portions, faites pour la mer.' },
      { id: 'nasse', name: 'Nasse', after: ['braises'], hint: 'Près du foyer, deux panneaux roulés l’un dans l’autre sur une tige creuse. L’entrée est large, la sortie introuvable.', note: 'Deux claies, une tige creuse. Posée en eau basse, elle pêche sans toi.' },
      { id: 'parure', name: 'Parure', after: ['braises'], hint: 'Un fil est resté près du foyer, avec deux éclats clairs, percés. Ils ne servent à rien. On y tenait pourtant.', note: 'Deux perles, un lien. Belle, et bonne à rien. Sauf, peut-être, à être offerte.' },
      { id: 'coupecoupe', name: 'Coupe-coupe', after: ['cratere'], hint: 'Un seul éclat noir se brise. Deux, sertis côte à côte le long d’un manche, feraient un long tranchant.', note: 'Deux verres noirs, un manche, un lien. Aucun arbre ne lui résiste longtemps.' },
    ],
  },
  {
    name: 'Ce que l’île amène',
    items: [
      { id: 'echouage', name: 'L’échouage', after: ['corde'], hint: 'Le gros temps brise ce qui flotte, au large. Les morceaux vont bien quelque part.', aid: 'Quand la tempête s’éloigne, longe la plage : ce que la mer y pousse se fouille. Elle le reprend au bout de deux jours.', note: 'La mer rend, après chaque gros temps. Jamais tout à fait la même chose.' },
      { id: 'longuevue', name: 'Longue-vue', after: ['echouage'], hint: 'Un rond de verre grossit le grain du sable. Deux, l’un derrière l’autre au bout d’un étui, rapprocheraient le large.', note: 'Deux verres polis, une nappe roulée, un lien. En main, elle montre de près ce qui est loin.' },
      { id: 'maree', name: 'La grande marée', after: ['feu'], hint: 'Certains jours, le bruit du ressac s’éloigne.', aid: 'Quand la mer se retire, descends sur le sable découvert : il y reste des coquillages. Un grondement annonce qu’elle revient.', note: 'Pendant quelques minutes, le fond de la mer est un pays où l’on marche.' },
      { id: 'pelle', name: 'Pelle', after: ['maree'], hint: 'Le sable découvert est bosselé par endroits. Les mains n’y suffisent pas : il faudrait du dur, et un long manche.', note: 'Une pièce dure, deux perches, un lien. Elle déterre ce que le sable cache quand la mer s’est retirée.' },
      { id: 'banc', name: 'Le banc', after: ['canne'], hint: 'Les oiseaux de mer savent avant toi où est le poisson.', aid: 'Quand ils tournent au-dessus de l’eau, toujours au même endroit, va sur la rive en face et lance ta ligne.', note: 'L’eau bout de poissons, et cela mord presque aussitôt. Cela ne dure pas.' },
      { id: 'fumoir', name: 'Fumoir', after: ['banc', 'toit', 'claie'], hint: 'Trop de prises d’un coup, et rien ne se garde. La fumée sèche tout, si elle reste sous un couvert.', note: 'Une claie sous un toit, un feu dessous. Ce qu’on y pend pèse moitié moins et nourrit davantage : de quoi prendre la mer.' },
      { id: 'etoiles', name: 'La pierre tombée', after: ['feu'], hint: 'Certaines nuits claires, le ciel laisse échapper des choses.', aid: 'Une nuit où des lueurs filent dans le ciel, guette celle qui descend tout droit. Là où elle touche, il reste une clarté jusqu’au lendemain.', note: 'Elle est lourde, froide, et vibre dans la paume. Rien, sur l’île, ne lui ressemble.' },
    ],
  },
  {
    name: 'Le feu et la terre',
    items: [
      { id: 'four', name: 'Four', after: ['foyer', 'terre'], hint: 'Un foyer perd sa chaleur par le haut. Une voûte de terre la retiendrait : ce serait une tout autre chaleur.', note: 'Deux pièces dures, deux terres. Allume un feu dedans : ce qu’on y met n’en ressort pas pareil.' },
      { id: 'potcru', name: 'Pot cru', after: ['foyer', 'terre'], hint: 'La terre garde la marque des doigts. De la terre sur de la terre, et ce serait un creux.', note: 'Deux terres montées ensemble. Cru, il fondrait à la première pluie : il lui faut un four.' },
      { id: 'pot', name: 'Terre cuite', after: ['four', 'potcru'], hint: 'La voûte est chaude, le pot est mou. Ils sont faits l’un pour l’autre.', aid: 'Allume un feu dans le four. Tiens la pièce crue devant, puis laisse-lui le temps d’une fournée.', note: 'Elle sonne clair sous l’ongle. Un pot cuit porte l’eau, et un simple bloc de terre devient brique.' },
      { id: 'metal', name: 'Le métal', after: ['four', 'cratere'], hint: 'Sur les flancs de la montagne, des pierres pleurent vert. Un feu ouvert ne leur fait rien.', aid: 'Ramasse une pierre verte sur les pentes de la montagne éteinte, et mets-la dans un four allumé.', note: 'La pierre a sué, puis coulé. Ce qui en reste est dur, et plie sans rompre.' },
      { id: 'moulecru', name: 'Moule cru', after: ['pot'], hint: 'La terre fraîche garde la forme de ce qu’on y presse. Même celle d’un tranchant.', note: 'Une lame pressée dans la terre. Au four, il durcit et rend la lame.' },
      { id: 'coulee', name: 'Moule garni', after: ['moulecru', 'metal'], hint: 'Fondu, le métal prend la forme de ce qui le retient. Il en faudrait deux morceaux.', note: 'Un moule cuit, deux métaux. Remis au four, le métal fera le reste.' },
      { id: 'fonte', name: 'Lame de métal', after: ['coulee'], hint: 'Le moule est plein. Il lui manque la chaleur.', aid: 'Mets le moule garni dans un four allumé, puis attends la fin de la fournée.', note: 'Elle se tord plutôt que d’éclater. Le moule, lui, est prêt pour la suivante.' },
      { id: 'cognee', name: 'Cognée', after: ['fonte'], hint: 'Un tranchant qui ne s’ébrèche pas mérite un bras de levier.', note: 'Une lame de métal, une perche, un lien. Chaque coup fait tomber deux branches.' },
      { id: 'pic', name: 'Pic', after: ['fonte'], hint: 'La roche use la pierre, et ne cède pas. Deux lames de métal opposées, au bout d’un manche, y entreraient comme un coin.', note: 'Deux lames de métal, une perche, un lien. Il ouvre ce que la roche garde pour elle.' },
      { id: 'filon', name: 'Le filon', after: ['metal'], hint: 'Par endroits, la roche affleure et quelque chose y brille, en travers.', aid: 'Cherche un rocher rayé d’une veine de couleur ; il scintille de loin. Un pic l’entame, une masse à peine. Une fois vide, une autre veine s’ouvre ailleurs.', note: 'Verte, grise ou rouge : chaque veine a sa pierre, et aucune n’est jamais au même endroit deux fois.' },
      { id: 'alliage', name: 'Le bronze', after: ['fonte'], hint: 'Un métal seul plie. Et deux, qui n’ont pas les mêmes défauts, dans le même moule ?', aid: 'Il existe un métal gris, si tendre que l’ongle le marque : il coule d’une pierre très lourde, ou vient de loin. Marie-le, dans un moule, à celui de la pierre verte.', note: 'Aucun des deux ne valait grand-chose. Ensemble, ils sonnent. Tout dépend de qui l’on marie : essaie d’autres mariages.' },
      { id: 'soufflet', name: 'Soufflet', after: ['fonte'], hint: 'Quand on souffle sur la braise, elle blanchit. Deux poumons souples, serrés entre des lattes, souffleraient sans se fatiguer.', note: 'Deux nappes, une claie. Fixé à un four, il l’attise : certaines pierres ne cèdent qu’à cette chaleur-là.' },
      { id: 'forge', name: 'Le fer', after: ['soufflet', 'filon'], hint: 'La pierre rouge sort du four comme elle y est entrée. Il lui faudrait un feu qui respire.', aid: 'Fixe un soufflet à un four, allume-le, et mets-y une pierre rouge. Pour l’arracher au filon, il faut un pic d’un métal plus dur que le cuivre.', note: 'Une éponge noire, pleine de scories. Une fois coulée, rien sur l’île ne lui résiste longtemps.' },
      { id: 'tombe', name: 'Le métal tombé', after: ['forge', 'etoiles'], hint: 'La pierre du ciel est trop lourde pour une pierre.', aid: 'Mets une pierre tombée dans un four attisé par un soufflet.', note: 'Il a coulé en silence, et il vibre encore, même froid. Les autres métaux changent quand on les marie à lui.' },
    ],
  },
  {
    name: 'Cultiver',
    items: [
      { id: 'houe', name: 'Houe', after: ['hache', 'terre'], hint: 'La plaine est grasse, et l’herbe y cache la terre. Deux lames de travers, au bout d’un manche, l’ouvriraient.', note: 'Deux lames, une perche, un lien. Elle retourne la terre, loin du sable.' },
      { id: 'parcelle', name: 'Semis', after: ['houe'], hint: 'Une terre ouverte attend quelque chose. Ce qui vit encore ne demande qu’à continuer.', aid: 'La houe en main, trois coups dans un sol plat, à l’écart de la plage. Puis tiens devant une racine, des baies ou un brin vivant.', note: 'Une racine, des baies, un brin : ce qui vit encore pousse. La terre claire a soif ; la pluie ou un pot d’eau la font travailler deux fois plus vite.' },
      { id: 'eau', name: 'Eau douce', after: ['pot'], hint: 'La mer est partout, et rien n’y pousse. L’autre eau descend de la montagne, ou tombe du ciel.', aid: 'Le pot en main, tourne-toi vers la rivière ou vers la source. Loin d’elles, attends l’averse, à découvert.', note: 'Un pot plein : de quoi arroser, ou faire mijoter.' },
      { id: 'recolte', name: 'Récolte', after: ['parcelle'], hint: 'Cela pousse sans toi. Il faut seulement revenir.', aid: 'Laisse passer un jour ou deux. Arrosée, la terre va deux fois plus vite.', note: 'Trois pour une, au moins. Garde de quoi replanter.' },
      { id: 'faucille', name: 'Faucille', after: ['recolte'], hint: 'Cueillir pied à pied prend la journée. Deux tranchants l’un au bout de l’autre, bien liés, feraient un croissant.', note: 'Deux lames, un lien. D’un geste, elle récolte tout ce qui est mûr alentour, et couche les hautes herbes.' },
      { id: 'faux', name: 'Le grain', after: ['faucille'], hint: 'Les hautes herbes penchent la tête, comme si elle pesait.', aid: 'La faucille en main, tourne-toi vers une prairie haute et fauche. L’herbe repousse en un jour.', note: 'Une poignée de graines, sèches et bien vivantes. Elles se sèment, et elles doivent pouvoir se manger autrement.' },
      { id: 'pate', name: 'Pâte', after: ['faux', 'eau'], hint: 'Écrasées, deux poignées de graines boiraient toute l’eau d’un pot.', note: 'Deux grains, de l’eau douce. Elle colle aux doigts, et ne vaut rien crue.' },
      { id: 'pain', name: 'Pain', after: ['pate', 'four'], hint: 'La pâte colle, et le feu ouvert la brûle dehors sans la prendre dedans.', aid: 'Allume le four, tiens la pâte devant sa gueule, et laisse-lui le temps d’une fournée.', note: 'Trois portions, et il se garde. L’odeur porte loin : elle ferait venir du monde.' },
      { id: 'potage', name: 'Potage', after: ['eau', 'cuisson'], hint: 'De l’eau, deux choses qui se mangent, et un feu patient.', note: 'Froid, il nourrit. Réchauffé devant un feu, il nourrit double et chasse le froid. Le pot ressert.' },
    ],
  },
  {
    name: 'L’eau',
    items: [
      { id: 'source', name: 'Boire', after: [], hint: 'La gorge sèche avant que le ventre ne crie. Cette île est verte : l’eau vient bien de quelque part.', aid: 'Remonte de la plage vers le pied des pentes et écoute : une eau douce y coule. Sous l’averse, lever la tête suffit ; les baies trompent la soif.', note: 'Elle est froide, et elle n’a pas goût de sel. Tu sauras revenir.' },
      { id: 'outre', name: 'Outre', after: ['source'], hint: 'L’eau file entre les doigts. Une nappe refermée sur elle-même la tiendrait, si ses coutures ne fuyaient pas.', note: 'Une nappe, de la poix, un lien. Quatre gorgées à emporter loin de l’eau.' },
      { id: 'citerne', name: 'Citerne', after: ['source', 'abri'], hint: 'Chaque averse court à la mer. Une grande nappe creusée, rendue étanche et tenue en l’air, en garderait une part.', note: 'Une nappe, de la poix, deux perches. L’averse la remplit pour plus de deux jours ; un pot versé dedans la prolonge.' },
      { id: 'conduite', name: 'Conduite', after: ['citerne', 'parcelle'], hint: 'Certaines tiges sont vides à l’intérieur. Bout à bout, sur un appui, elles porteraient l’eau à ta place.', note: 'Deux tiges creuses, une perche. Elle part d’une eau en hauteur, ou du bout d’une autre, et ne sait que descendre.' },
      { id: 'irrigation', name: 'Champ irrigué', after: ['conduite'], hint: 'La terre boit, puis elle a soif de nouveau. Si l’eau ne s’arrêtait jamais ?', aid: 'Bâtis une citerne près de ton champ, pas plus bas que lui, puis pose les conduites l’une après l’autre jusqu’à passer tout près des parcelles.', note: 'La terre reste sombre, jour et nuit. Tu peux poser le pot.' },
      { id: 'roue', name: 'Roue à eau', after: ['conduite', 'terre'], hint: 'La rivière est en bas, le champ est en haut. Elle a pourtant de la force à revendre.', note: 'Deux claies, une perche, un lien. Le courant la tourne, et chaque godet monte l’eau à deux fois ta hauteur.' },
    ],
  },
  {
    name: 'Le troupeau',
    items: [
      { id: 'apprivoise', name: 'Une bête te suit', after: ['corde'], hint: 'Elles détalent quand tu cours. Et si tu ne courais pas, une chose bonne à la main ?', aid: 'Tiens une plante, baies ou brins, et marche vers une chèvre, un râle ou un lapin sans jamais courir. À portée de bras, tends-la, deux ou trois fois.', note: 'Elle marche dans tes pas. Elle s’arrêtera où tu l’emmèneras, s’il y a de quoi la garder.' },
      { id: 'enclos', name: 'Enclos', after: ['apprivoise', 'claie'], hint: 'Elle te suit, puis elle oublie. Trois panneaux en rond, bien attachés, l’aideraient à rester.', note: 'Trois claies, un lien. Fais-y entrer la bête qui te suit, et garnis l’auge.' },
      { id: 'betail', name: 'Le troupeau', after: ['enclos'], hint: 'Une bête seule tourne en rond. À deux, et l’auge pleine, il se passe autre chose.', aid: 'Amène dans l’enclos deux bêtes de la même sorte, garnis l’auge, et laisse passer quelques jours.', note: 'Un petit, encore humide, tient déjà debout. L’auge vide, elles ne donnent plus rien, mais elles t’attendent.' },
      { id: 'lait', name: 'Lait', after: ['enclos', 'pot'], hint: 'La chèvre se laisse approcher, à présent. Un creux de terre sous elle, et une main douce.', aid: 'Un pot en main, devant un enclos où une chèvre a mangé.', note: 'Tiède. Il nourrit et désaltère, et le pot ressert.' },
      { id: 'fromage', name: 'Fromage', after: ['lait', 'terre'], hint: 'Le lait tourne en un jour. Quelque chose qui dessèche et conserve le ferait prendre.', note: 'Du lait, un cristal. Trois portions qui se gardent : on en ferait des provisions de mer.' },
    ],
  },
  {
    name: 'Le village',
    items: [
      { id: 'grenier', name: 'Grenier', after: ['coffre', 'terre'], hint: 'Au sol, les vivres pourrissent et les rats s’invitent. Deux panneaux en l’air, sous un toit, régleraient les deux.', note: 'Une caisse sur pilotis, sous son toit. Tout village commence par là : autour, on peut bâtir pour d’autres que soi.' },
      { id: 'puits', name: 'Puits', after: ['eau', 'grenier'], hint: 'L’eau de la montagne court aussi sous la plaine. Il faudrait une margelle, et de quoi descendre un pot.', note: 'Deux pièces dures, une perche, un lien. L’eau douce est au pied de la porte.' },
      { id: 'ponton', name: 'Ponton', after: ['grenier'], hint: 'Depuis le bord, la ligne tombe toujours trop court. Des panneaux à plat, sur des perches plantées dans l’eau, y mèneraient à pied sec.', note: 'Deux claies, deux perches. On marche au-dessus de l’eau, et le poisson vient dessous.' },
      { id: 'atelier', name: 'Établi', after: ['grenier'], hint: 'On taille mieux debout qu’à genoux. Un panneau à bonne hauteur, et quelque chose de lourd pour cogner dessus.', note: 'Une claie sur deux perches, une pierre à frapper. Qui sait tailler le voit de loin.' },
      { id: 'reverbere', name: 'Lampe de chemin', after: ['fanal', 'grenier'], hint: 'La nuit, entre deux toits, on marche à tâtons. Une lanterne au bout d’une perche, et le chemin se verrait.', note: 'Une lanterne, une perche. Elle s’allume d’elle-même quand la nuit tombe.' },
      { id: 'bourg', name: 'Il fait bon vivre', after: ['village'], hint: 'On travaille mieux quand rien ne manque.', aid: 'Autour du grenier : de l’eau douce, un feu, une lampe, des vivres variés, des bêtes nourries, un champ irrigué. Quatre de ces choses suffisent pour que cela se sente.', note: 'On chante en travaillant. Tout ce que l’on fait ici va plus vite, et la réserve monte.' },
      { id: 'voisin', name: 'Quelqu’un', after: ['grenier'], hint: 'Un grenier plein pour une seule bouche. Quelqu’un, quelque part, doit bien avoir faim.', aid: 'Il faut quatre vivres par personne au grenier, un toit de plus que le tien à moins de cinquante pas, et de quoi s’occuper : un établi, un ponton ou un semis. Ceux qui connaissent le foyer attendent d’être tes amis.', note: 'Personne ne l’a appelé. Il a regardé le toit, le grenier, puis toi, et il a posé ses affaires.' },
      { id: 'village', name: 'Le village', after: ['voisin'], hint: 'Un feu, et plusieurs ombres autour. Il reste des places.', aid: 'Trois personnes peuvent venir, chacune pour une raison : l’eau sous un ponton, la terre ouverte, le bois sur un établi. Une cabane fermée loge deux dormeurs.', note: 'Le matin, des outils que tu ne tiens pas font du bruit. Quand tu pars, cela continue sans toi, un peu plus lentement.' },
      { id: 'maison', name: 'Des murs d’une autre main', after: ['voisin', 'atelier'], hint: 'On dort à l’étroit, et quelqu’un, ici, sait tailler.', aid: 'Quand les lits manquent, celui qui tient l’établi bâtit une cabane près du grenier, pièce après pièce. Laisse-lui du bois, des lianes et des fougères sur l’établi : elle montera plus vite.', note: 'Une carcasse un matin, un toit le lendemain, et bientôt une porte qui te regarde. Tu n’y as pas touché.' },
      { id: 'ouvrage', name: 'Tous ensemble', after: ['bourg'], hint: 'Certaines charpentes sont trop lourdes pour deux bras, ou même pour quatre.', aid: 'Quand rien d’important ne manque au village, il plante des piquets pour quelque chose de grand. Apporte ce que montrent les mains, puis tire sur la corde avec eux. Les piquets te gênent ? Arrache-les, mains vides, avant que rien ne soit posé : ils iront ailleurs.', note: 'Personne ne l’aurait dressé seul. Il y en aura un autre, et un autre encore.' },
      { id: 'famille', name: 'Un air de famille', after: ['foule', 'bourg'], hint: 'Ceux qui sont venus parlaient peut-être d’autres. On finit toujours par les suivre.', aid: 'Quand les six sont là et qu’il fait bon vivre, leurs proches arrivent à leur tour, tant qu’il y a où dormir et quatre vivres par bouche au grenier.', note: 'Le même front, un autre rire. Chacun connaît deux métiers, et ce qu’il fait des deux ne ressemble à rien d’autre.' },
      { id: 'traversee', name: 'Une voile qui revient', after: ['ouvrage', 'horizon'], hint: 'Quelqu’un, au village, regarde ta coque plus longtemps que les autres.', aid: 'Le passeur ne va que vers les îles où tu as posé le pied. Il lui faut un ponton, un feu en haut d’une tour pour retrouver la côte, et de quoi manger en route.', note: 'Il est parti sans un geste et rentré les bras chargés. Là-bas, des choses poussent qui n’ont pas de nom ici.' },
      { id: 'foule', name: 'On ne se compte plus', after: ['village', 'maison'], hint: 'Trois, c’est déjà un village. Au-delà des collines, d’autres ont vu la fumée.', aid: 'Trois autres peuvent venir : une pour un four, un pour un fumoir, une pour un enclos. À chacun une place où dormir, et quatre vivres par personne au grenier.', note: 'Des sentiers se sont tracés seuls entre les portes. Personne ne les a décidés.' },
    ],
  },
  {
    name: 'L’île qui change',
    items: [
      { id: 'eveil', name: 'Une pierre s’éveille', after: ['pierres'], hint: 'Au cercle, trois gravures battent plus fort que les autres. On dirait qu’elles attendent.', aid: 'Mains vides, pose la paume sur une pierre qui luit : elle dit ce qu’elle attend. Reviens-y avec quelque chose en main ; plus cela lui convient, plus sa gravure rougeoie.', note: 'Elle a pris ce que tu tendais, et l’île a bougé. Ce qu’on lui donne, elle le devient : la pierre, le feu, l’eau, le vivant ou le ciel.' },
      { id: 'age', name: 'Un autre âge', after: ['eveil'], hint: 'Une pierre brûle droit. Deux autres appellent encore.', aid: 'Comble les trois appels. Celui qui reste deux jours sans réponse change de lui-même : rien ne presse. Un assemblage convient aussi bien qu’une matière.', note: 'Le cercle s’est tu, et tout a changé de couleur. Demain, d’autres pierres appelleront, un peu plus difficiles. Il n’y a pas de dernière fois.' },
      { id: 'variete', name: 'Variété', after: ['recolte'], hint: 'Deux plantes voisines échangent quelque chose, les jours de vent.', aid: 'Ouvre deux parcelles à moins de cinq pas l’une de l’autre, et sème dans chacune une plante différente. À la récolte, regarde bien ce que tu tiens.', note: 'Elle tient des deux, et ne ressemble à aucune. Sème-la à côté d’une autre : ses enfants seront encore différents.' },
      { id: 'sauvage', name: 'Méconnaissable', after: ['age'], hint: 'Depuis que l’île a changé d’âge, certaines choses ne se ressemblent plus tout à fait.', aid: 'Parcours l’île et ramasse ce dont la teinte t’étonne.', note: 'La même forme, d’autres qualités. À chaque âge, l’île en invente de nouvelles.' },
    ],
  },
  {
    name: 'Se souvenir',
    items: [
      { id: 'page1', name: 'Page de l’habitacle', after: ['bord'], hint: 'Quelqu’un tenait un journal, près de la barre.', aid: 'Fouille à l’arrière du pont, près de la barre.', note: '« Six jours de brume. Le compas tourne sans s’arrêter. Le maître d’équipage dit que cela vient d’en dessous, de l’eau qui luit. »' },
      { id: 'page2', name: 'Page du charpentier', after: ['bord'], hint: 'Le charpentier rangeait tout dans son coffre.', aid: 'Fouille le coffre, sur le pont.', note: '« Le filet a remonté des algues qui battent comme un pouls. Liées au cuivre du doublage, elles ont chanté, et la coque entière a répondu. »' },
      { id: 'page3', name: 'Page sans signature', after: ['bord'], hint: 'Une barrique, vers la proue, sonne creux.', aid: 'Fouille la barrique, à l’avant du pont.', note: '« Ceux qui en ont mangé marchent plus légers. Hier, Yann a quitté le pont. Vers le haut. »' },
      { id: 'cap', name: 'Carte clouée au mât', after: ['bord'], hint: 'Quelque chose de clair est cloué à un mât, à mi-pont.', aid: 'Fouille au pied du mât, au milieu du pont.', note: '« Terre à trois jours, droit sur le couchant. Partout ailleurs, le courant ramène à l’île. J’avais le cap. Il me manquait un radeau qui le tienne. »' },
    ],
  },
];

const ALL = BRANCHES.flatMap((b) => b.items);

export const discovery = (id: DiscoveryId): Discovery => ALL.find((d) => d.id === id)!;

/** Trouvé, pressenti (les idées dont il dépend sont acquises) ou encore inconnu. */
export function insight(id: DiscoveryId, known: ReadonlySet<DiscoveryId>): 'trouve' | 'pressenti' | 'inconnu' {
  if (known.has(id)) return 'trouve';
  return discovery(id).after.every((a) => known.has(a)) ? 'pressenti' : 'inconnu';
}

/** Une pièce à laquelle on pense : ce qu'il en faut, ce qu'on y cherche, et où, s'il n'y en a pas dans le sac. */
export interface Thought { role: Role; count: number; name: string; sense: string; where: string | null }

/**
 * Réfléchir à un pressentiment : à chaque pas, une pièce de plus se précise, jamais une matière.
 * `left` : pièces encore dans l'ombre ; `aid` : le geste ou le lieu, quand il n'y a rien à assembler.
 */
export function ponder(id: DiscoveryId, steps: number, owned: readonly Matter[], usesOf: (m: Matter) => Uses): { thoughts: Thought[]; left: number; aid: string | null } {
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) return { thoughts: [], left: 0, aid: steps > 0 ? discovery(id).aid ?? null : null };
  const kinds = [...new Set(plan.roles)], seen = kinds.slice(0, steps);
  const thoughts = seen.map((r) => {
    const count = plan.roles.filter((x) => x === r).length, info = ROLE_INFO[r];
    return { role: r, count, name: count > 1 ? info.many : info.name, sense: info.sense, where: owned.some((m) => fits(r, m, usesOf(m))) ? null : info.where };
  });
  return { thoughts, left: plan.roles.length - thoughts.reduce((n, t) => n + t.count, 0), aid: null };
}
