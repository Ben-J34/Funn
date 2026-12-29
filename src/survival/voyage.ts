import { portionsOf } from '../craft/assemble';
import type { Stack } from '../craft/bag';
import type { Matter } from '../craft/matter';
import { CRAFTS, type RaftState } from '../craft/raft';
import { familyOf } from '../craft/sort';
import { WEST } from './climate';
import { SHORES, farNumber, farOf } from './isles';
import type { Place } from './save';

/** D'une île à l'autre. Sans Three.js : ce qu'il faut pour passer la barre, et ce qu'on en raconte. */
/** De quoi manger pendant la traversée en radeau, en portions pleines ; une coque plus rapide en demande moins. */
export const RATIONS = CRAFTS.radeau.rations;
/** Ouverture du passage : au-delà, le courant ramène. */
export const GAP = 0.8;

export type Obstacle = 'roulis' | 'cap' | 'elan' | 'charge' | 'courant' | 'vivres' | 'temps';

export const edible = (m: Matter) => familyOf(m) === 'vivre' && m.props.instabilite < 0.5;

/** Ce qui se mange dans le sac, en portions ; ce qui remue encore ne compte pas. */
export function rations(stacks: readonly Stack[]): number {
  return stacks.reduce((n, { matter: m, count }) => n + (edible(m) ? portionsOf(m) * count : 0), 0);
}

/** Ce qu'on mange en route : les provisions de mer d'abord, puis de quoi faire le compte. */
export function eatenOnTheWay(stacks: readonly Stack[], rationsNeeded = RATIONS): Matter[] {
  const out: Matter[] = [];
  let need = rationsNeeded;
  for (const { matter, count } of stacks.filter((s) => edible(s.matter)).sort((a, b) => portionsOf(b.matter) - portionsOf(a.matter))) {
    for (let i = 0; i < count && need > 0; i++, need -= portionsOf(matter)) out.push(matter);
  }
  return out;
}

/** Poids du sac, en kilos. */
export const weigh = (stacks: readonly Stack[]): number => stacks.reduce((n, s) => n + s.matter.mass * s.count, 0);

/** De -1, plein levant, à 1, plein couchant. */
const heading = (x: number, z: number): number => (x * WEST[0] + z * WEST[1]) / (Math.hypot(x, z) || 1);
/** De quel côté de l'île on est : 1 au couchant, -1 au levant. */
export const sideOf = (x: number, z: number): 1 | -1 => (heading(x, z) < 0 ? -1 : 1);

/** Première raison pour laquelle la mer renvoie le radeau, ou null si la voie est libre. `x`, `z` : place du radeau, l'île au centre ; `way` : 1 vers le couchant, -1 vers le levant, 0 si la mer s'ouvre des deux côtés ; `weight` : poids du sac. */
export function obstacle(s: { raft: RaftState; x: number; z: number; way: 1 | -1 | 0; food: number; weight: number; clouds: number }): Obstacle | null {
  if (!s.raft.ready) return 'roulis';
  if (!s.raft.helm) return 'cap';
  if (!s.raft.sails) return 'elan';
  if (s.weight > s.raft.load) return 'charge';
  if ((s.way || sideOf(s.x, s.z)) * heading(s.x, s.z) < GAP) return 'courant';
  if (s.food < CRAFTS[s.raft.kind].rations) return 'vivres';
  return s.clouds > 0.35 ? 'temps' : null;
}

/** Le radeau s'enfonce : de combien, pour qu'on sache quoi faire. */
export const tooHeavy = (weight: number, load: number, the = CRAFTS.radeau.the): string => `Trop chargé : ton sac pèse ${Math.ceil(weight)} kilos, ${the} en porte ${Math.floor(load)}. Laisse le superflu à terre${the === CRAFTS.radeau.the ? ', ou ajoute un flotteur' : ''}.`;

export const REFUSALS: Record<Exclude<Obstacle, 'charge'>, string> = {
  roulis: 'La barre te renvoie. À la première lame, tout s’est couché : ce n’est pas assez stable pour la haute mer.',
  cap: 'La barre te renvoie. Tu tournes sur toi-même : rien ne tient le cap.',
  elan: 'La barre te renvoie. Tes bras seuls n’y suffiront pas : il faudrait que le vent pousse.',
  courant: 'Un courant te prend et te ramène. Il doit pourtant exister un passage.',
  vivres: 'Après la barre, des jours de mer. Ton sac ne te nourrirait pas jusque-là.',
  temps: 'Pas par ce temps : la barre est un mur d’eau. Attends l’éclaircie.',
};

export interface Tale { days: number; night: boolean; raft: RaftState; pages: number; cabin: boolean; found: number; total: number }

/** Le départ, raconté d'après ce qu'on a vraiment vécu. */
export function epilogue(t: Tale): { lines: string[]; sum: string } {
  const day = Math.floor(t.days) + 1, strange = t.raft.hover > 0, dawn = MORNINGS[CRAFTS[t.raft.kind].days];
  const lines = [
    `${day === 1 ? 'Dès le premier jour' : `Le ${day}e jour`}, la barre s’ouvre. L’île s’enfonce dans ${t.night ? 'le noir' : 'la brume'}, derrière toi.`,
    t.cabin ? 'Là-bas, une cabane attend, porte close. Elle servira peut-être à un autre.' : 'Là-bas, le ressac efface déjà tes pas.',
    t.pages >= 3 ? 'Tu emportes trois pages d’une écriture qui n’est pas la tienne. Quelqu’un, quelque part, voudra savoir.'
      : t.pages ? 'Tu emportes ce que l’épave a bien voulu dire. Il en manque un morceau.'
      : 'Tu ne sauras jamais ce que l’épave avait à dire.',
    strange ? `Tu touches à peine l’eau. ${dawn}, il n’y a plus d’horizon : tu regardes en bas, et la mer est loin.`
      : `${dawn}, une fumée monte sur l’horizon. Tu te lèves, et tu agites les bras.`,
  ];
  return { lines, sum: `${day} ${day > 1 ? 'jours' : 'jour'} sur l’île · ${t.found} trouvailles sur ${t.total}` };
}

/** Combien de jours de mer, comme on le dirait. */
const MORNINGS: Record<number, string> = { 1: 'Au matin', 2: 'Au deuxième matin', 3: 'Au troisième matin' };
export const atSea = (days: number): string => ['', 'Un jour', 'Deux jours', 'Trois jours'][days] + ' de mer';

/** Les traversées suivantes : la route est connue, on en dit moins. `fresh` : on n'a jamais mis le pied là-bas. */
export function passage(from: Place, to: Place, night: boolean, days = 3, seed = 0, fresh = false): string[] {
  const n = farNumber(to), sea = `${atSea(days)}.`;
  if (n && fresh) return [`Tu gardes ce signe droit devant, ${night ? 'puis une étoile à sa place' : 'sans le quitter des yeux'}.`, `${sea} Au dernier matin, il y a de la terre dessous. Aucun de ceux que tu connais n’en a jamais parlé.`];
  if (n) return [`Cap sur le couchant, ${night ? 'dans le noir' : 'le soleil dans le dos jusqu’à midi'}.`, `${sea} Au dernier matin, tu reconnais une silhouette : ${farOf(seed, n).name}.`];
  if (to === 'epave') return [`Tu sors du flot de la passe. Cap sur le levant, ${night ? 'dans le noir' : 'la montagne éteinte dans le dos'}.`, `${sea} Au dernier matin, des mâts penchés sortent de la brume : elle t’a attendu.`];
  return from === 'epave'
    ? [`La barre s’ouvre. Cap sur le couchant, ${night ? 'une étoile après l’autre' : 'le soleil dans le dos jusqu’à midi'}.`, `${sea} Au dernier matin, la montagne éteinte tient l’horizon, et la fumée est toujours là.`]
    : [`La barre s’ouvre. Cap sur le levant, ${night ? 'une étoile après l’autre' : 'l’île déjà basse derrière toi'}.`, `${sea} Au dernier matin, une fumée que tu connais monte droit. Tu rentres.`];
}

/** Ce qu'on voit en touchant terre. */
const LANDFALL: Record<'grande' | 'epave', Landfall> = {
  grande: { title: 'Terre', text: 'Tu glisses par une passe, et la mer se tait d’un coup. Un lagon. Derrière la rivière, la fumée monte droit. Tu n’es pas seul à l’avoir vue arriver.', button: 'Toucher terre' },
  epave: { title: 'L’île à l’épave', text: 'La mer, puis la brume, puis la plage où la mer t’avait rendu. Rien n’a bougé. Tout ce que tu y as bâti t’attend.', button: 'Accoster' },
};
interface Landfall { title: string; text: string; button: string }
export function landfall(to: Place, seed = 0, fresh = false): Landfall {
  const n = farNumber(to);
  if (!n) return LANDFALL[to as 'grande' | 'epave'];
  const { name, face } = farOf(seed, n);
  return { title: name[0].toUpperCase() + name.slice(1), text: fresh ? SHORES[face] : 'Rien n’a bougé. Ce que tu y as bâti t’attend.', button: 'Accoster' };
}
/** Comment on la nomme dans une phrase. */
export const placeName = (p: Place, seed = 0): string => (p === 'epave' ? 'l’île à l’épave' : p === 'grande' ? 'la grande île' : farOf(seed, farNumber(p)!).name);
