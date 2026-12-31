import type { Sign } from '../survival/meeting';
import { cross, type Goal, type V3 } from './reach';

/**
 * Les gestes des habitants, sans Three.js. Un geste est une suite de poses clés : on dit où sont les mains, ce que fait le corps, et quand.
 * Entre deux poses, une courbe passe sans s'arrêter, sauf là où l'on tient la pose ou rebrousse chemin : c'est ce qui donne l'élan et l'accent.
 *
 * Une main se place par rapport à un repère du corps (la bouche, le cœur…), en longueurs de bras : x vers le dehors, y vers le haut, z devant.
 * Décrite pour la droite, la gauche en est le miroir.
 */
/** Ce que l'on fait sans rien vouloir dire. */
export type Idle = 'etire' | 'visiere' | 'tete' | 'hanches' | 'bras' | 'essuie' | 'chauffe' | 'menton' | 'jointes' | 'dos';
/** Ce que l'on fait en causant. */
export type Chat = 'bavarde' | 'raconte' | 'hausse' | 'compte' | 'designe' | 'rire' | 'grand';
/** Ce que l'on fait un outil en main. */
export type Work = 'cogne' | 'beche' | 'guette' | 'taille';
export type Gesture = Sign | Idle | Chat | Work;

/** Repères du corps, dans celui du buste, au repos. */
export type Mark = 'epaules' | 'bouche' | 'front' | 'oreille' | 'coeur' | 'ventre' | 'cou' | 'hanche';
export interface Frame { /** Longueur du bras, de l'épaule au poignet. */ arm: number; marks: Record<Mark, V3> }
/** Ce que fait le corps. Positif : penché devant, vers la gauche, tourné à gauche, appuyé à gauche, tête baissée. */
const BODY = ['bow', 'lean', 'twist', 'hip', 'crouch', 'nod', 'turn', 'tilt', 'shrug', 'jaw', 'squint', 'heed'] as const;
export type Part = (typeof BODY)[number];
/** Doigts repliés, du pouce à l'auriculaire : 0 tendu, 1 fermé. */
type Fingers = readonly [number, number, number, number, number];
interface Hand { from: Mark; at: V3; palm: V3; tip: V3; elbow: V3; touch: number; form: Fingers }
export interface Key extends Partial<Record<Part, number>> { t: number; r?: Hand; l?: Hand; /** Combien de temps tenir cette pose. */ stay?: number }
interface Act { seconds: number; keys: Key[]; /** Se fait l'outil en main. */ tool?: true }

const FORM = {
  repos: [0.3, 0.2, 0.27, 0.32, 0.36], ouverte: [0, 0, 0, 0, 0], plate: [0.42, 0.06, 0.04, 0.05, 0.08], poing: [0.75, 1, 1, 1, 1], prise: [0.7, 0.82, 0.86, 0.88, 0.9],
  pince: [0.6, 0.62, 0.5, 0.36, 0.28], index: [0.7, 0, 0.92, 0.96, 1], bec: [0.55, 0.5, 0.46, 0.48, 0.55], coupe: [0.2, 0.26, 0.26, 0.28, 0.3], offre: [0, 0.1, 0.12, 0.16, 0.2],
} satisfies Record<string, Fingers>;
export const REST: Fingers = FORM.repos;
const IN: V3 = [-1, 0, 0], UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0], AHEAD: V3 = [0, 0, 1], BACK: V3 = [0, 0, -1];
interface More { form?: keyof typeof FORM; elbow?: V3; touch?: number }
const h = (from: Mark, at: V3, palm: V3, tip: V3, { form = 'plate', elbow = [0.5, -1, -0.35], touch = 0 }: More = {}): Hand => ({ from, at, palm, tip, elbow, touch, form: FORM[form] });
/** Une main refermée sur un manche qui pointe vers `along`. */
const grip = (at: V3, along: V3, more: More = {}, palm: V3 = IN): Hand => h('epaules', at, palm, cross(along, palm), { form: 'prise', ...more });
const e = (x: number, y: number, z: number): V3 => [x, y, z];
const both = (hand: Hand) => ({ r: hand, l: hand });
/** Plusieurs fois de suite, jamais tout à fait pareil : le second est plus petit que le premier. */
const again = (n: number, start: number, period: number, keys: (i: number) => Key[]): Key[] => Array.from({ length: n }, (_, i) => keys(i).map((k) => ({ ...k, t: k.t + start + i * period }))).flat();

const ASK = both(h('epaules', e(0.6, -0.36, 0.56), e(-0.1, 1, 0.3), e(0.75, 0.15, 0.8), { form: 'offre', elbow: e(0.5, -1, -0.5) }));
const WATCH = h('front', e(0.06, 0.085, 0.05), DOWN, e(-1, 0.1, 0.35), { elbow: e(1, -0.2, 0.2), touch: 0.55 });

export const SIGNS: Record<Gesture, Act> = {
  // —— Ce que l'on se dit ——
  salut: { seconds: 2.7, keys: [
    { t: 0, nod: 0, lean: 0, tilt: 0, twist: 0 },
    { t: 0.42, r: h('epaules', e(0.62, 0.36, 0.42), AHEAD, e(0.1, 1, 0), { form: 'ouverte' }), nod: -0.1, twist: 0.08, lean: 0.04, tilt: -0.06, hip: 0.6 },
    ...again(2, 0.42, 0.62, (i) => [{ t: 0.26, r: h('epaules', e(0.82 - i * 0.06, 0.32, 0.42), AHEAD, e(0.55, 1, 0), { form: 'ouverte' }) }, { t: 0.57, r: h('epaules', e(0.46 + i * 0.04, 0.38, 0.44), AHEAD, e(-0.35, 1, 0), { form: 'ouverte' }) }]),
    { t: 1.95, r: h('epaules', e(0.6, 0.34, 0.44), AHEAD, e(0.05, 1, 0), { form: 'ouverte' }), nod: 0.2, bow: 0.06, tilt: -0.08 }, { t: 2.6, nod: 0, bow: 0, twist: 0, lean: 0, tilt: 0, hip: 0 },
  ] },
  oui: { seconds: 1.5, keys: [{ t: 0, nod: 0, bow: 0 }, { t: 0.16, nod: -0.1 }, { t: 0.4, nod: 0.32, bow: 0.05 }, { t: 0.66, nod: -0.02 }, { t: 0.9, nod: 0.22 }, { t: 1.2, nod: 0.02, bow: 0.02 }, { t: 1.5, nod: 0, bow: 0 }] },
  non: { seconds: 2.4, keys: [
    { t: 0, turn: 0, bow: 0 }, { t: 0.36, r: h('epaules', e(-0.12, -0.14, 0.7), AHEAD, e(-0.3, 1, 0.05), { form: 'ouverte' }), turn: 0.36, bow: -0.06, shrug: 0.12 },
    { t: 0.72, r: h('epaules', e(0.5, -0.12, 0.66), AHEAD, e(0.45, 1, 0.05), { form: 'ouverte' }), turn: -0.36 }, { t: 1.08, r: h('epaules', e(-0.08, -0.14, 0.7), AHEAD, e(-0.3, 1, 0.05), { form: 'ouverte' }), turn: 0.3 },
    { t: 1.44, r: h('epaules', e(0.46, -0.12, 0.66), AHEAD, e(0.4, 1, 0.05), { form: 'ouverte' }), turn: -0.24 }, { t: 1.85, turn: 0.05, stay: 0.2, bow: -0.04, shrug: 0.1 }, { t: 2.4, turn: 0, bow: 0, shrug: 0 },
  ] },
  // La paume sur le cœur, la tête qui s'incline ; puis la main s'ouvre vers l'autre.
  coeur: { seconds: 3.3, keys: [
    { t: 0, nod: 0, bow: 0 }, { t: 0.5, r: h('coeur', e(0, 0, 0.02), BACK, e(-1, 0.22, 0), { elbow: e(1, -0.8, 0.1) }), nod: 0, stay: 0.15 },
    { t: 1.15, r: h('coeur', e(0, 0, 0.012), BACK, e(-1, 0.22, 0), { elbow: e(1, -0.8, 0.1) }), nod: 0.36, bow: 0.2, squint: 0.7, stay: 0.55 },
    { t: 2.3, r: h('epaules', e(0.26, -0.42, 0.82), e(0, 1, 0.1), e(0.12, 0.1, 1), { form: 'offre' }), nod: 0.02, bow: 0.08, squint: 0.4, stay: 0.55 }, { t: 3.3, nod: 0, bow: 0, squint: 0 },
  ] },
  encore: { seconds: 2.7, keys: [
    { t: 0, tilt: 0, nod: 0 }, { t: 0.42, r: h('epaules', e(0.22, -0.4, 0.78), UP, AHEAD, { form: 'offre' }), tilt: 0.14, nod: -0.05, bow: 0.06 },
    ...again(3, 0.42, 0.52, () => [{ t: 0.24, r: h('epaules', e(0.22, -0.34, 0.66), e(0, 0.8, -0.6), e(0, 0.6, 0.8), { form: 'prise' }), nod: 0.08 }, { t: 0.5, r: h('epaules', e(0.22, -0.4, 0.8), UP, AHEAD, { form: 'offre' }), nod: -0.04 }]),
    { t: 2.3, tilt: 0.14, nod: 0, bow: 0.06 }, { t: 2.7, tilt: 0, bow: 0 },
  ] },
  // Vif : les mains partent d'abord, le corps recule derrière elles.
  recul: { seconds: 2.4, keys: [
    { t: 0, bow: 0, shrug: 0, turn: 0 }, { t: 0.24, ...both(h('epaules', e(0.24, -0.02, 0.72), AHEAD, e(0.12, 1, -0.1), { form: 'ouverte', elbow: e(1, -0.8, -0.2) })), bow: -0.24, shrug: 0.9, turn: 0.3, crouch: 0.07, jaw: 0.5, nod: 0.05, stay: 0.75 },
    { t: 1.5, ...both(h('epaules', e(0.3, -0.2, 0.68), AHEAD, e(0.12, 1, 0), { form: 'ouverte', elbow: e(1, -0.8, -0.2) })), bow: -0.1, shrug: 0.4, turn: 0, jaw: 0, crouch: 0.03 }, { t: 2.3, bow: 0, shrug: 0, crouch: 0, nod: 0 },
  ] },
  tendre: { seconds: 2.6, keys: [
    { t: 0, bow: 0, nod: 0, heed: 0 }, { t: 0.4, r: h('epaules', e(0.14, -0.52, 0.5), UP, AHEAD, { form: 'coupe' }), heed: 0.9 }, { t: 0.95, r: h('epaules', e(0.12, -0.36, 0.95), UP, AHEAD, { form: 'offre' }), bow: 0.16, heed: 0, tilt: 0.08, stay: 0.3 },
    { t: 1.5, r: h('epaules', e(0.12, -0.32, 0.98), UP, AHEAD, { form: 'offre' }), nod: 0.14, stay: 0.4 }, { t: 2.6, bow: 0, nod: 0, tilt: 0 },
  ] },
  // Les deux paumes ouvertes, les épaules hautes : et toi, en as-tu ?
  demande: { seconds: 2.2, keys: [
    { t: 0, shrug: 0, tilt: 0, nod: 0 }, { t: 0.22, ...both(h('epaules', e(0.22, -0.66, 0.5), e(-0.3, 1, 0), e(0.1, 0, 1), { form: 'offre' })), nod: 0.08 }, { t: 0.6, ...ASK, shrug: 0.75, tilt: 0.2, nod: -0.1, bow: 0.06, stay: 0.85 }, { t: 2.15, shrug: 0, tilt: 0, nod: 0, bow: 0 },
  ] },

  // —— Ce qui manque, mimé grand et loin du corps ——
  // Les poings tournent l'un autour de l'autre, puis tirent d'un coup : le nœud tient.
  noue: { seconds: 3.8, keys: again(2, 0, 1.9, () => [
    { t: 0, heed: 0.9, bow: 0.05, nod: 0 },
    ...[0, 1, 2].map((i): Key => ({ t: 0.22 + i * 0.26, r: h('epaules', e(0.05, i % 2 ? -0.5 : -0.3, i % 2 ? 0.62 : 0.72), BACK, IN, { form: 'pince' }), l: h('epaules', e(0.05, i % 2 ? -0.3 : -0.5, i % 2 ? 0.72 : 0.62), BACK, IN, { form: 'pince' }) })),
    { t: 0.98, ...both(h('epaules', e(0.03, -0.4, 0.66), BACK, IN, { form: 'poing' })), bow: 0.08, stay: 0.1 },
    { t: 1.22, ...both(h('epaules', e(0.56, -0.34, 0.62), BACK, IN, { form: 'poing', elbow: e(1, -0.6, -0.2) })), bow: -0.05, nod: 0.12, shrug: 0.25, heed: 0.2, stay: 0.4 }, { t: 1.88, shrug: 0 },
  ]) },
  // Le tranchant de la main s'abat dans la paume.
  tranche: { seconds: 3.3, keys: [
    { t: 0, heed: 0.6, bow: 0.02, twist: 0 }, { t: 0.35, l: h('epaules', e(0.0, -0.52, 0.66), UP, e(-0.35, 0, 1), { form: 'offre' }) },
    ...again(3, 0, 0.85, (i) => [{ t: 0.42, r: h('epaules', e(0.26, 0.02 - i * 0.03, 0.56), IN, e(-0.1, 0.55, 1)), twist: -0.12, nod: -0.04 }, { t: 0.62, r: h('epaules', e(0.03, -0.44, 0.7), IN, e(-0.2, -0.1, 1)), twist: 0.08, nod: 0.14, bow: 0.09, stay: 0.14 }]),
    { t: 2.75, r: h('epaules', e(0.05, -0.43, 0.7), IN, e(-0.2, -0.05, 1)), heed: 0, nod: 0, stay: 0.4 }, { t: 3.3, bow: 0, twist: 0 },
  ] },
  // Le poing cogne dans la paume, trois fois.
  frappe: { seconds: 3.1, keys: [
    { t: 0, heed: 0.5, bow: 0 }, { t: 0.35, l: h('epaules', e(-0.02, -0.42, 0.6), IN, e(0, 0.25, 1), { form: 'coupe' }) },
    ...again(3, 0, 0.78, () => [{ t: 0.4, r: h('epaules', e(0.52, -0.26, 0.52), IN, e(-0.2, 0.2, 1), { form: 'poing', elbow: e(1, -0.5, -0.3) }), twist: -0.14 }, { t: 0.57, r: h('epaules', e(0.08, -0.42, 0.62), IN, e(-0.4, 0.2, 1), { form: 'poing', elbow: e(1, -0.5, -0.3) }), twist: 0.06, bow: 0.07, nod: 0.1, stay: 0.12 }]),
    { t: 2.6, heed: 0, nod: 0, bow: 0.04 }, { t: 3.1, twist: 0, bow: 0 },
  ] },
  // Les mains en conque devant la bouche ; on se penche, on souffle longuement, la chose vit.
  souffle: { seconds: 3.7, keys: again(2, 0, 1.75, () => [
    { t: 0.4, ...both(h('bouche', e(0.07, -0.06, 0.2), e(-0.8, 0.5, -0.2), e(-0.2, 0.55, 0.9), { form: 'coupe' })), bow: -0.05, shrug: 0.35, nod: -0.08, jaw: 0.25, heed: 0.5 },
    { t: 0.85, ...both(h('bouche', e(0.09, -0.1, 0.24), e(-0.7, 0.7, -0.2), e(-0.2, 0.4, 1), { form: 'coupe' })), bow: 0.26, shrug: 0, nod: 0.16, jaw: 0.18, squint: 0.5, stay: 0.5 },
    { t: 1.7, ...both(h('bouche', e(0.2, -0.16, 0.3), e(-0.5, 0.85, 0), e(0, 0.35, 1), { form: 'offre' })), bow: 0.05, nod: 0, jaw: 0, squint: 0 },
  ]) },
  // Les paumes glissent à plat, du milieu vers le large.
  etend: { seconds: 3.6, keys: again(2, 0, 1.75, () => [
    { t: 0.32, ...both(h('epaules', e(0.06, -0.52, 0.72), DOWN, e(-0.2, 0.05, 1))), heed: 0.7, bow: 0.12, nod: 0.05 },
    { t: 1.05, ...both(h('epaules', e(0.78, -0.5, 0.58), DOWN, e(0.45, 0.05, 1), { elbow: e(1, -0.6, -0.4) })), bow: 0.07, nod: -0.02, heed: 0.1, stay: 0.22 },
    { t: 1.6, ...both(h('epaules', e(0.4, -0.38, 0.64), e(0, -1, 0.35), e(0.1, 0.2, 1))) },
  ]) },
  // Un poing après l'autre, de tout le poids du dos.
  petrit: { seconds: 3.6, keys: [
    { t: 0, heed: 0.8, bow: 0.1 },
    ...again(4, 0.3, 0.72, (i) => [{ t: 0, r: h('epaules', e(0.12, -0.24, 0.52), DOWN, e(-0.25, -0.35, 1), { form: 'prise' }), l: h('epaules', e(0.1, -0.6, 0.72), DOWN, e(-0.25, -0.2, 1), { form: 'poing' }), twist: 0.16, bow: 0.22, lean: 0.05 }, { t: 0.36, r: h('epaules', e(0.1, -0.6, 0.72), DOWN, e(-0.25, -0.2, 1), { form: 'poing' }), l: h('epaules', e(0.12, -0.24, 0.52), DOWN, e(-0.25, -0.35, 1), { form: 'prise' }), twist: -0.16, bow: 0.24 - i * 0.01, lean: -0.05 }]),
    { t: 3.35, twist: 0, lean: 0, bow: 0.1 }, { t: 3.6, bow: 0 },
  ] },
  // Prendre un rien entre deux doigts, le lever à la lumière, le poser au cou.
  pince: { seconds: 3.9, keys: [
    { t: 0, heed: 0.6, nod: 0, l: h('epaules', e(0.02, -0.62, 0.52), UP, e(-0.6, 0, 1), { form: 'coupe' }) }, { t: 0.45, r: h('epaules', e(0.04, -0.48, 0.58), DOWN, e(-0.4, -1, 0.3), { form: 'bec', touch: 1 }), l: h('epaules', e(0.02, -0.62, 0.52), UP, e(-0.6, 0, 1), { form: 'coupe' }), heed: 1, bow: 0.1 },
    { t: 0.75, r: h('epaules', e(0.04, -0.56, 0.58), DOWN, e(-0.4, -1, 0.3), { form: 'pince', touch: 1 }), stay: 0.12 },
    { t: 1.45, r: h('epaules', e(0.22, 0.24, 0.66), IN, e(-0.2, 1, 0.2), { form: 'pince', touch: 1 }), heed: 1, bow: -0.04, tilt: 0.12, squint: 0.5, stay: 0.65 },
    { t: 2.65, r: h('cou', e(0.03, -0.06, 0.05), BACK, e(-0.8, 0.5, -0.2), { form: 'pince', touch: 1, elbow: e(1, -0.7, 0) }), l: h('cou', e(0.05, -0.05, 0.05), BACK, e(-0.8, 0.5, -0.2), { form: 'pince', touch: 1, elbow: e(1, -0.7, 0) }), heed: 0, tilt: -0.06, nod: 0.1, squint: 0.3, stay: 0.7 }, { t: 3.9, nod: 0, tilt: 0, bow: 0, squint: 0 },
  ] },
  // Une main sur le ventre creux, l'autre porte à la bouche.
  mange: { seconds: 3.5, keys: [
    { t: 0, nod: 0, jaw: 0, heed: 0 }, { t: 0.4, l: h('ventre', e(0.02, 0, 0.015), BACK, e(-1, 0, 0.1), { elbow: e(1, -0.5, -0.4) }) },
    ...again(3, 0, 1, () => [{ t: 0.42, r: h('epaules', e(0.12, -0.42, 0.62), e(-0.3, 1, 0), e(-0.1, 0.35, 1), { form: 'bec' }), nod: 0.1, jaw: 0, heed: 0.4 }, { t: 0.72, r: h('bouche', e(0.02, 0.02, 0.03), e(-0.25, 0, -1), e(-1, 0.35, -0.35), { form: 'bec', touch: 0.85, elbow: e(1, -0.7, 0.15) }), nod: 0.02, jaw: 0.55, heed: 0, stay: 0.12 }, { t: 0.98, jaw: 0.05 }]),
    { t: 1.2, l: h('ventre', e(-0.08, 0.05, 0.015), BACK, e(-1, 0.1, 0.1), { elbow: e(1, -0.5, -0.4) }) }, { t: 1.8, l: h('ventre', e(0.05, -0.05, 0.015), BACK, e(-1, -0.1, 0.1), { elbow: e(1, -0.5, -0.4) }) }, { t: 2.5, l: h('ventre', e(-0.05, 0.03, 0.015), BACK, e(-1, 0, 0.1), { elbow: e(1, -0.5, -0.4) }) },
    { t: 3.2, nod: 0.06, tilt: 0.1 }, { t: 3.5, tilt: 0, nod: 0 },
  ] },
  // Une main par-dessus l'autre le long d'une perche, jusqu'à la montrer tout entière.
  dresse: { seconds: 3.9, keys: [
    { t: 0, nod: 0.1, bow: 0.08 },
    { t: 0.38, r: h('epaules', e(-0.02, -0.4, 0.66), e(-1, 0, 0), e(-0.2, 0, 1), { form: 'prise' }), l: h('epaules', e(0.0, -0.72, 0.62), IN, e(-0.2, 0, 1), { form: 'prise' }), heed: 0.6 },
    { t: 0.95, l: h('epaules', e(0.0, -0.1, 0.66), IN, e(-0.2, 0.1, 1), { form: 'prise' }), bow: 0 }, { t: 1.0, r: h('epaules', e(-0.02, -0.4, 0.66), IN, e(-0.2, 0, 1), { form: 'prise' }) },
    { t: 1.55, r: h('epaules', e(-0.02, 0.3, 0.62), IN, e(-0.2, 0.2, 1), { form: 'prise' }), nod: -0.12 }, { t: 1.6, l: h('epaules', e(0.0, -0.1, 0.66), IN, e(-0.2, 0.1, 1), { form: 'prise' }) },
    { t: 2.25, r: h('epaules', e(0.08, 0.86, 0.38), DOWN, e(-0.6, 0.1, 0.8), { form: 'plate', elbow: e(1, 0, 0) }), l: h('epaules', e(0.0, -0.16, 0.66), IN, e(-0.2, 0.1, 1), { form: 'prise' }), nod: -0.34, bow: -0.08, heed: 0, hip: 0.5, stay: 0.85 },
    { t: 3.5, nod: 0, bow: 0, hip: 0 }, { t: 3.9, heed: 0 },
  ] },
  // Les paumes sont collées : on tire, elles reviennent d'un coup.
  colle: { seconds: 3.7, keys: again(2, 0, 1.75, () => [
    { t: 0.38, ...both(h('epaules', e(0.02, -0.34, 0.68), IN, e(-0.05, 0.45, 1))), heed: 0.8, bow: 0.03, stay: 0.12 },
    { t: 1.05, ...both(h('epaules', e(0.2, -0.3, 0.64), IN, e(-0.45, 0.3, 1), { form: 'coupe', elbow: e(1, -0.3, -0.3) })), shrug: 0.45, bow: -0.06, squint: 0.7, nod: 0.06, stay: 0.14 },
    { t: 1.32, ...both(h('epaules', e(0.02, -0.34, 0.68), IN, e(-0.05, 0.45, 1))), shrug: 0, bow: 0.06, squint: 0, nod: -0.04, heed: 0.1, stay: 0.3 },
  ]) },
  // Creuser un trou, y plonger les yeux.
  creuse: { seconds: 3.6, keys: [
    ...again(2, 0, 1.05, () => [{ t: 0.36, ...both(h('epaules', e(0.1, -0.5, 0.72), e(-0.2, -0.4, -1), e(-0.2, -1, 0.3), { form: 'coupe' })), bow: 0.18, crouch: 0.08, heed: 0.8 }, { t: 0.62, ...both(h('epaules', e(0.08, -0.86, 0.6), e(-0.2, 0.4, -1), e(-0.2, -0.5, 1), { form: 'coupe' })), bow: 0.42, crouch: 0.2 }, { t: 0.95, ...both(h('epaules', e(0.3, -0.34, 0.6), e(-0.3, 1, -0.2), e(0.2, 0.2, 1), { form: 'coupe' })), bow: 0.1, crouch: 0.06, twist: 0.2 }]),
    { t: 2.7, r: h('epaules', e(0.05, -0.95, 0.5), IN, e(-0.1, -1, 0.35), { form: 'index', touch: 1 }), l: h('epaules', e(0.3, -0.7, 0.4), DOWN, e(0, 0, 1)), bow: 0.34, crouch: 0.14, nod: 0.2, heed: 0.4, twist: 0, stay: 0.45 }, { t: 3.6, bow: 0, crouch: 0, nod: 0, heed: 0 },
  ] },
  // Les doigts joints en pointe au-dessus de la tête : un toit.
  toit: { seconds: 3.4, keys: [
    { t: 0, nod: 0 }, { t: 0.5, ...both(h('epaules', e(0.5, -0.05, 0.6), IN, e(-0.1, 1, 0), { elbow: e(1, -0.5, 0) })), nod: 0, stay: 0.2 },
    { t: 1.2, ...both(h('front', e(0.01, 0.42, 0.2), e(-0.6, -1, 0), e(-1, 0.75, 0.05), { elbow: e(1, 0.1, 0.1), touch: 1 })), nod: -0.16, stay: 0.8 },
    { t: 2.55, ...both(h('front', e(0.5, 0.05, 0.16), e(-0.6, -1, 0), e(-0.6, 0.8, 0), { elbow: e(1, 0, 0) })), nod: 0 }, { t: 3.0, ...both(h('epaules', e(0.62, -0.4, 0.4), IN, e(0, -0.4, 1))) }, { t: 3.4, nod: 0 },
  ] },
  // Une joue sur les mains jointes.
  dort: { seconds: 3.3, keys: [
    { t: 0, tilt: 0 }, { t: 0.6, r: h('oreille', e(0.0, -0.16, 0.12), e(-0.6, 0.7, -0.2), e(-0.05, 0.6, -0.8), { elbow: e(0.5, -1, 0.3) }), l: h('epaules', e(-0.22, -0.56, 0.4), UP, e(-1, 0, 0.2), { elbow: e(0.7, -1, 0) }), tilt: 0.42, nod: 0.12, squint: 2.6, lean: -0.08, hip: 0.5, stay: 1.8 }, { t: 2.9, tilt: 0, nod: 0, squint: 0, lean: 0, hip: 0 },
  ] },
  boit: { seconds: 3.3, keys: [
    { t: 0, nod: 0, bow: 0 }, { t: 0.5, ...both(h('epaules', e(0.06, -0.62, 0.66), e(-0.4, 1, 0), e(-0.25, 0.1, 1), { form: 'coupe' })), bow: 0.22, heed: 0.8, stay: 0.1 },
    { t: 1.2, ...both(h('bouche', e(0.06, -0.09, 0.1), e(-0.4, 1, -0.1), e(-0.4, 0.4, 0.6), { form: 'coupe' })), bow: 0, heed: 0, jaw: 0.25 }, { t: 1.55, ...both(h('bouche', e(0.06, -0.05, 0.08), e(-0.4, 0.8, -0.5), e(-0.4, 0.7, 0.4), { form: 'coupe' })), nod: -0.3, bow: -0.06, stay: 0.6 },
    { t: 2.75, ...ASK, nod: 0, jaw: 0, tilt: 0.12, shrug: 0.4, stay: 0.2 }, { t: 3.3, tilt: 0, shrug: 0 },
  ] },
  // Grand comme ça.
  grand: { seconds: 3, keys: [
    { t: 0, tilt: 0 }, { t: 0.42, ...both(h('epaules', e(0.2, -0.38, 0.72), IN, e(0, 0.15, 1))), heed: 0.5 }, { t: 0.95, ...both(h('epaules', e(0.62, -0.32, 0.62), IN, e(0.1, 0.15, 1), { elbow: e(1, -0.6, -0.4) })), heed: 0, nod: -0.08, squint: 0.3, stay: 0.4 },
    { t: 1.75, ...both(h('epaules', e(0.84, -0.26, 0.5), IN, e(0.25, 0.2, 1), { elbow: e(1, -0.6, -0.4) })), jaw: 0.3, bow: -0.06, shrug: 0.3, stay: 0.6 }, { t: 3, jaw: 0, bow: 0, nod: 0, squint: 0, shrug: 0 },
  ] },

  // —— Le travail ——
  ramasser: { seconds: 2.2, keys: [
    { t: 0, bow: 0, crouch: 0, heed: 0 }, { t: 0.72, r: h('epaules', e(0.05, -0.98, 0.42), e(-0.2, -0.6, -0.6), e(-0.1, -1, 0.35), { form: 'offre', touch: 0.6 }), l: h('epaules', e(0.22, -0.78, 0.36), e(-0.2, -1, 0), e(-0.3, -0.3, 1)), bow: 0.72, crouch: 0.34, nod: -0.05, heed: 0.6, hip: -0.5 },
    { t: 1.02, r: h('epaules', e(0.05, -0.98, 0.42), e(-0.2, -0.6, -0.6), e(-0.1, -1, 0.35), { form: 'prise', touch: 0.6 }), bow: 0.74, crouch: 0.35, stay: 0.08 },
    { t: 1.75, r: h('epaules', e(0.16, -0.62, 0.52), e(-0.4, 0.9, 0), e(-0.2, 0, 1), { form: 'prise' }), bow: 0.05, crouch: 0.02, heed: 0.8, hip: 0 }, { t: 2.2, bow: 0, crouch: 0, heed: 0.3 },
  ] },
  // L'outil monte lentement, et retombe d'un coup ; tout le corps le suit.
  cogne: { seconds: 4.2, tool: true, keys: [
    { t: 0, heed: 0.3, bow: 0.1, l: h('epaules', e(0.1, -0.7, 0.62), DOWN, e(-0.35, -0.1, 1), { form: 'coupe' }) },
    ...again(3, 0, 1.38, () => [
      { t: 0.62, r: grip(e(0.4, 0.26, 0.2), e(-0.1, 0.75, -0.65), { elbow: e(1, -0.3, -0.2) }), twist: -0.3, bow: -0.06, hip: -0.5, nod: 0.12, shrug: 0.2 }, { t: 0.8, r: grip(e(0.42, 0.3, 0.14), e(-0.1, 0.6, -0.8), { elbow: e(1, -0.3, -0.2) }), twist: -0.32 },
      { t: 1.03, r: grip(e(0.12, -0.56, 0.78), e(-0.15, 0.12, 1)), twist: 0.16, bow: 0.34, crouch: 0.09, hip: 0.4, nod: 0.02, shrug: 0 }, { t: 1.14, r: grip(e(0.14, -0.5, 0.76), e(-0.15, 0.3, 1)), bow: 0.3, stay: 0.1 },
    ]),
  ] },
  beche: { seconds: 4.4, tool: true, keys: [
    { t: 0, bow: 0.3, crouch: 0.08, heed: 0.4 },
    ...again(3, 0, 1.45, () => [
      { t: 0.66, r: grip(e(0.3, 0.12, 0.34), e(-0.1, 0.9, -0.3), { elbow: e(1, -0.5, -0.2) }), l: h('epaules', e(-0.04, -0.2, 0.48), IN, e(-0.3, 0.4, 0.8), { form: 'prise' }), bow: 0.08, twist: -0.24, crouch: 0.02, nod: 0.12 },
      { t: 0.98, r: grip(e(0.14, -0.72, 0.68), e(-0.1, -0.15, 1)), l: h('epaules', e(0, -0.8, 0.5), IN, e(-0.3, -0.5, 0.8), { form: 'prise' }), bow: 0.6, twist: 0.12, crouch: 0.16, nod: -0.12, stay: 0.1 },
      { t: 1.28, r: grip(e(0.14, -0.7, 0.42), e(-0.1, 0.1, 1)), l: h('epaules', e(0, -0.74, 0.3), IN, e(-0.3, -0.3, 0.8), { form: 'prise' }), bow: 0.5 },
    ]),
  ] },
  // À petits coups, sur ce que tient l'autre main.
  taille: { seconds: 3.6, tool: true, keys: [
    { t: 0, heed: 0.8, bow: 0.16, l: h('epaules', e(0.02, -0.62, 0.56), UP, e(-0.5, 0, 1), { form: 'prise' }) },
    ...again(4, 0, 0.86, (i) => [{ t: 0.46, r: grip(e(0.2, -0.3 + (i % 2) * 0.05, 0.46), e(-0.4, 0.5, 0.8)), twist: -0.08 }, { t: 0.66, r: grip(e(0.12, -0.6, 0.64), e(-0.4, -0.15, 1)), twist: 0.05, nod: 0.05, stay: 0.06 }, { t: 0.8, l: h('epaules', e(0.02 + (i % 2) * 0.03, -0.62, 0.56), e(i % 2 ? 0.4 : -0.2, 1, 0), e(-0.5, 0, 1), { form: 'prise' }) }]),
  ] },
  guette: { seconds: 5.5, tool: true, keys: [
    { t: 0, turn: 0, crouch: 0 }, { t: 0.6, r: grip(e(0.36, -0.3, 0.46), UP), l: WATCH, crouch: 0.07, bow: 0.1, turn: 0.32, squint: 0.6, hip: 0.6, stay: 0.9 }, { t: 2.9, turn: -0.38, twist: -0.1, stay: 0.9 }, { t: 4.6, turn: 0.05, twist: 0, bow: 0.12, stay: 0.4 }, { t: 5.5, turn: 0, squint: 0, crouch: 0, bow: 0 },
  ] },

  // —— Se donner une contenance ——
  etire: { seconds: 4, keys: [
    { t: 0, bow: 0 }, { t: 0.7, ...both(h('front', e(0.04, 0.3, 0.12), e(0, 1, 0.2), IN, { elbow: e(1, 0, 0), form: 'prise' })), bow: 0.02, nod: 0 }, { t: 1.6, r: h('epaules', e(0.12, 1.02, 0.02), UP, e(-1, 0.1, 0), { elbow: e(1, 0, -0.3) }), l: h('epaules', e(0.12, 1.02, 0.02), UP, e(-1, 0.1, 0), { elbow: e(1, 0, -0.3) }), bow: -0.24, nod: -0.24, jaw: 0.7, squint: 1.8, lean: 0.12, stay: 0.5 },
    { t: 2.6, ...both(h('epaules', e(0.5, 0.82, 0.12), AHEAD, e(0.1, 1, 0.1), { elbow: e(1, -0.2, -0.3) })), lean: -0.12, bow: -0.14, jaw: 0 }, { t: 3.1, ...both(h('epaules', e(0.8, 0.1, 0.05), DOWN, e(1, 0.1, 0.1), { elbow: e(0.5, -1, -0.5) })), bow: 0, nod: 0, squint: 0, lean: 0 }, { t: 4, shrug: 0 },
  ] },
  visiere: { seconds: 4.6, keys: [{ t: 0, turn: 0 }, { t: 0.55, r: WATCH, bow: 0.08, squint: 0.7, turn: 0.28, hip: -0.6, stay: 0.9 }, { t: 2.6, turn: -0.3, twist: -0.12, stay: 0.8 }, { t: 4, turn: 0, twist: 0, bow: 0.02 }, { t: 4.6, squint: 0, hip: 0, bow: 0 }] },
  tete: { seconds: 2.9, keys: [
    { t: 0, tilt: 0 }, ...again(4, 0.42, 0.4, (i) => [{ t: 0, r: h('oreille', e(0.02, 0.12, -0.04), IN, e(-0.4, 0.7, -0.5), { form: 'prise', touch: 0.9, elbow: e(1, 0, 0.35) }), tilt: 0.16, nod: 0.12 }, { t: 0.2, r: h('oreille', e(0.02, 0.05 + i * 0.01, -0.07), IN, e(-0.4, 0.7, -0.5), { form: 'coupe', touch: 0.9, elbow: e(1, 0, 0.35) }) }]), { t: 2.1, squint: 0.4, shrug: 0.2 }, { t: 2.9, tilt: 0, nod: 0, squint: 0, shrug: 0 },
  ] },
  hanches: { seconds: 7, keys: [{ t: 0, bow: 0 }, { t: 0.6, ...both(h('hanche', e(0.02, 0, 0.02), IN, e(-0.35, -0.75, 0.75), { elbow: e(1, 0, -0.55) })), bow: -0.06, hip: 0.4 }, { t: 3.5, hip: -0.5, bow: -0.02, lean: 0.03 }, { t: 6.4, bow: -0.05, lean: 0 }, { t: 7, hip: 0, bow: 0 }] },
  bras: { seconds: 9, keys: [{ t: 0, bow: 0 }, { t: 0.65, r: h('epaules', e(-0.3, -0.42, 0.36), BACK, e(-1, 0.2, 0), { form: 'coupe', elbow: e(0.8, -1, 0.1) }), l: h('epaules', e(-0.26, -0.54, 0.4), BACK, e(-1, 0, -0.1), { form: 'coupe', elbow: e(0.8, -1, 0.1) }), bow: -0.03, shrug: 0.12, hip: 0.5 }, { t: 5, hip: -0.4, bow: 0.02 }, { t: 9, bow: 0, shrug: 0, hip: 0 }] },
  menton: { seconds: 6.5, keys: [
    { t: 0, tilt: 0 }, { t: 0.7, l: h('epaules', e(-0.2, -0.62, 0.34), BACK, e(-1, 0, 0), { elbow: e(0.8, -1, 0) }), r: h('bouche', e(0.0, -0.075, 0.02), e(-0.3, 0.3, -1), e(-0.35, 0.85, -0.2), { form: 'bec', touch: 0.85, elbow: e(0.5, -1, 0.2) }), tilt: 0.12, nod: 0.08, bow: 0.04, hip: 0.6 },
    { t: 3.4, tilt: -0.05, nod: 0.02, turn: 0.12 }, { t: 5.6, turn: 0, tilt: 0.08 }, { t: 6.5, tilt: 0, nod: 0, bow: 0, hip: 0 },
  ] },
  jointes: { seconds: 9, keys: [{ t: 0, nod: 0 }, { t: 0.7, r: h('epaules', e(0.0, -0.84, 0.34), BACK, e(-0.75, -0.6, 0.1), { form: 'coupe' }), l: h('epaules', e(-0.03, -0.86, 0.38), BACK, e(-0.75, -0.55, 0), { form: 'coupe' }), hip: 0.4 }, { t: 5, hip: -0.5, nod: 0.03 }, { t: 9, hip: 0, nod: 0 }] },
  dos: { seconds: 9, keys: [{ t: 0, bow: 0 }, { t: 0.8, r: h('epaules', e(0.02, -0.8, -0.34), BACK, e(-1, -0.4, 0), { form: 'coupe', elbow: e(1, -0.3, -0.6) }), l: h('epaules', e(-0.02, -0.76, -0.38), BACK, e(-1, -0.3, 0), { form: 'prise', elbow: e(1, -0.3, -0.6) }), bow: -0.03, hip: 0.3 }, { t: 5, hip: -0.4 }, { t: 9, bow: 0, hip: 0 }] },
  essuie: { seconds: 2.8, keys: [
    { t: 0, nod: 0 }, { t: 0.55, r: h('front', e(-0.14, 0.07, 0.03), e(0, 0, 1), e(-1, 0.15, 0.1), { elbow: e(1, -0.2, 0.5), touch: 0.3 }), nod: 0.14, squint: 1.6 }, { t: 1.25, r: h('front', e(0.2, 0.06, 0.0), e(0.2, 0, 1), e(-1, 0.3, -0.1), { elbow: e(1, -0.2, 0.3), touch: 0.3 }), nod: 0.04, turn: -0.08 },
    { t: 1.75, r: h('epaules', e(0.62, -0.42, 0.42), DOWN, e(0.5, -0.4, 0.8), { form: 'offre' }), bow: -0.05, jaw: 0.35, squint: 0, nod: -0.06, turn: 0 }, { t: 2.8, jaw: 0, bow: 0, nod: 0 },
  ] },
  chauffe: { seconds: 5.4, keys: [
    { t: 0, bow: 0 }, { t: 0.6, ...both(h('epaules', e(0.2, -0.52, 0.76), e(0, -0.5, 1), e(-0.1, 0.8, 0.6), { form: 'ouverte' })), bow: 0.14, shrug: 0.3, stay: 0.9 },
    ...again(4, 2, 0.42, () => [{ t: 0, r: h('epaules', e(0.02, -0.42, 0.52), IN, e(-0.1, 0.5, 1)), l: h('epaules', e(0.02, -0.52, 0.6), IN, e(-0.1, 0.5, 1)) }, { t: 0.21, r: h('epaules', e(0.02, -0.52, 0.6), IN, e(-0.1, 0.5, 1)), l: h('epaules', e(0.02, -0.42, 0.52), IN, e(-0.1, 0.5, 1)) }]),
    { t: 4.2, ...both(h('epaules', e(0.18, -0.54, 0.78), e(0, -0.5, 1), e(-0.1, 0.8, 0.6), { form: 'ouverte' })), shrug: 0.15, stay: 0.7 }, { t: 5.4, bow: 0, shrug: 0 },
  ] },

  // —— Causer ——
  bavarde: { seconds: 2.9, keys: [
    { t: 0, nod: 0, tilt: 0 }, { t: 0.42, r: h('epaules', e(0.22, -0.42, 0.6), e(-0.5, 0.8, 0.2), e(0, 0.3, 1), { form: 'offre' }), nod: -0.05, tilt: 0.08, jaw: 0.25 }, { t: 0.7, r: h('epaules', e(0.26, -0.56, 0.68), e(-0.3, 1, 0), e(0.1, 0, 1), { form: 'offre' }), nod: 0.12, jaw: 0.05 },
    { t: 1.15, r: h('epaules', e(0.4, -0.38, 0.58), e(-0.4, 0.8, 0.2), e(0.2, 0.35, 1), { form: 'offre' }), nod: -0.03, tilt: -0.06, jaw: 0.3 }, { t: 1.42, r: h('epaules', e(0.42, -0.54, 0.64), UP, e(0.3, 0, 1), { form: 'offre' }), nod: 0.1, jaw: 0.08 }, { t: 2.1, r: h('epaules', e(0.3, -0.56, 0.6), UP, e(0.15, 0, 1), { form: 'offre' }), nod: 0, tilt: 0.05, jaw: 0.12, stay: 0.2 }, { t: 2.9, jaw: 0, tilt: 0 },
  ] },
  raconte: { seconds: 3.8, keys: [
    { t: 0, bow: 0, twist: 0 }, { t: 0.5, ...both(h('epaules', e(0.18, -0.46, 0.62), IN, e(0, 0.2, 1), { form: 'offre' })), bow: 0.1, jaw: 0.2, squint: 0.3 }, { t: 1.1, ...both(h('epaules', e(0.62, -0.12, 0.56), e(-0.5, 0.6, 0.5), e(0.3, 0.7, 0.8), { form: 'ouverte', elbow: e(1, -0.8, -0.3) })), bow: -0.08, jaw: 0.45, nod: -0.1, squint: 0, shrug: 0.3, stay: 0.2 },
    { t: 1.8, r: h('epaules', e(0.1, -0.4, 0.74), DOWN, e(-0.5, 0, 1)), l: h('epaules', e(0.4, -0.56, 0.5), UP, e(0, 0, 1), { form: 'offre' }), twist: 0.16, jaw: 0.1, nod: 0.05, shrug: 0 }, { t: 2.4, r: h('epaules', e(0.7, -0.3, 0.6), e(-0.2, -0.4, 1), e(0.6, 0.3, 0.8), { form: 'ouverte' }), twist: -0.14, jaw: 0.3 }, { t: 3.1, ...ASK, twist: 0, tilt: 0.12, jaw: 0.05, stay: 0.2 }, { t: 3.8, tilt: 0, jaw: 0, bow: 0 },
  ] },
  hausse: { seconds: 1.9, keys: [{ t: 0, shrug: 0, tilt: 0 }, { t: 0.4, ...both(h('epaules', e(0.42, -0.56, 0.46), UP, e(0.7, 0.1, 0.7), { form: 'offre', elbow: e(0.6, -1, -0.5) })), shrug: 1, tilt: -0.2, nod: 0.04, jaw: 0.08, stay: 0.45 }, { t: 1.3, shrug: 0.05, tilt: -0.05 }, { t: 1.9, shrug: 0, tilt: 0, nod: 0 }] },
  // Un doigt après l'autre, dans la paume.
  compte: { seconds: 3.6, keys: [
    { t: 0, heed: 0.7, l: h('epaules', e(0.08, -0.34, 0.6), e(-0.2, 0.3, -1), e(-0.35, 1, 0.2), { form: 'ouverte' }) }, { t: 0.4, l: h('epaules', e(0.08, -0.34, 0.6), e(-0.2, 0.3, -1), e(-0.35, 1, 0.2), { form: 'ouverte' }), nod: 0 },
    ...again(3, 0.45, 0.7, (i) => [{ t: 0, r: h('epaules', e(0.2, -0.16, 0.62), e(-0.6, 0, -0.6), e(-0.8, 0.2, 0.2), { form: 'index', touch: 1 }) }, { t: 0.3, r: h('epaules', e(0.0 - i * 0.03, -0.14 + i * 0.03, 0.62), e(-0.6, 0, -0.6), e(-0.9, -0.1, 0.1), { form: 'index', touch: 1 }), nod: 0.12, jaw: 0.2, stay: 0.1 }, { t: 0.55, nod: 0, jaw: 0.04 }]),
    { t: 2.95, r: h('epaules', e(0.36, -0.5, 0.6), UP, e(0.3, 0, 1), { form: 'offre' }), heed: 0, tilt: 0.12, stay: 0.2 }, { t: 3.6, tilt: 0, jaw: 0 },
  ] },
  // Le bras tendu vers la chose, les yeux qui y vont et reviennent.
  designe: { seconds: 3.2, keys: [
    { t: 0, bow: 0, nod: 0 }, { t: 0.35, r: h('epaules', e(0.28, -0.1, 0.5), e(-0.6, -0.8, 0), e(0, 0.3, 1), { form: 'index' }) }, { t: 0.7, r: h('epaules', e(0.3, 0.05, 1.12), e(-0.6, -0.8, 0), e(0, 0.08, 1), { form: 'index' }), bow: 0.1, hip: -0.5 }, { t: 0.95, r: h('epaules', e(0.3, 0.02, 1.06), e(-0.6, -0.8, 0), e(0, 0.06, 1), { form: 'index' }) }, { t: 1.3, r: h('epaules', e(0.3, 0.06, 1.14), e(-0.6, -0.8, 0), e(0, 0.08, 1), { form: 'index' }), stay: 1.1 }, { t: 2.0, nod: 0.12 }, { t: 2.3, nod: 0 }, { t: 3.2, bow: 0, hip: 0 },
  ] },
  rire: { seconds: 2.6, keys: [
    { t: 0, jaw: 0, nod: 0 }, { t: 0.35, r: h('ventre', e(0.02, 0.06, 0.02), BACK, e(-1, 0.1, 0.1), { elbow: e(1, -0.5, -0.4) }), jaw: 0.7, nod: -0.24, bow: -0.1, squint: 1.2, shrug: 0.2 },
    ...again(4, 0.45, 0.3, (i) => [{ t: 0, shrug: 0.05, jaw: 0.7 - i * 0.08, bow: 0.02 + i * 0.03 }, { t: 0.15, shrug: 0.55 - i * 0.08, jaw: 0.5 - i * 0.06, bow: 0.08 + i * 0.03 }]), { t: 1.6, nod: 0.16, tilt: 0.1 }, { t: 2.1, nod: -0.02, bow: 0, jaw: 0.2, squint: 0.7 }, { t: 2.6, jaw: 0, squint: 0, shrug: 0, tilt: 0, nod: 0 },
  ] },
};

/** Ce que porte une piste de main, dans l'ordre : place, paume, doigts, coude, contact, cinq doigts. */
const HAND = 18;
export type Track = { t: number[]; v: number[]; m: number[] };
interface Score { body: (Track | null)[]; r: Track[] | null; l: Track[] | null }

/** Des pentes telles que la courbe ne dépasse jamais une pose : nulles là où elle s'arrête ou rebrousse chemin. */
function track(points: [number, number][]): Track {
  const p = [...points].sort((a, b) => a[0] - b[0]).filter((x, i, all) => !i || x[0] - all[i - 1][0] > 1e-3), t = p.map((x) => x[0]), v = p.map((x) => x[1]);
  const d = t.slice(1).map((x, i) => (v[i + 1] - v[i]) / (x - t[i]));
  const m = t.map((_, i) => (i === 0 || i === t.length - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return { t, v, m };
}
export function at({ t, v, m }: Track, x: number): number {
  if (x <= t[0]) return v[0];
  const n = t.length - 1;
  if (x >= t[n]) return v[n];
  let i = 0;
  while (x > t[i + 1]) i++;
  const w = t[i + 1] - t[i], k = (x - t[i]) / w, k2 = k * k, k3 = k2 * k;
  return v[i] * (2 * k3 - 3 * k2 + 1) + m[i] * w * (k3 - 2 * k2 + k) + v[i + 1] * (3 * k2 - 2 * k3) + m[i + 1] * w * (k3 - k2);
}
const flat = (hand: Hand, { arm, marks }: Frame): number[] => {
  const o = marks[hand.from];
  // Les repères du corps sont notés du côté droit, vers le dehors.
  return [o[0] + hand.at[0] * arm, o[1] + hand.at[1] * arm, o[2] + hand.at[2] * arm, ...hand.palm, ...hand.tip, ...hand.elbow, hand.touch, ...hand.form];
};
/** Le geste, mis à la mesure d'un corps. */
export function score(sign: Gesture, frame: Frame): Score {
  const { keys } = SIGNS[sign], spread = <T>(pick: (k: Key) => T | undefined): [number, T][] => keys.flatMap((k) => {
    const got = pick(k);
    return got === undefined ? [] : k.stay ? [[k.t, got], [k.t + k.stay, got]] as [number, T][] : [[k.t, got]] as [number, T][];
  });
  const hand = (side: 'r' | 'l'): Track[] | null => {
    const all = spread((k) => (k[side] ? flat(k[side]!, frame) : undefined));
    return all.length ? Array.from({ length: HAND }, (_, i) => track(all.map(([t, v]) => [t, v[i]]))) : null;
  };
  return { body: BODY.map((c) => { const all = spread((k) => k[c]); return all.length ? track(all) : null; }), r: hand('r'), l: hand('l') };
}
export type Moves = Record<Part, number>;
/** Le corps part un peu avant les mains, la tête un rien après lui. */
const LEAD: Partial<Record<Part, number>> = { bow: 0.05, twist: 0.07, hip: 0.08, crouch: 0.05, lean: 0.04 };
export function bodyAt(s: Score, t: number): Moves {
  return Object.fromEntries(BODY.map((c, i) => [c, s.body[i] ? at(s.body[i]!, t + (LEAD[c] ?? 0)) : 0])) as Moves;
}
/** La main traîne derrière le bras : sa place d'abord, puis la paume, puis les doigts. */
export function handAt(tracks: Track[], t: number): number[] {
  return tracks.map((c, i) => at(c, i < 3 || i > 8 ? t : t - 0.045));
}
/** De la piste d'une main à ce que demande le bras de ce côté. */
export function goalOf(v: number[], side: 1 | -1): Goal & { form: number[] } {
  const p = (i: number): V3 => [v[i] * side, v[i + 1], v[i + 2]];
  return { at: p(0), palm: p(3), tip: p(6), elbow: p(9), touch: v[12], form: v.slice(13, 18) };
}
