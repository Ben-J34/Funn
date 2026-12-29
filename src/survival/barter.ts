import { assemble } from '../craft/assemble';
import { cross } from '../craft/breed';
import { bake } from '../craft/kiln';
import { BASES, type Matter } from '../craft/matter';
import { draw } from './eras';
import type { Happening } from './events';
import { isDread, worth } from './meeting';

/**
 * Le troc de passage : une natte sur la plage, trois choses dessus, et personne. Sans Three.js.
 * On propose ce que l'on tient contre l'une d'elles. Pas de monnaie : ce qui a demandé du travail vaut plus que ce qui se ramasse.
 */
export interface Good { matter: Matter; /** Venu de loin : multiplie ce qu'on en demande. */ rare: number }

const B = BASES, made = (...p: Matter[]) => assemble(p).item;
const cord = made(B.liane, B.liane), chip = made(B.silex, B.pierre), mould = bake(made(B.argile, chip))!;
const cast = (a: Matter, b: Matter) => bake(made(mould, a, b))!;
/** Ce que les pirogues apportent, et à partir de quelle époque : toujours un peu d'avance sur ce que l'on sait faire. */
const CARGO: { from: number; matter: () => Matter; rare: number }[] = [
  { from: 0, matter: () => B.sel, rare: 1.7 }, { from: 0, matter: () => B.nacre, rare: 1.9 }, { from: 0, matter: () => B.obsidienne, rare: 2 }, { from: 0, matter: () => B.toile, rare: 1.7 },
  { from: 0, matter: () => made(B.nacre, B.nacre, B.liane), rare: 0.85 }, { from: 0, matter: () => bake(made(B.argile, B.argile))!, rare: 1.5 },
  { from: 1, matter: () => B.cuivre, rare: 2.1 }, { from: 1, matter: () => B.loupe, rare: 2.2 }, { from: 1, matter: () => B.fer, rare: 2.2 },
  { from: 2, matter: () => B.etain, rare: 2.2 }, { from: 2, matter: () => cast(B.cuivre, B.cuivre), rare: 1.3 }, { from: 2, matter: () => B.etain, rare: 2 },
  { from: 3, matter: () => B.rouge, rare: 2 }, { from: 3, matter: () => cast(B.cuivre, B.etain), rare: 1.4 }, { from: 3, matter: () => made(cast(B.cuivre, B.etain), B.bois, cord), rare: 1 },
  { from: 4, matter: () => B.ferbrut, rare: 2.4 }, { from: 5, matter: () => cast(B.ferbrut, B.ferbrut), rare: 1.5 }, { from: 5, matter: () => B.etoile, rare: 3 },
];
/** Semences d'ailleurs : une plante connue, changée par un autre sol. */
const SEEDS = [B.igname, B.baies, B.liane], SOILS = [B.algue, B.bois, B.chair, B.bambou, B.palourde];

/** Ce qui est sur la natte ce jour-là : une chose de l'époque, une plus courante, une semence ou une rareté. */
export function stall(h: Happening, seed: number, era: number, far: readonly Matter[] = []): Good[] {
  const roll = (k: number) => draw(seed, 1200 + h.n, k), open = CARGO.filter((c) => c.from <= era + 1);
  const newest = open.filter((c) => c.from >= Math.min(5, era)), out: Good[] = [];
  const add = (matter: Matter, rare: number) => !out.some((g) => g.matter.key === matter.key) && out.push({ matter, rare });
  const from = (list: typeof CARGO, k: number) => {
    const c = list[Math.floor(roll(k) * list.length)];
    add(c.matter(), c.rare * (0.85 + 0.3 * roll(k + 50)));
  };
  if (newest.length) from(newest, 1);
  if (roll(2) < 0.5) add(cross(SEEDS[Math.floor(roll(3) * SEEDS.length)], SOILS[Math.floor(roll(4) * SOILS.length)], 0.4 + 0.6 * roll(5)), 1.9);
  // Les pirogues passent aussi par les îles où d'autres se sont installés.
  if (far.length && roll(6) < 0.6) add(far[Math.floor(roll(7) * far.length)], 1.6);
  for (let k = 10; out.length < 3 && k < 40; k++) from(open, k);
  return out;
}

/** Une matière brute, même modeste, a fait tout ce chemin : elle ne se donne pas. */
export const price = (g: Good): number => Math.max(1, worth(g.matter)) * g.rare;

/** La réponse à une offre. `fair` : ce qu'elle vaut face à ce qui est demandé. Rien n'est pris si l'échange ne se fait pas. */
export function haggle(offer: Matter, g: Good, charm = 1): { done: boolean; text: string } {
  if (isDread(offer) && !g.matter.props.instabilite) return { done: false, text: 'Au large, on a reculé dans la pirogue. Pas cela.' };
  if (offer.key === g.matter.key) return { done: false, text: 'La même chose contre la même chose. Au large, on a ri, peut-être.' };
  const fair = (worth(offer) * charm) / price(g);
  return fair >= 1 ? { done: true, text: 'Au large, une main se lève. C’est juste.' }
    : { done: false, text: fair > 0.8 ? 'Au large, une main hésite. Il s’en faut de peu.' : fair > 0.5 ? 'Au large, personne ne bouge. Il faudrait une chose où l’on ait mis plus de travail.' : 'Au large, on détourne la tête. C’est loin du compte.' };
}
