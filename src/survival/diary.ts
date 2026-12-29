import { seasonOf, type Season } from './seasons';

/**
 * Le journal : l'île se raconte toute seule, un feuillet par jour où il s'est passé quelque chose.
 * On y revient pour se souvenir ; il ne demande jamais rien. Ni Three.js ni page web.
 */
export const KINDS = ['ere', 'mer', 'saison', 'signe', 'trouve', 'bati', 'vu', 'prise', 'present', 'gens', 'froid'] as const;
export type Kind = (typeof KINDS)[number];
export interface Leaf { day: number; notes: [Kind, string][] }

/** Feuillets gardés, et lignes par feuillet : de quoi relire une longue partie sans alourdir la sauvegarde. */
export const LEAVES = 80;
const NOTES = 24;

const both = (all: string[]): string => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} et ${all.at(-1)}`);
/** Comment chaque sorte de souvenir s'écrit, une fois la journée réunie. */
const TELL: Record<Kind, (all: string[]) => string> = {
  ere: (all) => `Ce jour-là a commencé ${both(all)}.`,
  mer: (all) => all.join(' '),
  saison: (all) => all.at(-1)!,
  signe: (all) => all.join(' '),
  trouve: (all) => `Nouveau au carnet : ${both(all)}.`,
  bati: (all) => `De tes mains : ${both(all)}.`,
  vu: (all) => `Aperçu : ${both(all)}.`,
  prise: (all) => `Au bout de la ligne : ${both(all)}.`,
  present: (all) => `Quelqu’un a laissé pour toi : ${both(all)}.`,
  gens: (all) => all.join(' '),
  froid: () => 'Le froid t’a pris, et la mer t’a rendu. Encore.',
};
const SAID: Record<Season, string> = { claire: 'saison claire', rousse: 'saison rousse', brumes: 'saison des brumes', pluies: 'saison des pluies' };

export class Diary {
  leaves: Leaf[] = [];

  /** Retient un fait du jour ; le même ne s'écrit pas deux fois. */
  note(days: number, kind: Kind, what = ''): void {
    const day = Math.floor(days);
    let leaf = this.leaves.at(-1);
    if (!leaf || leaf.day !== day) {
      this.leaves.push((leaf = { day, notes: [] }));
      if (this.leaves.length > LEAVES) this.leaves.shift();
    }
    if (leaf.notes.length < NOTES && !leaf.notes.some(([k, w]) => k === kind && w === what)) leaf.notes.push([kind, what]);
  }

  /** Du plus récent au plus ancien. */
  pages(): { title: string; lines: string[] }[] {
    return this.leaves.map((leaf) => ({ title: `Jour ${leaf.day + 1}, ${SAID[seasonOf(leaf.day)]}`, lines: tell(leaf) })).reverse();
  }

  /** Ce qu'il faut savoir en revenant : où l'on en était, et ce qui attend. */
  recap(days: number, waiting: string[], era = ''): string {
    const last = this.leaves.at(-1), start = `${era && `${era}. `}Jour ${Math.floor(days) + 1}, ${SAID[seasonOf(days)]}.`;
    const past = last ? ` ${last.day === Math.floor(days) ? 'Aujourd’hui' : last.day === Math.floor(days) - 1 ? 'Hier' : 'La dernière fois'}, ${low(tell(last).slice(-2).join(' '))}` : '';
    return `${start}${past}${waiting.length ? ` ${waiting.join(' ')}` : ''}`;
  }

  toJSON(): Leaf[] {
    return this.leaves;
  }

  restore(v: unknown): void {
    if (!Array.isArray(v)) return;
    this.leaves = (v as Partial<Leaf>[]).flatMap((l) => {
      if (typeof l?.day !== 'number' || !(l.day >= 0) || !Array.isArray(l.notes)) return [];
      const notes = l.notes.filter((n): n is [Kind, string] => Array.isArray(n) && KINDS.includes(n[0]) && typeof n[1] === 'string').slice(0, NOTES).map(([k, w]): [Kind, string] => [k, w.slice(0, 200)]);
      return notes.length ? [{ day: Math.floor(l.day), notes }] : [];
    }).slice(-LEAVES);
  }
}

const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** La journée en phrases, toujours dans le même ordre : le monde d'abord, soi ensuite. */
export function tell({ notes }: Leaf): string[] {
  return KINDS.flatMap((k) => {
    const all = notes.filter(([x]) => x === k).map(([, w]) => w);
    return all.length ? [TELL[k](all)] : [];
  });
}

/** Au matin, une pensée ; une seule par jour, et jamais le premier. */
export const wakes = (days: number, last: number): boolean => days >= 1 && Math.floor(days) > last && days % 1 > 0.06 && days % 1 < 0.5;
