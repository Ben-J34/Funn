import { variety } from '../craft/breed';
import { BASES, type BaseId, type Matter, type Property } from '../craft/matter';
import { draw } from './eras';
import type { Place } from './save';

/**
 * Les îles au-delà de la grande : tirées de la graine de la partie, sans fin, sans Three.js. Chacune a un visage, un nom, des pierres,
 * deux matières qui n'existent que là, et la trace de quelqu'un. On les choisit à un signe sur l'horizon, jamais à leur nom.
 */
export type FarId = `ile-${number}`;
export const FACES = ['foret', 'dent', 'croissant', 'table', 'atoll', 'marais'] as const;
export type Face = (typeof FACES)[number];
/** Ce que quelqu'un y a laissé. */
export const RELICS = ['camp', 'tour', 'coque', 'verger', 'steles'] as const;
export type Relic = (typeof RELICS)[number];

export interface Far {
  n: number;
  face: Face;
  relic: Relic;
  name: string;
  /** Rayon moyen, en mètres. */
  radius: number;
  /** Décale tous les bruits du relief : deux îles de même visage ne se ressemblent pas. */
  shift: number;
  ores: readonly BaseId[];
  /** Ce qui ne pousse, ou ne se trouve, que là. */
  kin: readonly Matter[];
}

/** Le numéro d'une île lointaine, ou null si c'en est une autre. */
export const farNumber = (id: string): number | null => {
  const m = /^ile-([1-9]\d{0,3})$/.exec(id);
  return m ? +m[1] : null;
};
export const farId = (n: number): FarId => `ile-${n}`;
export const isPlace = (v: unknown): v is Place => v === 'epave' || v === 'grande' || (typeof v === 'string' && farNumber(v) !== null);

/** Une carte d'un jeu rebattu à chaque tour : on les voit toutes avant d'en revoir une. */
function dealt<T>(cards: readonly T[], seed: number, salt: number, n: number): T {
  const left = [...cards], lap = Math.floor(n / cards.length);
  let card = left[0];
  for (let k = 0; k <= n % cards.length; k++) [card] = left.splice(Math.floor(draw(seed, salt + lap * 7, k) * left.length), 1);
  return card;
}

/** Noms par visage, et de quoi les distinguer. */
const NAMES: Record<Face, string[]> = {
  foret: ['la Touffue', 'la Toison', 'l’Ombreuse'], dent: ['la Dent', 'l’Aiguille', 'la Corne'], croissant: ['le Croissant', 'la Mâchoire', 'la Faucille'],
  table: ['la Table', 'l’Enclume', 'l’Estrade'], atoll: ['l’Anneau', 'la Couronne', 'le Collier'], marais: ['l’Éponge', 'la Vasière', 'la Roselière'],
};
const TAILS = ['du héron', 'des brumes', 'du couchant', 'sans nom', 'des vents', 'du matin', 'du silence', 'aux crabes', 'des sources', 'de la tortue', 'du rôdeur', 'des étoiles'];

const ORES: Record<Face, BaseId[]> = {
  foret: ['lourde', 'rouge'], dent: ['lourde', 'rouge', 'rouge', 'lourde'], croissant: ['minerai', 'rouge', 'minerai', 'lourde'],
  table: ['rouge', 'lourde', 'minerai'], atoll: ['lourde'], marais: ['lourde', 'minerai'],
};

/** Ce qui peut devenir propre à une île, et dans quel sens : une pierre plus dure, une liane plus souple. */
const BENDS: Record<Face, [BaseId, Property, number][]> = {
  foret: [['bois', 'durete', 1], ['liane', 'souplesse', 1], ['baies', 'vivant', 1], ['resine', 'inflammabilite', 1], ['bois', 'souplesse', 1]],
  dent: [['pierre', 'durete', 1], ['silex', 'durete', 1], ['fougere', 'inflammabilite', -1], ['bois', 'durete', 1]],
  croissant: [['obsidienne', 'durete', 1], ['bois', 'inflammabilite', -1], ['pierre', 'instabilite', 1], ['igname', 'vivant', 1]],
  table: [['igname', 'vivant', 1], ['silex', 'durete', 1], ['liane', 'durete', 1], ['fougere', 'souplesse', 1]],
  atoll: [['algue', 'instabilite', 1], ['liane', 'durete', 1], ['bois', 'inflammabilite', 1], ['nacre', 'durete', 1]],
  marais: [['bambou', 'durete', 1], ['algue', 'instabilite', -1], ['argile', 'souplesse', 1], ['liane', 'vivant', 1], ['bambou', 'souplesse', 1]],
};

function kinOf(seed: number, n: number, face: Face): Matter[] {
  const out: Matter[] = [], left = [...BENDS[face]], roll = (k: number) => draw(seed, 2300 + n, k);
  // Plus on va loin, plus ce qu'on y trouve s'écarte de ce que l'on connaît.
  const reach = 0.24 + 0.02 * Math.min(8, n);
  for (let k = 0; left.length && out.length < 2; k++) {
    const [id, main, way] = left.splice(Math.floor(roll(k * 4) * left.length), 1)[0], root = BASES[id], side = (['durete', 'souplesse', 'vivant', 'inflammabilite'] as const)[Math.floor(roll(k * 4 + 1) * 4)];
    if (out.some((m) => id in m.content)) continue;
    const props = { ...root.props, [main]: root.props[main] + way * reach * (0.8 + 0.5 * roll(k * 4 + 2)) };
    if (side !== main) props[side] += (roll(k * 4 + 3) - 0.5) * 0.36;
    const m = variety(root, props);
    if (m.key !== root.key) out.push(m);
  }
  return out;
}

const known = new Map<string, Far>();
/** L'île lointaine de rang `n`, à partir de 1 : toujours la même pour une même graine. */
export function farOf(seed: number, n: number): Far {
  const key = `${seed}/${n}`, old = known.get(key);
  if (old) return old;
  // La première est toujours une forêt : de l'eau, du bois, rien qui surprenne trop.
  const face = n === 1 ? 'foret' : dealt(n <= FACES.length ? FACES.slice(1) : FACES, seed, 2100 + (n <= FACES.length ? 0 : 50), n <= FACES.length ? n - 2 : n - 1 - FACES.length);
  const roll = (k: number) => draw(seed, 2200 + n, k), wide = face === 'atoll' || face === 'croissant' ? 84 : face === 'dent' ? 66 : 74;
  const far: Far = {
    n, face, relic: dealt(RELICS, seed, 2500, n - 1), radius: wide + Math.round((roll(0) - 0.5) * 12), shift: 40 + Math.floor(roll(1) * 4000),
    name: `${NAMES[face][Math.floor(roll(2) * 3)]} ${dealt(TAILS, seed, 2600, n - 1)}`, ores: ORES[face], kin: kinOf(seed, n, face),
  };
  known.set(key, far);
  return far;
}

/** Ce qu'on voit d'elle avant de la connaître, et ce qu'on suivrait. */
export const OMENS: Record<Face, { sign: string; toward: string }> = {
  foret: { sign: 'Des oiseaux viennent de là-bas chaque matin, par centaines, et y retournent le soir.', toward: 'Suivre les oiseaux' },
  dent: { sign: 'Une pointe sombre accroche toujours le même nuage, très loin.', toward: 'Vers la pointe sombre' },
  croissant: { sign: 'Le vent apporte par moments un souffle de soufre.', toward: 'Remonter l’odeur de soufre' },
  table: { sign: 'Un trait droit et sombre, trop net pour être un nuage.', toward: 'Vers le trait sombre' },
  atoll: { sign: 'Le dessous des nuages y est vert pâle : de l’eau claire, et peu de fond.', toward: 'Vers les nuages verts' },
  marais: { sign: 'Le courant charrie des joncs coupés et une eau couleur de thé.', toward: 'Remonter les joncs' },
};
/** Ce qu'on en voit en accostant. */
export const SHORES: Record<Face, string> = {
  foret: 'Des arbres jusqu’au sable, et un vacarme d’oiseaux qui s’arrête d’un coup quand ta coque touche.',
  dent: 'Une seule montagne, droite comme une lame, et à son pied juste ce qu’il faut de terre pour en faire le tour.',
  croissant: 'La mer est entrée dans le volcan. Derrière la plage, des murs noirs tiennent une eau sans une ride.',
  table: 'Une falaise tout autour, plate au sommet. Quelque part, il doit y avoir un chemin.',
  atoll: 'Une île en anneau, si basse que l’on voit la mer des deux côtés. Au milieu, l’eau est d’un vert de verre.',
  marais: 'Ni tout à fait de l’eau, ni tout à fait de la terre. Des joncs, des racines, et mille mares immobiles.',
};
/** Ce que le journal retient de ceux d'avant. */
export const RELIC_NOTES: Record<Relic, { name: string; text: string }> = {
  camp: { name: 'Un camp vide', text: 'Une tente, un foyer froid, un coffre fermé avec soin. On comptait revenir.' },
  tour: { name: 'Une tour', text: 'Quelqu’un a monté ces pierres une à une pour voir plus loin. Le haut manque ; tout le reste tient.' },
  coque: { name: 'Une coque échouée', text: 'Une pirogue, plus fine que la tienne. La mer l’a portée jusqu’ici, et elle n’est jamais repartie.' },
  verger: { name: 'Un verger clos', text: 'Une clôture, et dedans tout a continué de pousser. Personne n’a cueilli depuis longtemps.' },
  steles: { name: 'Trois pierres levées', text: 'Les mêmes signes que sur le cap de la grande île. Ceux qui les ont gravés prenaient la mer.' },
};

/** Ce que garde un coffre oublié : des choses venues d'ailleurs, dont une graine ou une pierre d'une île que l'on n'a pas encore vue. */
const HOARD: [BaseId, number][] = [['cuivre', 3], ['toile', 3], ['sel', 4], ['fer', 3], ['obsidienne', 3], ['resine', 4], ['nacre', 3], ['minerai', 4], ['lourde', 3], ['rouge', 3], ['os', 3], ['silex', 4]];
export function hoardOf(seed: number, n: number): { matter: Matter; count: number }[] {
  const left = [...HOARD], out: { matter: Matter; count: number }[] = [], roll = (k: number) => draw(seed, 2700 + n, k);
  for (let k = 0; k < 3; k++) {
    const [id, most] = left.splice(Math.floor(roll(k * 2) * left.length), 1)[0];
    out.push({ matter: BASES[id], count: Math.max(1, Math.round(most * (0.5 + 0.5 * roll(k * 2 + 1)))) });
  }
  const { kin } = farOf(seed, n + 1 + Math.floor(roll(9) * 3));
  if (kin.length) out.push({ matter: kin[Math.floor(roll(10) * kin.length)], count: 2 });
  return out;
}

/** Combien de terres inconnues se laissent deviner à la fois. */
const SIGNS = 2;
export interface Route { to: Place; /** Le bouton. */ toward: string; /** Ce qui l'annonce ; absent quand on y est déjà allé, sauf si quelqu'un y vit. */ sign?: string }

/**
 * Où mène la barre. `side` : 1 au couchant, -1 au levant ; `seen` : îles où l'on a déjà posé le pied. Le levant ramène toujours chez soi,
 * le couchant ouvre : les îles connues, et deux signes à suivre. Celui qu'on laisse attendra.
 */
export function routes(from: Place, side: 1 | -1, seen: readonly Place[], seed: number, smoke: (id: Place) => boolean = () => false): Route[] {
  if (from === 'epave') return side > 0 ? [{ to: 'grande', toward: 'Suivre la fumée' }] : [];
  if (side < 0) return [from === 'grande' ? { to: 'epave', toward: 'Vers l’île à l’épave' } : { to: 'grande', toward: 'Rentrer à la grande île' }];
  const been = new Set(seen.concat(from)), out: Route[] = [];
  for (let n = 1; out.length < SIGNS; n++) if (!been.has(farId(n))) out.push({ to: farId(n), ...OMENS[farOf(seed, n).face] });
  const old = [...been].flatMap((p) => (p !== from && farNumber(p) ? [farNumber(p)!] : [])).sort((a, b) => a - b);
  return [...out, ...old.map((n) => ({ to: farId(n), toward: `Retourner à ${farOf(seed, n).name}`.replace('à le ', 'au '), ...(smoke(farId(n)) && { sign: `Une fumée droite, là où tu sais qu’est ${farOf(seed, n).name}.` }) }))];
}
