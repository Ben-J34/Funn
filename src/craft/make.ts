import type { Matter, Use } from './matter';
import { ROLE_INFO, type PlanId, type Role } from './plans';

/**
 * La facture d'un outil : ce que valent ensemble les pièces qu'on y a mises. Sans nommer de matière : chaque rôle dit ce qu'il attend,
 * et l'outil vaut surtout ce que vaut sa pièce la plus faible.
 */
export interface Make {
  /** De 0 à 1. */
  score: number;
  /** Le rôle qui pèche, s'il tire le reste vers le bas. */
  weak?: Role;
}

type Uses = Record<Use, number>;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Seul ce que l'on prend en main pour travailler se juge ainsi. */
const JUDGED: PlanId[] = ['cognee', 'pic', 'coupecoupe', 'hache', 'lance', 'couteau', 'canne', 'masse', 'houe', 'pelle', 'torche', 'rame', 'hamecon', 'faucille'];

/** Ce qu'une matière vaut dans un rôle ; ce qui n'est pas dit compte pour honnête. */
const WORTH: Partial<Record<Role, (m: Matter, u: Uses) => number>> = {
  lame: (m, u) => (m.forged ? worthOfMetal(m.forged.grade) : (u.trancher - 0.6) / 0.4),
  fonte: (m) => worthOfMetal(m.forged?.grade ?? 1),
  verre: () => 1,
  // Ce qui cogne : dur, et lourd.
  dur: (m) => 0.5 * m.props.durete + 0.35 * m.mass,
  // Un bon manche est léger, et plie un peu au lieu de sonner dans le poignet.
  manche: (m) => 0.55 + 0.9 * (0.6 - m.mass) + 0.7 * Math.min(m.props.souplesse, 0.25),
  lien: (_, u) => (u.lier - 0.5) / 0.35,
  crochet: (m) => m.make?.score ?? 0.6,
};
const worthOfMetal = (grade: number) => 0.75 + 0.3 * (grade - 1);
/** Ce qui travaille compte double. */
const HEAD: Role[] = ['lame', 'fonte', 'verre', 'dur', 'crochet'];

export function judge(plan: PlanId, seats: readonly Role[], parts: readonly Matter[], usesOf: (m: Matter) => Uses): Make | null {
  if (!JUDGED.includes(plan)) return null;
  const marks = parts.map((m, i) => clamp(WORTH[seats[i]]?.(m, usesOf(m)) ?? 0.7)), load = seats.map((r) => (HEAD.includes(r) ? 2 : 1));
  const mean = marks.reduce((s, v, i) => s + v * load[i], 0) / load.reduce((a, b) => a + b, 0), low = Math.min(...marks);
  const score = Math.round((0.6 * mean + 0.4 * low) * 100) / 100;
  return mean - low > 0.12 ? { score, weak: seats[marks.indexOf(low)] } : { score };
}

const STEPS = [0.58, 0.74, 0.9];
const WORDS = ['rustique', 'solide', 'soignée', 'magistrale'];
/** Degré de facture, de 0 à 3. */
export const rankOfMake = (m: Make): number => STEPS.filter((s) => m.score >= s).length;
/** Un outil d'avant, dont on ne sait rien, vaut ce qu'il valait. */
const over = (m: Matter): number => (m.make ? m.make.score - 0.55 : 0);
/** Ce que la facture ajoute à la force d'un coup, et au temps que tient l'outil. */
export const might = (m: Matter): number => 1 + 0.75 * over(m);
export const stamina = (m: Matter): number => 1 + 1.6 * over(m);

/** La facture en une phrase, et ce qui la bride. */
export function makeState(m: Make | undefined): string | null {
  if (!m) return null;
  const n = rankOfMake(m);
  return `Facture ${WORDS[n]}${m.weak && n < WORDS.length - 1 ? ` ; point faible : ${ROLE_INFO[m.weak].name}` : ''}`;
}
