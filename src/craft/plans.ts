import type { Matter, Use } from './matter';

/**
 * Arbre des créations. RÈGLE D'OR, comme pour assemble.ts : aucune matière n'est nommée ici.
 * Un plan décrit des rôles (un manche, une lame, un lien…) et un rôle se lit dans les propriétés :
 * toute matière qui convient fait l'affaire, y compris un objet déjà fabriqué.
 */
export const ROLES = ['lame', 'dur', 'manche', 'lien', 'nappe', 'poix', 'terre', 'flotteur', 'crochet'] as const;
export type Role = (typeof ROLES)[number];

type Uses = Record<Use, number>;

const FITS: Record<Role, (m: Matter, u: Uses) => boolean> = {
  lame: (m, u) => u.trancher >= 0.4 && m.props.durete >= 0.6 && m.plan !== 'hamecon',
  dur: (m, u) => m.props.durete >= 0.65 && u.trancher < 0.4,
  // Rigide sans être cassant : ce qui fait levier.
  manche: (m) => m.props.durete >= 0.35 && m.props.durete < 0.65 && m.props.souplesse < 0.35 && !m.plan,
  lien: (m, u) => u.lier >= 0.5 && !isSheet(m),
  nappe: (m) => isSheet(m),
  poix: (m) => m.props.inflammabilite >= 0.9 && m.props.durete < 0.35,
  terre: (m) => m.props.inflammabilite < 0.05 && m.props.vivant < 0.05 && m.props.souplesse >= 0.5,
  flotteur: (m) => m.plan === 'flotteur',
  crochet: (m) => m.plan === 'hamecon',
};

const isSheet = (m: Matter) => m.props.souplesse >= 0.7 && m.props.vivant < 0.3 && m.props.durete < 0.35;

export type PlanId =
  | 'eclat' | 'corde' | 'foyer' | 'torche' | 'couteau' | 'hache' | 'masse' | 'lance' | 'abri' | 'manteau' | 'flotteur' | 'voile' | 'hamecon' | 'canne';

/** Découvertes qui ne sont pas des objets, mais des gestes. */
export type DiscoveryId = PlanId | 'feu' | 'cuisson' | 'depouille' | 'radeau' | 'epave' | 'peche' | 'bord' | 'page1' | 'page2' | 'page3';

export interface Plan {
  id: PlanId;
  name: string;
  roles: Role[];
  /** Se pose dans le monde au lieu de se tenir. */
  structure?: boolean;
}

/** Du plus exigeant au plus simple : le premier qui convient l'emporte. */
export const PLANS: Plan[] = [
  { id: 'lance', name: 'Lance', roles: ['lame', 'manche', 'manche', 'lien'] },
  { id: 'flotteur', name: 'Flotteur', roles: ['manche', 'manche', 'manche', 'lien'] },
  { id: 'abri', name: 'Abri', roles: ['nappe', 'manche', 'manche', 'lien'], structure: true },
  { id: 'voile', name: 'Voile', roles: ['nappe', 'nappe', 'manche', 'lien'] },
  { id: 'canne', name: 'Canne à pêche', roles: ['crochet', 'manche', 'lien'] },
  { id: 'hache', name: 'Hache', roles: ['lame', 'manche', 'lien'] },
  { id: 'masse', name: 'Masse', roles: ['dur', 'manche', 'lien'] },
  { id: 'manteau', name: 'Manteau', roles: ['nappe', 'nappe', 'lien'] },
  { id: 'foyer', name: 'Foyer', roles: ['dur', 'dur', 'terre'], structure: true },
  { id: 'couteau', name: 'Couteau', roles: ['lame', 'lien'] },
  { id: 'hamecon', name: 'Hameçon', roles: ['lame', 'manche'] },
  { id: 'torche', name: 'Torche', roles: ['manche', 'poix'] },
  { id: 'eclat', name: 'Éclat', roles: ['dur', 'dur'] },
  { id: 'corde', name: 'Corde', roles: ['lien', 'lien'] },
];

/** Reconnaît le plan suivi, quel que soit l'ordre des pièces. */
export function planOf(parts: readonly Matter[], usesOf: (m: Matter) => Uses): Plan | null {
  const uses = parts.map(usesOf);
  const fill = (roles: Role[], left: number[]): boolean =>
    roles.length === 0 ? left.length === 0 : left.some((i) => FITS[roles[0]](parts[i], uses[i]) && fill(roles.slice(1), left.filter((k) => k !== i)));
  return PLANS.find((p) => p.roles.length === parts.length && fill(p.roles, parts.map((_, i) => i))) ?? null;
}

/**
 * Réunit dans le sac de quoi refaire un plan déjà connu, ou null s'il manque une pièce.
 * Le plus simple d'abord : on ne démonte pas une hache quand un caillou suffit.
 */
export function gather(id: PlanId, stacks: readonly { matter: Matter; count: number }[], usesOf: (m: Matter) => Uses): Matter[] | null {
  const plan = PLANS.find((p) => p.id === id)!;
  const pieces = (m: Matter) => Object.values(m.content).reduce((a, b) => a + b, 0);
  const pool = stacks.map((s) => ({ m: s.matter, left: s.count, u: usesOf(s.matter), n: pieces(s.matter) })).sort((a, b) => a.n - b.n || a.m.props.instabilite - b.m.props.instabilite || b.left - a.left);
  const parts: Matter[] = [];
  const fill = (k: number, size: number): boolean => {
    // Un autre plan, plus exigeant, pourrait se reconnaître dans les mêmes pièces : on vérifie.
    if (k === plan.roles.length) return planOf(parts, usesOf)?.id === id;
    for (const s of pool) {
      if (!s.left || size + s.n > 12 || !FITS[plan.roles[k]](s.m, s.u)) continue;
      s.left--;
      parts.push(s.m);
      if (fill(k + 1, size + s.n)) return true;
      parts.pop();
      s.left++;
    }
    return false;
  };
  return fill(0, 0) ? parts : null;
}

export interface Discovery {
  id: DiscoveryId;
  name: string;
  /** Il faut les connaître toutes pour que l'idée vienne. */
  after: DiscoveryId[];
  /** Pressentiment, tant que ce n'est pas trouvé. */
  hint: string;
  /** Ce qu'on a compris, une fois trouvé. */
  note: string;
}

export const BRANCHES: { name: string; items: Discovery[] }[] = [
  {
    name: 'Tailler',
    items: [
      { id: 'eclat', name: 'Éclat', after: [], hint: 'Que se passe-t-il quand deux choses dures se rencontrent ?', note: 'Du dur contre du dur : une arête coupante.' },
      { id: 'couteau', name: 'Couteau', after: ['eclat'], hint: 'L’éclat entaille aussi la main. Il lui faudrait une prise souple.', note: 'Un éclat gainé d’un lien. Il dépouille le gibier.' },
      { id: 'hache', name: 'Hache', after: ['eclat'], hint: 'Au bout d’un bras de levier bien lié, l’éclat mordrait le bois.', note: 'Éclat, manche, lien. Les arbres cèdent vite.' },
      { id: 'masse', name: 'Masse', after: ['corde'], hint: 'Lourd au bout d’un manche, solidement attaché.', note: 'Dur, manche, lien. Elle assomme et brise.' },
    ],
  },
  {
    name: 'Chasser',
    items: [
      { id: 'lance', name: 'Lance', after: ['eclat', 'corde'], hint: 'Pour toucher ce qui fuit, il faut un éclat au bout d’une longue portée.', note: 'Éclat, deux manches bout à bout, lien. Elle se jette et se reprend.' },
      { id: 'depouille', name: 'Dépouille', after: ['couteau'], hint: 'Un gibier, une lame dans le sac : rien ne se perd.', note: 'Avec une lame, le gibier donne aussi sa peau et ses os.' },
      { id: 'cuisson', name: 'Cuisson', after: ['feu'], hint: 'La chair crue pèse sur l’estomac. Et près des flammes ?', note: 'Cuit, ce qui vivait nourrit bien mieux et s’apaise.' },
      { id: 'hamecon', name: 'Hameçon', after: ['eclat'], hint: 'Une arête coupante peut courber une pointe dans ce qui est rigide.', note: 'Une lame, une tige rigide : une pointe qui retient.' },
      { id: 'canne', name: 'Canne à pêche', after: ['hamecon', 'corde'], hint: 'La pointe est prête. Il faut la porter loin, au bout d’un fil.', note: 'Hameçon, manche, lien. Face à l’eau, lance et regarde le bouchon.' },
      { id: 'peche', name: 'Pêche', after: ['canne'], hint: 'Le bouchon frémit, puis plonge. Pas avant.', note: 'On ferre quand le bouchon plonge. Le large et les heures basses donnent mieux.' },
    ],
  },
  {
    name: 'S’abriter',
    items: [
      { id: 'feu', name: 'Feu', after: [], hint: 'Quelque chose qui brûle, et de quoi faire jaillir une étincelle.', note: 'Un combustible en main, deux choses dures dans le sac.' },
      { id: 'torche', name: 'Torche', after: ['feu'], hint: 'Certains pins pleurent une matière qui brûle longtemps.', note: 'Un manche enduit de poix. Elle réchauffe et allume sans étincelle.' },
      { id: 'foyer', name: 'Foyer', after: ['feu'], hint: 'Le vent dévore les flammes. De la pierre jointoyée les protégerait.', note: 'Deux pierres et de la terre. Le feu y dure trois fois plus.' },
      { id: 'abri', name: 'Abri', after: ['corde'], hint: 'Une nappe tendue sur deux perches couperait le vent.', note: 'Nappe, deux perches, lien. On y dort, et on s’y réveille.' },
      { id: 'manteau', name: 'Manteau', after: ['corde'], hint: 'Deux épaisseurs cousues garderaient la chaleur.', note: 'Deux nappes, un lien. Porté dans le sac, il retient la chaleur.' },
    ],
  },
  {
    name: 'Prendre la mer',
    items: [
      { id: 'corde', name: 'Corde', after: [], hint: 'Un brin casse. Deux brins tordus ensemble ?', note: 'Deux liens tressés : plus solides qu’un seul.' },
      { id: 'flotteur', name: 'Flotteur', after: ['corde'], hint: 'Un tronc roule sous le pied. Trois, serrés ensemble, non.', note: 'Trois perches et un lien. Trois flotteurs portent un homme.' },
      { id: 'radeau', name: 'Radeau', after: ['flotteur'], hint: 'Au bord de l’eau : des flotteurs, et de quoi les tenir entre eux.', note: 'Trois flotteurs reliés par deux liens.' },
      { id: 'voile', name: 'Voile', after: ['flotteur'], hint: 'Le vent du large pousse tout ce qui lui résiste.', note: 'Deux nappes, une vergue, un lien. Ajoutée au radeau, elle le lance.' },
      { id: 'epave', name: 'L’épave', after: ['radeau'], hint: 'Elle attend au large.', note: 'De la toile et du cuivre flottent contre sa coque.' },
      { id: 'bord', name: 'À bord', after: ['epave'], hint: 'Du côté où elle penche, un filet pend jusqu’à l’eau.', note: 'Le pont tient encore. Tout n’a pas été emporté.' },
    ],
  },
  {
    name: 'Se souvenir',
    items: [
      { id: 'page1', name: 'Page de l’habitacle', after: ['bord'], hint: 'Quelqu’un tenait un journal, près de la barre.', note: '« Six jours de brume. Le compas tourne sans s’arrêter. Le maître d’équipage dit que cela vient d’en dessous, de l’eau qui luit. »' },
      { id: 'page2', name: 'Page du charpentier', after: ['bord'], hint: 'Le charpentier rangeait tout dans son coffre.', note: '« Le filet a remonté des algues qui battent comme un pouls. Liées au cuivre du doublage, elles ont chanté, et la coque entière a répondu. »' },
      { id: 'page3', name: 'Page sans signature', after: ['bord'], hint: 'Une barrique, vers la proue, sonne creux.', note: '« Ceux qui en ont mangé marchent plus légers. Hier, Yann a quitté le pont. Vers le haut. »' },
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
