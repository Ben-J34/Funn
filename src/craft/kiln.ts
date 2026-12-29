import { usesOf } from './assemble';
import { BASES, metalOf, type BaseId, type Matter, type Properties } from './matter';
import { fits, type PlanId } from './plans';

/**
 * Ce que fait un four : une chaleur enfermée, bien plus forte qu'un feu ouvert.
 * Comme ailleurs dans ce dossier, tout se lit dans les propriétés et les plans ; aucune matière n'est nommée.
 */
/** Pièces crues, et ce qu'elles deviennent. */
const FIRED: Partial<Record<PlanId, [plan: PlanId, name: string]>> = { potcru: ['pot', 'Pot'], moulecru: ['moule', 'Moule'], coulee: ['fonte', 'Lame de métal'], pate: ['pain', 'Pain'] };
/** Part d'un jour que demande une fournée, et pièces qu'un four contient. */
export const FIRING = 0.05;
export const OVEN_ROOM = 4;

const NOTHING = { frapper: 0, trancher: 0, lier: 0, bruler: 0, eclairer: 0, nourrir: 0 };
/** Terre cuite : dure et cassante, et ce qu'elle avait d'instable s'est tu. */
const hard = (p: Properties): Properties => ({ durete: 0.7, inflammabilite: 0, souplesse: 0.02, vivant: 0, instabilite: p.instabilite * 0.3 });

const metals = (m: Matter) => (Object.entries(m.content) as [BaseId, number][]).filter(([id]) => fits('metal', BASES[id], NOTHING));
/** Chaleur que cette pièce demande : celle du four, ou celle d'un four que l'on attise. */
export const heatOf = (m: Matter): number => (m.plan === 'coulee' ? Math.max(1, ...metals(m).map(([id]) => BASES[id].heat ?? 1)) : m.plan ? 1 : m.heat ?? 1);

/** Ce qui sort du four, ou null si cette chaleur n'y change rien. */
export function bake(m: Matter, heat = 2): Matter | null {
  if (m.fired || heatOf(m) > heat) return null;
  const known = m.plan && FIRED[m.plan];
  if (known) {
    const [plan, name] = known;
    if (plan === 'fonte') return cast(m, name);
    if (plan === 'pain') return { ...m, key: `cuit(${m.key})`, name, plan, masculine: true, mass: m.mass * 0.5, fired: true, keeps: undefined };
    // La lame pressée dans le moule en ressort : il ne doit rien garder d'elle.
    const content = { ...m.content };
    for (const [id, n] of Object.entries(m.keeps?.content ?? {}) as [BaseId, number][]) if (!(content[id] = (content[id] ?? 0) - n)) delete content[id];
    return { ...m, key: `cuit(${m.key})`, name, plan, props: hard(m.props), uses: NOTHING, mass: m.mass * 0.85, content, fired: true, keeps: undefined };
  }
  if (m.melts) return BASES[m.melts];
  if (m.plan || !fits('terre', m, usesOf(m))) return null;
  return { ...m, key: `cuit(${m.key})`, name: 'Brique', props: hard(m.props), uses: undefined, mass: m.mass * 0.85, fired: true };
}

/** Le métal coule et prend la forme du moule : il ne reste que lui, plus dur et plus fin qu'avant. */
function cast(m: Matter, name: string): Matter {
  const metal = metals(m);
  const n = metal.reduce((s, [, k]) => s + k, 0) || 1, mean = (k: 'durete' | 'instabilite') => metal.reduce((s, [id, c]) => s + BASES[id].props[k] * c, 0) / n;
  // Deux métaux différents se tiennent l'un l'autre, d'autant mieux que chacun est ductile.
  const bond = metal.length > 1 ? Math.min(...metal.map(([id]) => BASES[id].props.souplesse)) : 0, of = metalOf(metal.map(([id]) => id));
  const force = mean('durete') + 0.3 * bond;
  return {
    key: `fondu(${metal.map(([id, k]) => `${k}${id}`).sort().join('+')})`, name: name.replace(/ de .*/, ` ${of}`), plan: 'fonte', masculine: false,
    forged: { of, grade: Math.round((1 + (mean('durete') - 0.7) * 4 + 1.8 * bond) * 100) / 100 },
    props: { durete: Math.min(1, 0.6 + 0.4 * force), inflammabilite: 0, souplesse: 0.1, vivant: 0, instabilite: mean('instabilite') * 0.4 },
    uses: { ...NOTHING, frapper: 0.3, trancher: Math.min(1, 0.8 + 0.2 * force) },
    mass: metal.reduce((s, [id, k]) => s + BASES[id].mass * k, 0) * 0.7, content: Object.fromEntries(metal), fired: true,
  };
}

/** Part d'un jour que demande la fumée, bien plus lente que le four. */
export const SMOKING = 0.09;
/** Ce que la fumée fait d'un vivre, cru ou cuit : il sèche, s'allège et nourrit davantage. Null pour tout le reste. */
export function smoke(m: Matter): Matter | null {
  const uses = usesOf(m);
  if (m.smoked || m.plan || !fits('vivre', m, uses)) return null;
  const plain = m.name.replace(/ (crue?|cuite?s?)$/, '');
  return {
    ...m, key: `fume(${m.key})`, name: `${plain} fumé${m.masculine ? '' : 'e'}${/s$/.test(plain) ? 's' : ''}`, mass: m.mass * 0.5, cooked: true, smoked: true,
    props: { ...m.props, vivant: m.props.vivant * (m.cooked ? 0.8 : 0.35), instabilite: m.props.instabilite * 0.1 },
    uses: { ...uses, nourrir: Math.min(1, uses.nourrir * (m.cooked ? 1 : 1.9)), eclairer: 0 },
  };
}
/** Ce que chaque ouvrage à feu fait des pièces qu'on y met, en combien de temps, et combien il en tient. */
export const OVENS: Partial<Record<PlanId, { turn: (m: Matter) => Matter | null; time: number; room: number }>> = {
  four: { turn: bake, time: FIRING, room: OVEN_ROOM },
  fumoir: { turn: smoke, time: SMOKING, room: 6 },
};

/** Un pot plein d'eau douce ; vidé, il redevient ce qu'il était. */
export const filled = (pot: Matter): Matter => ({ ...pot, key: `plein(${pot.key})`, name: 'Pot d’eau', plan: 'eau', mass: pot.mass + 1, keeps: pot });
/** Le même pot, plein de lait. */
export const milked = (pot: Matter): Matter => ({ ...pot, key: `lait(${pot.key})`, name: 'Pot de lait', plan: 'lait', mass: pot.mass + 1, keeps: pot });
/** Une outre et ses gorgées ; vide, elle s'empile avec les neuves. */
export function skinned(m: Matter, gulps: number): Matter {
  const { gulps: _, ...rest } = m, key = m.key.replace(/#g\d$/, '');
  return gulps > 0 ? { ...rest, key: `${key}#g${gulps}`, gulps } : { ...rest, key };
}
