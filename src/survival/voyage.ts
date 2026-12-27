import { usesOf } from '../craft/assemble';
import type { Stack } from '../craft/bag';
import type { RaftState } from '../craft/raft';
import { familyOf } from '../craft/sort';
import { WEST } from './climate';

/** Quitter l'île. Sans Three.js : ce qu'il faut pour passer la barre, et ce qu'on en raconte ensuite. */
export const BAR = 165;
/** De quoi manger pendant la traversée, en portions pleines. */
export const RATIONS = 5;
/** Ouverture du passage : au-delà, le courant ramène. */
const GAP = 0.8;

export type Obstacle = 'cap' | 'elan' | 'courant' | 'vivres' | 'temps';

/** Ce qui se mange dans le sac, en portions ; ce qui remue encore ne compte pas. */
export function rations(stacks: readonly Stack[]): number {
  return stacks.reduce((n, { matter: m, count }) => n + (familyOf(m) === 'vivre' && m.props.instabilite < 0.5 ? usesOf(m).nourrir * count : 0), 0);
}

/** Première raison pour laquelle la mer renvoie le radeau, ou null si la voie est libre. `x`, `z` : place du radeau, l'île au centre. */
export function obstacle(s: { raft: RaftState; x: number; z: number; food: number; clouds: number }): Obstacle | null {
  if (!s.raft.helm) return 'cap';
  if (!s.raft.sails) return 'elan';
  if ((s.x * WEST[0] + s.z * WEST[1]) / (Math.hypot(s.x, s.z) || 1) < GAP) return 'courant';
  if (s.food < RATIONS) return 'vivres';
  return s.clouds > 0.35 ? 'temps' : null;
}

export const REFUSALS: Record<Obstacle, string> = {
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
