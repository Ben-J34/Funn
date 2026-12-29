import { usesOf } from '../craft/assemble';
import type { Bag } from '../craft/bag';
import type { Matter } from '../craft/matter';
import { ROLE_INFO, rolesOf, type Role } from '../craft/plans';
import { draw } from './eras';

/**
 * Les grands ouvrages : ce qu'aucune paire de bras ne ferait seule. Sans Three.js, sans nommer de matière.
 * Le village plante des piquets ; chacun apporte ce qui convient, puis on hisse ensemble. Toi aussi, si tu veux.
 * D'abord une halle, une tour à feu et un moulin, dans un ordre à lui ; ensuite, des mâts sculptés, toujours un de plus.
 * À part, un port : dès qu'un premier ouvrage est debout et qu'un ponton a donné le goût de l'eau.
 */
export type WorkKind = 'halle' | 'vigie' | 'moulin' | 'port' | 'mat';
/** Une assise : ce qu'il faut réunir, puis l'effort pour la dresser, en journées d'une personne. */
export interface Course { needs: [Role, number][]; toil: number }
const COURSES: Record<Exclude<WorkKind, 'mat'>, Course[]> = {
  halle: [{ needs: [['manche', 8], ['lien', 4]], toil: 1 }, { needs: [['manche', 6], ['lien', 6]], toil: 1 }, { needs: [['nappe', 10]], toil: 0.8 }, { needs: [['dur', 6], ['manche', 4]], toil: 0.6 }],
  vigie: [{ needs: [['dur', 10]], toil: 0.8 }, { needs: [['manche', 8], ['lien', 6]], toil: 1.2 }, { needs: [['manche', 6], ['lien', 4]], toil: 1 }, { needs: [['dur', 4], ['poix', 3]], toil: 0.5 }],
  port: [{ needs: [['manche', 10], ['dur', 6]], toil: 1.2 }, { needs: [['manche', 10], ['lien', 6]], toil: 1.2 }, { needs: [['manche', 4], ['lien', 6]], toil: 0.8 }, { needs: [['manche', 4], ['nappe', 2], ['poix', 2]], toil: 0.6 }],
  moulin: [{ needs: [['dur', 8], ['terre', 6]], toil: 1 }, { needs: [['manche', 8], ['lien', 4]], toil: 1 }, { needs: [['nappe', 6]], toil: 0.6 }, { needs: [['manche', 4], ['nappe', 4], ['lien', 4]], toil: 1 }],
};
/** Le rang du port, loin des autres : ceux des mâts déjà dressés ne bougent pas. */
export const PORT = 90000;
const FIRST: WorkKind[] = ['halle', 'vigie', 'moulin'];

/** Ce que sera le énième grand ouvrage de cette partie, à partir de zéro. */
export function kindAt(seed: number, n: number): WorkKind {
  if (n === PORT) return 'port';
  if (n >= FIRST.length) return 'mat';
  const left = [...FIRST];
  let kind = left[0];
  for (let k = 0; k <= n; k++) [kind] = left.splice(Math.floor(draw(seed, 47000, k) * left.length), 1);
  return kind;
}
/** Le rang d'un mât parmi les mâts, à partir de zéro. */
export const mastRank = (n: number): number => (n === PORT ? 0 : Math.max(0, n - FIRST.length));
export function coursesOf(seed: number, n: number): Course[] {
  const kind = kindAt(seed, n);
  if (kind !== 'mat') return COURSES[kind];
  // Chaque mât demande un peu plus que le précédent, sans jamais devenir une corvée.
  const more = Math.min(6, Math.floor(mastRank(n) / 2));
  return [{ needs: [['manche', 3 + more], ['dur', 2]], toil: 0.8 + more * 0.1 }, { needs: [['lien', 2 + Math.ceil(more / 2)], ['nappe', 1]], toil: 0.5 }];
}

/** Un chantier ouvert. */
export interface Yard {
  n: number; x: number; z: number; yaw: number; stage: number; got: number[]; toil: number;
  /** On le démonte pour le rebâtir ailleurs, assise après assise. */
  down?: true;
  /** Ses pièces viennent de l'ancien : tout est déjà là. */
  kept?: true;
}
/** Un ouvrage debout. */
export interface Landmark { n: number; x: number; z: number; yaw: number }

/** Ce que chacun apporte par jour quand il s'y met. */
const LOAD = 3;
/** Ce que vaut un coup de main, en journées. */
export const HAND = 0.06;

export const missing = (seed: number, y: Yard): [Role, number][] => y.down || y.kept ? [] : coursesOf(seed, y.n)[y.stage].needs.map(([r, n], i): [Role, number] => [r, n - y.got[i]]).filter(([, n]) => n > 0);
/** Tout est là : il ne reste qu'à hisser. */
export const gathered = (seed: number, y: Yard): boolean => missing(seed, y).length === 0;
/** Rien n'est encore posé : on peut arracher les piquets. */
export const untouched = (y: Yard): boolean => !y.down && y.stage === 0 && (y.kept ? y.toil <= 0 : y.got.every((n) => n === 0));

/** Le temps de voir où l'on replante les piquets, avant que tous s'y mettent. */
const PAUSE = -0.6;
const full = (seed: number, n: number, stage: number): number[] => (coursesOf(seed, n)[stage]?.needs ?? []).map(([, k]) => k);
/** Un ouvrage debout que l'on va descendre. Rien ne se perd : ses pièces l'attendent. */
export const lowering = (seed: number, { n, x, z, yaw }: Landmark): Yard => ({ n, x, z, yaw, stage: coursesOf(seed, n).length, got: [], toil: 0, down: true });
/** Le même, à dresser à sa nouvelle place. */
export const moved = (seed: number, { n, x, z, yaw }: Landmark): Yard => ({ n, x, z, yaw, stage: 0, got: full(seed, n, 0), toil: PAUSE, kept: true });

/** Ajoute une pièce ; faux si elle ne sert à rien ici. Ce qui est instable n'entre dans aucun mur. */
export function bring(seed: number, y: Yard, m: Matter): boolean {
  if (y.down || y.kept || m.props.instabilite > 0.5) return false;
  const can = rolesOf(m, usesOf(m)), { needs } = coursesOf(seed, y.n)[y.stage], i = needs.findIndex(([r, n], k) => y.got[k] < n && can.includes(r));
  if (i < 0) return false;
  y.got[i]++;
  return true;
}

export type Turn = 'assise' | 'fini' | 'descend' | 'defait' | null;
/** Hisse, si tout est là. */
export function heave(seed: number, y: Yard, by: number): Turn {
  if (!gathered(seed, y)) return null;
  const all = coursesOf(seed, y.n);
  y.toil += by;
  if (y.down) {
    // Défaire va deux fois plus vite que faire.
    if (y.toil < all[y.stage - 1].toil / 2) return null;
    y.toil = 0;
    y.stage--;
    y.got = full(seed, y.n, y.stage);
    return y.stage ? 'descend' : 'defait';
  }
  if (y.toil < all[y.stage].toil) return null;
  y.toil = 0;
  y.stage++;
  y.got = y.kept ? full(seed, y.n, y.stage) : (all[y.stage]?.needs ?? []).map(() => 0);
  return y.stage >= all.length ? 'fini' : 'assise';
}

/** Un moment de travail à `hands` personnes : on porte, puis on hisse. `part` garde ce qui n'a pas fait une pièce entière. */
export function together(seed: number, y: Yard, hands: number, span: number, part: { left: number }, bench: Bag | null): Turn {
  if (gathered(seed, y)) return heave(seed, y, hands * span);
  part.left += hands * span * LOAD;
  for (; part.left >= 1; part.left--) {
    const open = missing(seed, y);
    if (!open.length) break;
    // Ce qui attend sur l'établi d'abord, sans le vider ; sinon, on va le chercher.
    const spare = bench?.list().find((s) => s.count > 4 && !s.matter.plan && rolesOf(s.matter, usesOf(s.matter)).some((r) => open.some(([o]) => o === r)))?.matter;
    if (spare && bring(seed, y, spare)) {
      bench!.take([spare]);
      continue;
    }
    y.got[coursesOf(seed, y.n)[y.stage].needs.findIndex(([, n], i) => y.got[i] < n)]++;
  }
  return null;
}

/** Ce qu'il manque, dit en rôles. */
export const tally = (seed: number, y: Yard): string => missing(seed, y).map(([r, n]) => `${n} ${n > 1 ? ROLE_INFO[r].many : ROLE_INFO[r].name}`).join(', ');

export const TITLES: Record<WorkKind, string> = { halle: 'la halle', vigie: 'la tour à feu', moulin: 'le moulin', port: 'le port', mat: 'un mât sculpté' };
/** Ce que l'on voit quand les piquets apparaissent. On ne dit pas ce que ce sera. */
export const STAKES: Record<WorkKind, string> = {
  halle: 'Des piquets, ce matin, en un long rectangle. Quelqu’un le parcourt à grands pas et montre le ciel.',
  vigie: 'Quatre piquets serrés, et des pierres déjà en tas. Ils regardent tous en l’air, puis vers le large.',
  moulin: 'Un cercle tracé à la corde. Quelqu’un lève un doigt mouillé et sourit au vent.',
  port: 'Des piquets jusque dans l’eau. Quelqu’un y marche, mouillé à la taille, et mesure le fond avec ses jambes.',
  mat: 'Un seul piquet, planté bien droit, et le village autour. On te fait une place.',
};
export const DONE: Record<WorkKind, string> = {
  halle: 'La halle est debout. On y a mangé tous ensemble, la première fois sans se serrer. Il peut pleuvoir.',
  vigie: 'Un feu brûle en haut de la tour. Du large, on doit le voir à une journée de mer.',
  moulin: 'Les ailes ont hésité, puis elles sont parties. Ce qui nourrissait trois bouches en nourrit quatre.',
  port: 'Le port est fini. Une coque s’y balance déjà, et la place d’en face est libre. Elle ne le restera pas.',
  mat: 'Le mât est dressé. Chacun y a taillé un signe, et ton couteau a laissé le sien.',
};

const count = (v: unknown, high: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= high;
const placed = <T extends Landmark>(o: Partial<T> | undefined): o is Partial<T> & Landmark => !!o && count(o.n, 1e5) && Number.isInteger(o.n) && Math.abs(o.x!) < 1e3 && Math.abs(o.z!) < 1e3 && Number.isFinite(o.yaw);
export function readWorks(v: unknown): Landmark[] {
  return Array.isArray(v) ? v.filter((o: Partial<Landmark> | undefined, i, all): o is Landmark => placed<Landmark>(o) && all.findIndex((q) => q?.n === o.n) === i).map(({ n, x, z, yaw }) => ({ n, x, z, yaw })) : [];
}
/** Relit un chantier. La graine n'est pas encore connue : `fitYard` le remet à la mesure de son plan. */
export function readYard(v: unknown): Yard | undefined {
  const o = v as Partial<Yard> | undefined;
  if (!placed<Yard>(o) || !count(o.stage, 9) || !Array.isArray(o.got) || !o.got.every((n) => count(n, 99)) || typeof o.toil !== 'number' || !(o.toil >= PAUSE && o.toil <= 99)) return undefined;
  return { n: o.n, x: o.x, z: o.z, yaw: o.yaw, stage: Math.floor(o.stage), got: o.got.map(Math.floor), toil: o.toil, ...(o.down ? { down: true as const } : o.kept && { kept: true as const }) };
}
export function fitYard(seed: number, y: Yard): Yard {
  const all = coursesOf(seed, y.n), stage = Math.min(y.stage, all.length - 1);
  if (y.down) return { ...y, stage: Math.max(1, Math.min(y.stage, all.length)) };
  if (y.kept) return { ...y, stage, got: full(seed, y.n, stage) };
  return { ...y, stage, got: all[stage].needs.map(([, n], i) => Math.min(n, y.got[i] ?? 0)) };
}
