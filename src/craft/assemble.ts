import { PROPERTIES, USES, pieceCount, type BaseId, type Matter, type Properties, type Property, type Use } from './matter';
import { judge } from './make';
import { castOf, fits, planOf, servings, type Plan } from './plans';
import { plainKey } from './wear';

/**
 * Assemblage libre. RÈGLE D'OR : ce fichier ne connaît que des propriétés.
 * Aucun nom de matière, aucune recette ; ajouter une matière ne demande rien ici.
 */
export const MAX_PARTS = 4;
/** Au-delà, l'objet devient trop encombrant pour être repris dans un assemblage. */
export const MAX_PIECES = 12;

export const EFFECTS = ['embrasement', 'detonation', 'croissance', 'resonance', 'levitation'] as const;
export type EffectKind = (typeof EFFECTS)[number];

export interface Effect {
  kind: EffectKind;
  /** 0 à 1. */
  power: number;
}

export interface Assembly {
  item: Matter;
  /** Tenue de l'ensemble, 0 (se défait) à 1. */
  cohesion: number;
  uses: Record<Use, number>;
  /** Usage dominant, ou null si l'objet n'est bon à rien. */
  use: Use | null;
  effect: Effect | null;
  /** Objet reconnu dans l'arbre des créations, ou null pour une trouvaille sans nom. */
  plan: Plan | null;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Grandeurs qui émergent du mélange, calculées paire par paire. */
interface Tension {
  mean: Properties;
  max: Properties;
  cohesion: number;
  /** Dur contre dur : éclats, étincelles. */
  shock: number;
  /** Écart de dureté : manche contre tête, coque contre cœur. */
  contrast: number;
  /** Pièce rigide et légère, qui fait levier. */
  lever: number;
  mass: number;
}

export function analyse(parts: readonly Matter[]): Tension {
  if (parts.length === 0) throw new Error('Assemblage vide');
  const mean = {} as Properties;
  const max = {} as Properties;
  // La première pièce est le cœur : elle compte davantage, donc l'ordre a un sens.
  const weights = parts.map((p, i) => Math.sqrt(p.mass) * (i === 0 ? 1.4 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  for (const k of PROPERTIES) {
    mean[k] = parts.reduce((s, p, i) => s + p.props[k] * weights[i], 0) / total;
    max[k] = Math.max(...parts.map((p) => p.props[k]));
  }
  let binding = 0;
  let shock = 0;
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i].props;
      const b = parts[j].props;
      // Un lien souple tient d'autant mieux qu'il enserre quelque chose de rigide.
      binding = Math.max(binding, a.souplesse * (0.35 + 0.65 * b.durete), b.souplesse * (0.35 + 0.65 * a.durete));
      shock = Math.max(shock, a.durete * b.durete);
    }
  }
  const contrast = max.durete - Math.min(...parts.map((p) => p.props.durete));
  // Le vivant instable ronge ses propres attaches.
  const cohesion = clamp01(0.12 + binding * 0.95 - mean.instabilite * mean.vivant * 0.35);
  const lever = Math.max(...parts.map((p) => p.props.durete * (1 - p.props.durete) * 4 * (1 - p.props.souplesse)));
  return { mean, max, cohesion, shock, contrast, lever, mass: parts.reduce((s, p) => s + p.mass, 0) };
}

function deriveProps(t: Tension): Properties {
  const { mean, max, cohesion, contrast } = t;
  return {
    // Bien lié, l'ensemble frappe comme sa pièce la plus dure.
    durete: clamp01(lerp(mean.durete, max.durete, cohesion * 0.6)),
    inflammabilite: clamp01(mean.inflammabilite * (1.15 - 0.4 * mean.durete)),
    souplesse: clamp01(mean.souplesse * (1 - 0.35 * mean.durete)),
    vivant: clamp01(mean.vivant * (1 - 0.3 * mean.inflammabilite)),
    // Des pièces mal tenues travaillent ; une trace d'instable contamine le reste.
    instabilite: clamp01(mean.instabilite + 0.25 * max.instabilite * max.vivant + 0.2 * contrast * (1 - cohesion)),
  };
}

function deriveUses(p: Properties, t: Tension): Record<Use, number> {
  return {
    frapper: clamp01(t.max.durete * t.cohesion * (0.25 + 1.0 * t.lever) * (0.75 + 0.2 * t.mass)),
    trancher: clamp01(t.shock * (1.05 - 0.75 * p.souplesse)),
    lier: clamp01(p.souplesse * (1.15 - p.durete) * (0.55 + 0.6 * t.cohesion) * (1.15 - p.instabilite)),
    bruler: clamp01(p.inflammabilite * (1.25 - 0.55 * p.souplesse) * (1.1 - 0.3 * p.vivant)),
    eclairer: clamp01(p.vivant * p.instabilite * 1.35),
    nourrir: clamp01(p.vivant * (1.45 - p.instabilite) * (1.1 - p.durete) * (1.2 - 0.8 * p.inflammabilite)),
  };
}

/** Aptitudes d'une matière, brute ou assemblée. */
export function usesOf(m: Matter): Record<Use, number> {
  return m.uses ?? deriveUses(m.props, analyse([m]));
}

/** Portions que donne ce qu'on mange : au plus une pour une matière, davantage pour un plat préparé ou un gros poisson. */
export const portionsOf = (m: Matter): number => (m.plan ? servings(m.plan) * (m.cooked ? 2 : 1) : usesOf(m).nourrir * (m.smoked ? 1.5 : 1) * (m.flesh ?? 1));

/** Le feu apaise le vivant et le rend nourrissant. Null si rien ne s'y prête. */
export function cook(m: Matter): Matter | null {
  const uses = usesOf(m);
  // Un plat dans son pot : chaud, il nourrit double.
  if (m.plan && m.keeps && !m.cooked && portionsOf(m)) return { ...m, key: `cuit(${m.key})`, name: `${m.name} chaud`, cooked: true };
  if (m.cooked || m.plan || uses.nourrir < 0.4 || m.props.vivant < 0.5) return null;
  const { props } = m;
  return {
    ...m, key: `cuit(${m.key})`, name: m.name.replace(/ crue$/, '') + (m.masculine ? ' cuit' : /es$/.test(m.name) ? ' cuites' : ' cuite'), cooked: true,
    props: { ...props, vivant: props.vivant * 0.4, instabilite: props.instabilite * 0.15 },
    uses: { ...uses, nourrir: clamp01(uses.nourrir * 1.9), eclairer: 0 },
  };
}

/** Bruit stable tiré de la composition : même mélange, même surprise ; on peut donc l'apprendre. */
function temperament(parts: readonly Matter[]): (salt: number) => number {
  let h = 2166136261;
  for (const p of parts) {
    for (const k of PROPERTIES) h = Math.imul(h ^ Math.round(p.props[k] * 1000), 16777619);
  }
  return (salt) => {
    let x = Math.imul(h ^ (salt * 0x9e3779b9), 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
}

const EFFECT_THRESHOLD = 0.4;
const STABLE = 0.5;

function effectScores(p: Properties, t: Tension): Record<EffectKind, number> {
  const inst = p.instabilite;
  return {
    // Une étincelle (dur contre dur) ou une réaction, près de quelque chose qui brûle.
    embrasement: t.max.inflammabilite * (0.62 * t.shock + 0.55 * inst) * (1.1 - 0.4 * p.vivant),
    // Une réaction enfermée dans une coque dure et bien serrée.
    detonation: inst * t.max.durete * t.cohesion * (0.35 + t.max.inflammabilite) * 1.5,
    // Le vivant instable et souple prolifère s'il n'est pas étouffé.
    croissance: p.vivant * (0.4 + inst) * p.souplesse * (1.15 - t.max.durete) * 1.25,
    // L'instable fait vibrer une masse dure et libre.
    resonance: inst * t.max.durete * (1.1 - t.max.inflammabilite) * (1.1 - 0.5 * t.cohesion) * 1.55,
    // Porté par une matière rigide mais légère, l'instable s'arrache au sol.
    levitation: inst * t.lever * (1.5 - Math.min(1.5, t.mass * 0.55)) * 1.05,
  };
}

function pickEffect(parts: readonly Matter[], p: Properties, t: Tension): Effect | null {
  const mood = temperament(parts);
  const scores = effectScores(p, t);
  let best: Effect | null = null;
  EFFECTS.forEach((kind, i) => {
    const s = scores[kind] + (mood(i + 1) - 0.5) * 0.16;
    if (s > EFFECT_THRESHOLD && (!best || s > best.power)) best = { kind, power: s };
  });
  const found = best as Effect | null;
  return found && { kind: found.kind, power: clamp01((found.power - EFFECT_THRESHOLD) * 1.6 + 0.3) };
}

/** Ce que le joueur pressent avant d'assembler : un degré de risque, jamais la nature de l'effet. */
export function omen(parts: readonly Matter[]): 'calme' | 'trouble' | 'menace' {
  if (parts.length < 2) return 'calme';
  const t = analyse(parts);
  if (t.max.instabilite < STABLE && planOf(parts, usesOf)) return 'calme';
  const worst = Math.max(...Object.values(effectScores(deriveProps(t), t)));
  return worst > 0.5 ? 'menace' : worst > 0.3 ? 'trouble' : 'calme';
}

const NOUNS: Record<Use, [name: string, feminine: boolean]> = {
  frapper: ['Masse', true],
  trancher: ['Tranchant', false],
  lier: ['Cordage', false],
  bruler: ['Brandon', false],
  eclairer: ['Lueur', true],
  nourrir: ['Pâte', true],
};
const ADJECTIVES: Record<Property, [string, string]> = {
  durete: ['dense', 'dense'],
  inflammabilite: ['résineux', 'résineuse'],
  souplesse: ['souple', 'souple'],
  vivant: ['vif', 'vive'],
  instabilite: ['frémissant', 'frémissante'],
};
/** Propriété déjà dite par le nom : la répéter n'apprendrait rien. */
const IMPLIED: Record<Use, Property> = {
  frapper: 'durete', trancher: 'durete', lier: 'souplesse',
  bruler: 'inflammabilite', eclairer: 'instabilite', nourrir: 'vivant',
};

function nameOf(use: Use | null, p: Properties, cohesion: number): string {
  if (!use) return 'Amas informe';
  const [noun, f] = NOUNS[use];
  if (cohesion < 0.3) return `${noun} ${f ? 'bancale' : 'bancal'}`;
  const salient = PROPERTIES.filter((k) => k !== IMPLIED[use]).reduce((a, b) => (p[b] > p[a] ? b : a));
  return `${noun} ${ADJECTIVES[salient][f ? 1 : 0]}`;
}

export function canAssemble(parts: readonly Matter[]): boolean {
  return parts.length >= 2 && parts.length <= MAX_PARTS && (parts.reduce((s, p) => s + pieceCount(p), 0) <= MAX_PIECES || !!planOf(parts, usesOf)?.vast);
}

export function assemble(parts: readonly Matter[]): Assembly {
  if (!canAssemble(parts)) throw new Error('Assemblage impossible : 2 à 4 pièces, 12 matières au plus');
  const t = analyse(parts);
  const props = deriveProps(t);
  const uses = deriveUses(props, t);
  const top = USES.reduce((a, b) => (uses[b] > uses[a] ? b : a));
  const use = uses[top] >= 0.25 ? top : null;

  const content: Partial<Record<BaseId, number>> = {};
  for (const part of parts) {
    for (const [id, n] of Object.entries(part.content) as [BaseId, number][]) content[id] = (content[id] ?? 0) + n;
  }
  const cast = castOf(parts, usesOf), plan = cast?.plan ?? null;
  const item: Matter = { key: '', name: plan?.name ?? nameOf(use, props, t.cohesion), props, mass: t.mass, content, uses };
  if (plan) item.plan = plan.id;
  const make = cast && judge(cast.plan.id, cast.seats, parts, usesOf);
  if (make) item.make = make;
  // Un outil garde le nom et la valeur du meilleur métal qu'il porte.
  const forged = plan?.roles.some((r) => r === 'lame' || r === 'fonte') && !plan.keeps ? parts.map((p) => p.forged).sort((a, b) => (b?.grade ?? 0) - (a?.grade ?? 0))[0] : undefined;
  if (forged) Object.assign(item, { forged, name: `${item.name} ${forged.of}` });
  const kept = plan?.keeps && parts.find((p) => fits(plan.keeps!, p, usesOf(p)));
  if (kept) item.keeps = kept.keeps ?? kept;
  item.key = `(${parts.map(plainKey).join('+')})`;
  return {
    item,
    plan,
    cohesion: t.cohesion,
    uses,
    use,
    // Une construction bien pensée contient ses forces, sauf si une pièce est elle-même instable.
    effect: plan && t.max.instabilite < STABLE ? null : pickEffect(parts, props, t),
  };
}
