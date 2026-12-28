import { cameraPosition, exp, float, max, mix, positionWorld, smoothstep, texture, time, vec2 } from 'three/tsl';
import type { Quality } from '../core/quality';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Brume de l'île : une couche épaisse qui dort au ras du sol et de l'eau, une autre, légère, qui monte plus haut que les cimes.
 * `high` : hauteur où une couche a perdu les deux tiers de son épaisseur, en mètres ; `much` : sa part de la densité du moment.
 */
export const LAYERS = { ground: { high: 6.5, much: 1.7 }, air: { high: 70, much: 0.42 } };
/** Là où la mer et l'horizon se perdent tout à fait, en côtés d'île : début, puis fin. Au-delà, il n'y a plus de monde. */
export const EDGE = { from: 1.5, to: 3, farthest: 850 };

/** Limites de la carte pour une île de ce côté, en mètres. */
export function edgeOf(size: number): [number, number] {
  const to = Math.min(EDGE.farthest, size * EDGE.to);
  return [Math.min(to * 0.55, size * EDGE.from), to];
}

/** Épaisseur moyenne d'une couche entre deux hauteurs, 1 au ras du sol : la somme exacte, sans pas de calcul. */
export function mean(from: number, to: number, high: number): number {
  const a = Math.max(0, from) / high, k = Math.max(0, to) / high - a;
  return Math.abs(k) < 1e-3 ? Math.exp(-a) : (Math.exp(-a) * (1 - Math.exp(-k))) / k;
}

/** La même somme, pour les shaders. */
const meanNode = (from: N, to: N, high: number): N => {
  const a: N = max(from, 0).div(high), k: N = max(to, 0).div(high).sub(a), safe: N = mix(float(0.001), k, k.abs().greaterThan(0.001).select(1, 0));
  return exp(a.negate()).mul(exp(safe.negate()).oneMinus()).div(safe);
};

/** Bancs qui dérivent : 0,45 dans une trouée, près de 1,6 au cœur d'un banc. */
const bank = (tex: Textures, at: N): N => {
  const wide: N = (texture(tex.noise, at.xz.mul(0.0045).add(vec2(time.mul(0.0016), time.mul(0.0007)))) as N).level(0).r;
  return smoothstep(0.25, 0.8, wide).mul(1.15).add(0.45);
};

/**
 * Part de brume entre l'œil et chaque point dessiné. Toutes les matières la lisent : feuilles, eau et fumée comprises.
 * Les bancs font des dizaines de mètres : ils sont lus aux sommets, jamais par pixel (toutes les matières paieraient quatre lectures).
 * Sur PC, ils sont relevés en plusieurs endroits du trajet : on les voit passer devant soi. Sur mobile, un seul suffit.
 * `ground` : part due à la couche basse, `edge` : 1 au bout du monde.
 */
export function mistTo(tex: Textures, q: Quality, density: N, size: number): { amount: N; ground: N; edge: N } {
  const eye: N = cameraPosition, toward: N = positionWorld.sub(cameraPosition), far: N = toward.length().toVar();
  let banks: N = float(0);
  for (let i = 0; i < q.mistSteps; i++) banks = banks.add(bank(tex, eye.add(toward.mul(q.mistSteps === 1 ? 0.7 : (i + 0.5) / q.mistSteps))));
  const { ground, air } = LAYERS, low: N = meanNode(eye.y, positionWorld.y, ground.high).mul(ground.much).mul((banks.div(q.mistSteps) as N).toVertexStage()).toVar();
  const high: N = meanNode(eye.y, positionWorld.y, air.high).mul(air.much), [from, to] = edgeOf(size);
  const edge: N = smoothstep(from, to, far).toVar();
  return { amount: exp(far.mul(density).mul(low.add(high)).add(edge.mul(edge).mul(6)).negate()).oneMinus(), ground: low.div(low.add(high)), edge };
}

/** Épaisseur de la brume basse en un point : les rayons du soleil s'y voient mieux. */
export const thick = (y: N): N => exp(max(y, 0).div(-LAYERS.ground.high)).mul(0.75).add(0.25);

