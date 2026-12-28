import { portionsOf } from '../craft/assemble';
import type { Stack } from '../craft/bag';
import type { Matter } from '../craft/matter';
import type { RaftState } from '../craft/raft';
import { familyOf } from '../craft/sort';
import { WEST } from './climate';
import type { Place } from './save';

/** D'une île à l'autre. Sans Three.js : ce qu'il faut pour passer la barre, et ce qu'on en raconte. */
/** De quoi manger pendant la traversée, en portions pleines. */
export const RATIONS = 5;
/** Ouverture du passage : au-delà, le courant ramène. */
export const GAP = 0.8;

export type Obstacle = 'cap' | 'elan' | 'charge' | 'courant' | 'vivres' | 'temps';

export const edible = (m: Matter) => familyOf(m) === 'vivre' && m.props.instabilite < 0.5;

/** Ce qui se mange dans le sac, en portions ; ce qui remue encore ne compte pas. */
export function rations(stacks: readonly Stack[]): number {
  return stacks.reduce((n, { matter: m, count }) => n + (edible(m) ? portionsOf(m) * count : 0), 0);
}

/** Ce qu'on mange en route : les provisions de mer d'abord, puis de quoi faire le compte. */
export function eatenOnTheWay(stacks: readonly Stack[]): Matter[] {
  const out: Matter[] = [];
  let need = RATIONS;
  for (const { matter, count } of stacks.filter((s) => edible(s.matter)).sort((a, b) => portionsOf(b.matter) - portionsOf(a.matter))) {
    for (let i = 0; i < count && need > 0; i++, need -= portionsOf(matter)) out.push(matter);
  }
  return out;
}

/** Poids du sac, en kilos. */
export const weigh = (stacks: readonly Stack[]): number => stacks.reduce((n, s) => n + s.matter.mass * s.count, 0);

/** Première raison pour laquelle la mer renvoie le radeau, ou null si la voie est libre. `x`, `z` : place du radeau, l'île au centre ; `way` : 1 vers le couchant, -1 vers le levant ; `weight` : poids du sac. */
export function obstacle(s: { raft: RaftState; x: number; z: number; way: 1 | -1; food: number; weight: number; clouds: number }): Obstacle | null {
  if (!s.raft.helm) return 'cap';
  if (!s.raft.sails) return 'elan';
  if (s.weight > s.raft.load) return 'charge';
  if ((s.way * (s.x * WEST[0] + s.z * WEST[1])) / (Math.hypot(s.x, s.z) || 1) < GAP) return 'courant';
  if (s.food < RATIONS) return 'vivres';
  return s.clouds > 0.35 ? 'temps' : null;
}

/** Le radeau s'enfonce : de combien, pour qu'on sache quoi faire. */
export const tooHeavy = (weight: number, load: number): string => `Trop chargé : ton sac pèse ${Math.ceil(weight)} kilos, le radeau en porte ${Math.floor(load)}. Laisse le superflu à terre, ou ajoute un flotteur.`;

export const REFUSALS: Record<Exclude<Obstacle, 'charge'>, string> = {
  cap: 'La barre te renvoie. Le radeau tourne sur lui-même : rien ne tient le cap.',
  elan: 'La barre te renvoie. Tes bras seuls n’y suffiront pas : il faudrait que le vent pousse.',
  courant: 'Un courant te prend et te ramène. Il doit pourtant exister un passage.',
  vivres: 'Après la barre, des jours de mer. Ton sac ne te nourrirait pas jusque-là.',
  temps: 'Pas par ce temps : la barre est un mur d’eau. Attends l’éclaircie.',
};

export interface Tale { days: number; night: boolean; raft: RaftState; pages: number; cabin: boolean; found: number; total: number }

/** Le départ, raconté d'après ce qu'on a vraiment vécu. */
export function epilogue(t: Tale): { lines: string[]; sum: string } {
  const day = Math.floor(t.days) + 1, strange = t.raft.hover > 0;
  const lines = [
    `${day === 1 ? 'Dès le premier jour' : `Le ${day}e jour`}, la barre s’ouvre. L’île s’enfonce dans ${t.night ? 'le noir' : 'la brume'}, derrière toi.`,
    t.cabin ? 'Là-bas, une cabane attend, porte close. Elle servira peut-être à un autre.' : 'Là-bas, le ressac efface déjà tes pas.',
    t.pages >= 3 ? 'Tu emportes trois pages d’une écriture qui n’est pas la tienne. Quelqu’un, quelque part, voudra savoir.'
      : t.pages ? 'Tu emportes ce que l’épave a bien voulu dire. Il en manque un morceau.'
      : 'Tu ne sauras jamais ce que l’épave avait à dire.',
    strange ? 'Le radeau touche à peine l’eau. Au troisième matin, il n’y a plus d’horizon : tu regardes en bas, et la mer est loin.'
      : 'Au troisième matin, une fumée monte sur l’horizon. Tu te lèves, et tu agites les bras.',
  ];
  return { lines, sum: `${day} ${day > 1 ? 'jours' : 'jour'} sur l’île · ${t.found} trouvailles sur ${t.total}` };
}

/** Les traversées suivantes : la route est connue, on en dit moins. */
export function passage(to: Place, night: boolean): string[] {
  return to === 'grande'
    ? [`La barre s’ouvre. Cap sur le couchant, ${night ? 'une étoile après l’autre' : 'le soleil dans le dos jusqu’à midi'}.`, 'Trois jours de mer. Au dernier matin, la montagne éteinte tient l’horizon, et la fumée est toujours là.']
    : [`Tu sors du flot de la passe. Cap sur le levant, ${night ? 'dans le noir' : 'la montagne éteinte dans le dos'}.`, 'Trois jours de mer. Au dernier matin, des mâts penchés sortent de la brume : elle t’a attendu.'];
}

/** Ce qu'on voit en touchant terre. */
export const LANDFALL: Record<Place, { title: string; text: string; button: string }> = {
  grande: { title: 'Terre', text: 'Le radeau glisse par une passe, et la mer se tait d’un coup. Un lagon. Derrière la rivière, la fumée monte droit. Tu n’es pas seul à l’avoir vue arriver.', button: 'Toucher terre' },
  epave: { title: 'L’île à l’épave', text: 'Trois jours, puis la brume, puis la plage où la mer t’avait rendu. Rien n’a bougé. Tout ce que tu y as bâti t’attend.', button: 'Accoster' },
};
