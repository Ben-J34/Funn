import { townEra } from './customs';
import type { Bag } from '../craft/bag';
import type { Matter } from '../craft/matter';
import { fits, type Role } from '../craft/plans';
import { stormAt } from './climate';
import { draw } from './eras';
import { farOf } from './isles';
import { relative, type Relative } from './kin';
import { isDread, isGift, type Sign } from './meeting';
import { boatOf, colonyOf, townSeed, type Boat, type Colony, type Step } from './neighbours';
import { usesOf } from '../craft/assemble';
import { edible } from './voyage';

/**
 * Les voisins viennent à leur tour : ceux des îles que tu as trouvées prennent la mer, passent au large, ou tirent leur pirogue sur ta plage.
 * Sans Three.js. Tout découle du jour et de la graine ; seule l'aide que tu leur donnes compte, et leur île s'en ressent.
 */
export interface Town { /** Rang de l'île. */ n: number; since: number; /** Combien de fois tu leur as donné ce qui leur manquait. */ help: number }
export interface Call {
  /** Leur île, et le jour : jamais deux voiles le même jour. */
  n: number; day: number;
  /** Ils touchent terre, ou passent sans s'arrêter ; `first` : on ne les a encore jamais vus. */
  lands: boolean; first: boolean;
  /** La voile paraît, touche au plus près, puis s'en va. */
  omen: number; from: number; until: number;
  /** Ce qu'ils apportent, et qui n'existe que chez eux. */
  gift: Matter;
  /** Ce qui les porte : leur coque grandit avec leur village. */
  boat: Boat;
}

/** Temps d'approche et durée d'une visite, en jours : une minute et demie, puis quatre minutes et demie. */
export const SAIL = 0.075;
const STAY = 0.225;
/** Un gros temps : personne ne sort. */
const ROUGH = 0.4;

const colony = (seed: number, t: Town): Colony | null => colonyOf(seed, t.n, t.since, t.help);
/** L'heure où une voile toucherait terre ce jour-là, et si la mer le permet. */
const hour = (seed: number, day: number) => day + 0.13 + 0.2 * draw(seed, 61000 + day, 2);
const calm = (seed: number, day: number) => stormAt(hour(seed, day)) <= ROUGH;
/** Ceux qui sont installés depuis assez longtemps pour songer à la mer ; `first` : c'est leur premier jour de beau temps. */
const afloat = (seed: number, towns: readonly Town[], day: number) => towns.flatMap((t) => {
  const c = colony(seed, t);
  if (!c) return [];
  let start = Math.ceil(c.from + 1);
  if (day < start) return [];
  while (start < day && !calm(seed, start)) start++;
  return [{ t, c, first: day === start }];
});

/** La voile de ce jour-là, s'il y en a une. `beacon` : un feu les guide, on ose davantage. `quay` : une place les attend le long d'une jetée. */
export function callOf(seed: number, day: number, towns: readonly Town[], beacon = false, quay = false): Call | null {
  const all = calm(seed, day) ? afloat(seed, towns, day) : [], roll = (k: number) => draw(seed, 61000 + day, k);
  if (!all.length) return null;
  // La première fois, ils viennent voir qui tu es ; ensuite, quand la mer et l'envie s'accordent.
  const fresh = all.find((a) => a.first);
  if (!fresh && roll(0) > (quay ? 0.86 : beacon ? 0.72 : 0.55)) return null;
  const { t, c } = fresh ?? all[Math.floor(roll(1) * all.length)], from = hour(seed, day);
  return { n: t.n, day, lands: !!fresh || roll(3) > (quay ? 0.12 : 0.3), first: !!fresh, omen: from - SAIL, from, until: from + STAY, gift: c.goods[Math.floor(roll(4) * c.goods.length)], boat: boatOf(c, day) };
}

/** Leur couleur : on reconnaît une île à sa voile, d'aussi loin qu'on la voit. */
const DYES: { name: string; rgb: [number, number, number] }[] = [
  { name: 'ocre', rgb: [1.2, 0.72, 0.34] }, { name: 'couleur de brique', rgb: [1.05, 0.44, 0.32] }, { name: 'indigo', rgb: [0.4, 0.56, 1.02] },
  { name: 'vert mousse', rgb: [0.62, 0.88, 0.44] }, { name: 'safran', rgb: [1.35, 1.02, 0.36] }, { name: 'gris de cendre', rgb: [0.7, 0.72, 0.78] },
];
export const colourOf = (seed: number, n: number): (typeof DYES)[number] => DYES[(Math.floor(draw(seed, 61500) * DYES.length) + (n - 1)) % DYES.length];

/** Rang à partir duquel une personne n'est pas d'ici : île, puis place dans sa famille. */
export const AWAY = 100000;
export const isCaller = (n: number): boolean => n >= AWAY;
/** Quelqu'un de cette île, le même là-bas et ici, vêtu de sa couleur. */
export function envoy(seed: number, n: number, k: number): Relative {
  const r = relative(townSeed(seed, `ile-${n}`), k);
  return { ...r, id: `proche-${AWAY + n * 100 + k}-${r.like}`, n: AWAY + n * 100 + k, cloth: colourOf(seed, n).rgb };
}
/** L'époque de ceux qui viennent : celle de leur île. */
export const eraThere = (seed: number, n: number, towns: readonly Town[], days: number): number => {
  const t = towns.find((o) => o.n === n), c = t && colony(seed, t);
  return c ? townEra(c, days) : 1;
};
export const faceOf = (seed: number, rank: number): Relative => envoy(seed, Math.floor((rank - AWAY) / 100), (rank - AWAY) % 100);

/** Ce que demande chaque ouvrage de là-bas : un rôle, jamais une matière. */
const ASKS: Partial<Record<Step, Role[]>> = {
  champ: ['lame', 'vivre'], puits: ['dur', 'lien'], cabane: ['nappe', 'manche'], gens: ['nappe', 'vivre'], atelier: ['dur', 'manche'],
  enclos: ['lien', 'manche'], lampe: ['poix', 'nappe'], four: ['terre', 'dur'], fumoir: ['nappe', 'lien'],
};
const SHOWN: Partial<Record<Role, { sign: Sign; text: string }>> = {
  lame: { sign: 'tranche', text: 'passe le tranchant de sa main sur sa paume' }, vivre: { sign: 'mange', text: 'porte ses doigts réunis à sa bouche' },
  dur: { sign: 'frappe', text: 'cogne son poing dans sa paume, trois fois' }, lien: { sign: 'noue', text: 'noue quelque chose d’invisible, et tire dessus' },
  nappe: { sign: 'etend', text: 'lisse du plat des mains une étendue qui n’est pas là' }, manche: { sign: 'dresse', text: 'dresse devant soi une chose longue et droite' },
  poix: { sign: 'colle', text: 'presse ses paumes l’une contre l’autre, comme si elles ne se décollaient plus' }, terre: { sign: 'petrit', text: 'pétrit le vide' },
};
const DRAWN: Partial<Record<Step, string>> = {
  champ: 'trace des sillons du bout du pied', puits: 'dessine un trou, très profond', cabane: 'joint les mains en pointe au-dessus de sa tête', gens: 'montre des enfants, de plus en plus petits',
  atelier: 'rabote une planche qui n’existe pas', enclos: 'dessine un cercle au sol, et bêle doucement', lampe: 'marche à tâtons, les yeux fermés', four: 'souffle dans ses mains, puis s’en protège', fumoir: 'suspend un poisson dans l’air, et tousse',
};
export interface Lack { role: Role; what: Step; sign: Sign; text: string }
/** Ce qui leur manque ce jour-là : de quoi faire ce que leur île attend ensuite. */
export function lackOf(seed: number, call: Pick<Call, 'n' | 'day'>, towns: readonly Town[]): Lack {
  const t = towns.find((o) => o.n === call.n), left = t ? colony(seed, t)?.stages.filter((s) => s.day > call.day && ASKS[s.what]) ?? [] : [];
  const what = left[0]?.what ?? 'cabane', roles = ASKS[what]!, role = roles[Math.floor(draw(seed, 61200 + call.day, call.n) * roles.length)], { sign, text } = SHOWN[role]!;
  return { role, what, sign, text: `${text}, puis ${DRAWN[what]}` };
}

export type Verdict = 'manque' | 'parure' | 'crainte' | 'non';
/** Ce que vaut une chose tendue : elle répond au manque, elle est belle, elle fait peur, ou elle ne sert pas. */
export const weighed = (m: Matter, lack: Lack): Verdict => (isDread(m) ? 'crainte' : isGift(m) ? 'parure' : fits(lack.role, m, usesOf(m)) ? 'manque' : 'non');

/** Ce qu'il tire du fond de sa coque pour te remercier : toujours une chose de chez lui. */
export const thanks = (call: Call, seed: number, towns: readonly Town[]): Matter => {
  const goods = colony(seed, towns.find((t) => t.n === call.n) ?? { n: call.n, since: 0, help: 0 })?.goods ?? [], other = goods.filter((g) => g.key !== call.gift.key);
  return other[Math.floor(draw(seed, 61300 + call.day) * other.length)] ?? call.gift;
};

/** Repas que l'on garde par personne, choses que l'on accepte, ce que l'on donne pour la route. */
const SPARE = 3, ROOM = 30, FARE = 2;
const count = (b: Bag, ok: (m: Matter) => boolean = () => true) => b.list().reduce((n, s) => n + (ok(s.matter) ? s.count : 0), 0);
/** Une coque plus grande porte davantage. */
const HOLD: Record<Boat, number> = { pirogue: 1, double: 2, voilier: 3 };
export interface Deal { left: Matter | null; many: number; took: Matter | null }
/** La visite finie : une chose de là-bas reste au village, et l'on repart avec de quoi manger s'il y en a de trop. */
export function trade(call: Call, store: Bag, bench: Bag | null, people: number): Deal {
  const to = edible(call.gift) || !bench ? store : bench, left = count(to) < ROOM ? call.gift : null;
  const took = count(store, edible) > SPARE * people + FARE ? store.list().filter((s) => edible(s.matter) && s.count > FARE).sort((a, b) => b.count - a.count || usesOf(b.matter).nourrir - usesOf(a.matter).nourrir)[0]?.matter ?? null : null;
  if (took) store.take([took, took]);
  const many = left ? Math.min(HOLD[call.boat], ROOM - count(to)) : 0;
  for (let i = 0; i < many; i++) to.add(left!);
  return { left, many, took };
}

const place = (seed: number, n: number) => farOf(seed, n).name;
const de = (name: string) => `de ${name}`.replace('de le ', 'du ').replace('de Le ', 'du ');
const VIEW: Record<Boat, string> = { pirogue: 'Une voile', double: 'Une grande voile', voilier: 'Un voilier à la toile' };
const GREETED: Record<Boat, string> = { pirogue: 'Tu la connais.', double: 'Tu connais cette couleur, pas ces deux coques.', voilier: 'Une vraie coque de bois. Ils ont fait du chemin.' };
const ABOARD: Record<Boat, string> = { pirogue: 'en pirogue', double: 'sur deux coques', voilier: 'à la voile' };
/** Ce que l'on se dit en voyant la voile, et ce qu'en garde le journal. */
export const SIGHTED = (seed: number, c: Call): string => (c.lands ? `${VIEW[c.boat]} ${colourOf(seed, c.n).name}, au large. ${c.first ? 'Cap droit sur toi.' : GREETED[c.boat]}` : `${VIEW[c.boat]} ${colourOf(seed, c.n).name} passe au large. Quelqu’un, à bord, regarde ta fumée.`);
export const SHUT = 'La voile ralentit, hésite, puis reprend le large. Rien, ici, ne dit où l’on garde de quoi recevoir.';
export const PASSED = (seed: number, c: Call): string => `Une voile ${colourOf(seed, c.n).name} est passée au large, du côté ${de(place(seed, c.n))}.`;
export const VISITED = (seed: number, c: Call, d: Deal): string => `On est venu ${de(place(seed, c.n))}, ${ABOARD[c.boat]}. ${d.left ? `Au village, ${d.many > 1 ? 'des choses' : 'une chose'} de là-bas : ${d.many > 1 ? `${d.many} × ` : ''}${d.left.name.toLowerCase()}` : 'On a parlé avec les mains'}${d.took ? ', contre de quoi manger en route' : ''}.`;
export const EASED = (seed: number, n: number): string => `Tu as donné ce qui manquait à ceux ${de(place(seed, n))}. Là-bas, l’ouvrage ira plus vite.`;
