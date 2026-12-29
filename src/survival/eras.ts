import type { DiscoveryId } from '../craft/plans';

/**
 * Les époques d'une partie, de la pierre taillée à ce qui n'a pas encore de nom. Sans Three.js.
 * Rien n'est demandé au joueur : une époque se reconnaît à ce que ses mains ont vraiment fait, par des chemins au choix.
 * À chaque passage, trois tours de main tirés au sort, dont il garde un : deux parties ne se ressemblent pas.
 * À ne pas confondre avec les âges du cercle de pierres (`stones.ts`), qui prennent le relais après la dernière époque nommée.
 */
export interface Era {
  name: string;
  /** Ce qu'on se dit en y entrant. */
  dawn: string;
  /** Ce qui, vu d'avant, l'annonce : jamais une consigne. */
  scent: string;
  /** Sans cela, pas d'époque ; puis `need` trouvailles parmi `ways`, au choix. */
  key?: DiscoveryId;
  need: number;
  ways: DiscoveryId[];
}

export const ERAS: Era[] = [
  { name: 'L’âge de la pierre taillée', dawn: '', scent: '', need: 0, ways: [] },
  {
    name: 'L’âge de la pierre polie', dawn: 'Tes mains ne cassent plus au hasard : elles choisissent, elles lient, elles bâtissent.',
    scent: 'Un tranchant, un toit, un lien : chaque geste appris en appelle un autre.', key: 'corde', need: 6,
    ways: ['couteau', 'hache', 'masse', 'lance', 'fil', 'panier', 'canne', 'peche', 'cuisson', 'depouille', 'torche', 'foyer', 'manteau', 'toit', 'roche', 'abri', 'litiere', 'claie', 'flotteur', 'source', 'outre', 'apprivoise', 'citerne'],
  },
  {
    name: 'L’âge de la terre cuite', dawn: 'Ce que le feu durcit ne redevient jamais boue. On peut garder, semer, attendre.',
    scent: 'La terre garde la forme qu’on lui donne, jusqu’à la pluie. Il lui manque une vraie chaleur.', key: 'pot', need: 2,
    ways: ['four', 'houe', 'parcelle', 'eau', 'recolte', 'potage', 'grenier', 'fumoir', 'salaison', 'nasse', 'muet', 'echange', 'moulecru', 'faucille', 'enclos', 'citerne', 'lait', 'pain', 'pirogue', 'moellon', 'batir', 'logis'],
  },
  {
    name: 'L’âge du cuivre', dawn: 'La pierre a coulé comme de l’eau. Plus rien n’est tout à fait dur.',
    scent: 'Certaines pierres pleurent vert. Dedans, quelque chose attend d’avoir assez chaud.', key: 'fonte', need: 1,
    ways: ['cognee', 'pic', 'metal', 'filon', 'natte', 'coupecoupe', 'voisin', 'irrigation', 'betail', 'fromage', 'bras', 'etage', 'logis'],
  },
  {
    name: 'L’âge du bronze', dawn: 'Deux métaux faibles en font un fort. On cherche plus loin, et l’on commerce pour l’avoir.',
    scent: 'Le cuivre s’émousse vite. Il lui faudrait une compagnie, qui ne se trouve pas ici, ou pas facilement.', key: 'alliage', need: 2,
    ways: ['pic', 'filon', 'natte', 'soufflet', 'cognee', 'voisin', 'pierres', 'echange', 'roue', 'reverbere', 'betail', 'bordage', 'double'],
  },
  {
    name: 'L’âge du fer', dawn: 'La pierre rouge a cédé. Elle est partout, et elle ne plie devant presque rien.',
    scent: 'Des veines rouges courent dans la roche. Le four les noircit, sans plus : ce feu-là ne respire pas.', key: 'forge', need: 2,
    ways: ['soufflet', 'filon', 'natte', 'village', 'eveil', 'voisin', 'amitie', 'puits', 'variete', 'bourg', 'maison', 'roue', 'voilier', 'ouvrage'],
  },
  {
    name: 'L’âge du ciel', dawn: 'Tu as fondu une étoile. Ceux qui viendront ne le croiront pas.',
    scent: 'Il tombe parfois du ciel une pierre qui pèse trop.', key: 'tombe', need: 1,
    ways: ['etoiles', 'village', 'foule', 'famille', 'traversee', 'goelette', 'ailleurs', 'visite', 'age', 'sauvage', 'variete'],
  },
];

/** Après la dernière époque nommée, chacune tire son nom au sort ; il en vient une à chaque âge du cercle de pierres. */
const NAMES = ['des racines', 'des marées', 'des braises', 'des échos', 'de la brume', 'des graines', 'du sel', 'des veilleurs', 'du vent', 'des seuils', 'de l’eau noire', 'des oiseaux', 'du verre', 'des longues routes'];

/** Un tirage de cette partie-ci : même graine, même sort. */
export function draw(seed: number, a: number, b = 0): number {
  let h = Math.imul(seed ^ Math.imul(a + 1, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Époque où l'on en est, par ce que l'on sait. `turns` : âges déjà accomplis au cercle de pierres. On ne saute aucune époque, et l'on n'en perd jamais. */
export function eraOf(known: ReadonlySet<DiscoveryId>, turns = 0): number {
  let i = 0;
  while (i + 1 < ERAS.length && reached(ERAS[i + 1], known)) i++;
  return i + 1 < ERAS.length ? i : i + turns;
}
const reached = (e: Era, known: ReadonlySet<DiscoveryId>) => (!e.key || known.has(e.key)) && e.ways.filter((w) => known.has(w)).length >= e.need;

/** Nom d'une époque et ce qu'on s'en dit. */
export function eraName(i: number, seed: number): { name: string; dawn: string } {
  if (i < ERAS.length) return ERAS[i];
  const turn = i - ERAS.length, lap = Math.floor(turn / NAMES.length), left = [...NAMES];
  let name = '';
  for (let k = 0; k <= turn % NAMES.length; k++) [name] = left.splice(Math.floor(draw(seed, 400 + lap, k) * left.length), 1);
  return { name: `L’âge ${name}`, dawn: 'Le cercle s’est tu, et ce temps-ci n’a pas encore de mots. Tu lui en trouveras.' };
}

/** Chemin parcouru vers la suivante, de 0 à 1, et ce qui l'annonce ; au-delà des époques nommées, c'est le cercle de pierres qui parle. */
export function ahead(known: ReadonlySet<DiscoveryId>, turns = 0): { share: number; scent: string } {
  const e = ERAS[eraOf(known, turns) + 1];
  if (!e) return { share: 0, scent: 'Au cercle, d’autres pierres appelleront. À chaque réponse, les temps changent.' };
  const done = Math.min(e.need, e.ways.filter((w) => known.has(w)).length) + (e.key && known.has(e.key) ? 2 : 0);
  return { share: done / (e.need + (e.key ? 2 : 0)), scent: e.scent };
}

/** Tours de main : ce que le corps a appris, et que l'on garde partout. */
export const KNACKS = {
  fil: ['Le bon angle', 'Tes lames gardent leur fil moitié plus longtemps.'],
  bois: ['Le sens du bois', 'Un tiers de coups en moins pour faire tomber une branche.'],
  feu: ['La braise couverte', 'Tes feux durent moitié plus.'],
  froid: ['La peau tannée', 'Le froid mord moins.'],
  faim: ['Le ventre patient', 'La faim vient moins vite.'],
  glane: ['L’œil du glaneur', 'Une fois sur cinq, ce que tu ramasses en cachait un second.'],
  ligne: ['La main souple', 'Ta ligne supporte mieux les coups du poisson.'],
  semence: ['La main verte', 'Un fruit de plus à chaque récolte.'],
  four: ['L’oreille au four', 'Tes fournées et tes fumées finissent bien plus tôt.'],
  troc: ['Le geste juste', 'À l’échange, ce que tu tends vaut un quart de plus.'],
  veine: ['Le flair des veines', 'Une fois sur trois, un filon rend une pierre de plus.'],
  mer: ['Le pied marin', 'Ce que tu mènes sur l’eau file un peu plus vite.'],
  furtif: ['Le pas de brume', 'Les bêtes te laissent approcher davantage.'],
  marche: ['Le long pas', 'Tu marches et cours un peu plus vite.'],
} as const satisfies Record<string, readonly [name: string, what: string]>;
export type Knack = keyof typeof KNACKS;
const ALL = Object.keys(KNACKS) as Knack[];
export const isKnack = (k: unknown): k is Knack => typeof k === 'string' && k in KNACKS;

/** Les trois proposés au prochain passage : d'abord ce que l'on n'a pas ; tout appris, on approfondit. Le même choix attend tant qu'il n'est pas fait. */
export function offer(seed: number, have: readonly Knack[]): Knack[] {
  const least = Math.min(...ALL.map((k) => have.filter((h) => h === k).length)), n = have.length;
  const order = (k: Knack) => have.filter((h) => h === k).length - least + draw(seed, 700 + n, ALL.indexOf(k));
  return [...ALL].sort((a, b) => order(a) - order(b)).slice(0, 3);
}

/** Force d'un tour de main selon les fois où on l'a appris : chaque fois ajoute, de moins en moins. */
export const mastery = (have: readonly Knack[], k: Knack): number => have.reduce((n, h) => (h === k ? n + (1 - n / 2.5) : n), 0);
