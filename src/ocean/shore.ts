import { cos, float, floor, fract, mix, sin, smoothstep, texture, time } from 'three/tsl';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';

/**
 * Le bord de la mer : l'eau monte sur le sable d'un élan, s'arrête, puis se retire lentement. La mer (`ocean.ts`) y lit la hauteur de sa
 * nappe, le sol (`shoreTrace()`) la trace qu'elle laisse. Les deux suivent les mêmes nombres ; `sheet()` les redit pour le processeur.
 */
export const SHORE = {
  /** Vagues par seconde. */
  beat: 0.15,
  /** Retard du bord sur le rouleau qui l'atteint, en part de vague. */
  lag: 0.09,
  /** Part de la vague passée à monter. */
  rise: 0.3,
  /** Hauteur de la nappe au plus bas, et ce qu'une forte vague y ajoute (m). */
  low: -0.07, reach: 0.34,
  /** Hauteur de sable que la mer n'atteint jamais : la nappe s'amincit jusque-là, elle ne peut donc pas resurgir plus haut. */
  dry: 0.5,
  /** D'un bout à l'autre de la plage, les vagues n'arrivent pas ensemble : finesse et ampleur de ce décalage. */
  spread: 0.0045, drift: 2.2,
} as const;

/** Décalage des vagues en un point. Lu dans une version floue de l'image : sur quelques mètres, il ne change presque pas. */
export const driftAt = (tex: Textures, xz: N): N => (texture(tex.noise, xz.mul(SHORE.spread)) as N).level(4).r.mul(SHORE.drift);

/** Force d'une vague, de 0,45 à 1, tirée de son rang. */
const strength = (rank: N): N => (fract(sin(rank.mul(12.9898)).mul(437.585)) as N).mul(0.55).add(0.45);

/** Le bord avance par langues arrondies, jamais les mêmes d'une vague à l'autre : ce qu'elles retirent à la nappe, en mètres de haut. */
export const lobes = (tex: Textures, xz: N, rank: N): N => smoothstep(0.3, 0.68, (texture(tex.noise, xz.mul(0.062).add(rank.mul(0.373))) as N).level(1).r).mul(0.075);

/** Où en est la vague ici : `turn` de 0 à 1, `run` ce qu'elle a monté, `high` la hauteur qu'elle atteindra, `last` celle de la précédente. */
export function surge(drift: N): { rank: N; turn: N; run: N; high: N; last: N } {
  const beat: N = time.mul(SHORE.beat).add(drift).sub(SHORE.lag).toVar(), rank: N = floor(beat).toVar(), turn: N = fract(beat).toVar();
  const up: N = turn.div(SHORE.rise).min(1).oneMinus(), down: N = (cos(turn.sub(SHORE.rise).max(0).div(1 - SHORE.rise).mul(Math.PI)) as N).mul(0.5).add(0.5);
  const top = (r: N): N => strength(r).mul(SHORE.reach).add(SHORE.low);
  return { rank, turn, run: up.mul(up).oneMinus().mul(down).toVar(), high: top(rank).toVar(), last: top(rank.sub(1)).toVar() };
}

/** Hauteur de la nappe au-dessus de la mer au repos, là où le sable est à `above` mètres d'elle. */
export const sheetAt = ({ run, high }: { run: N; high: N }, above: N): N =>
  mix(float(SHORE.low), high, run).sub(SHORE.low).mul(above.div(SHORE.dry).clamp(0, 1).oneMinus()).add(SHORE.low);

/** Le sol dessiné et son relevé diffèrent de quelques centimètres : la nappe est dessinée un peu plus haut, sinon il la troue. */
export const heave = (above: N): N => smoothstep(-0.7, -0.1, above).mul(0.035);

/** Ce que la houle garde de force au bord : rien sur le sable, sinon elle perce la plage par-dessous. */
export const ashore = (above: N): N => smoothstep(0.08, -0.7, above);

/** La même nappe, pour les tests : `drift` est le décalage lu en ce point. */
export function sheet(t: number, drift: number, above: number): number {
  const beat = t * SHORE.beat + drift - SHORE.lag, rank = Math.floor(beat), turn = beat - rank, part = (v: number) => v - Math.floor(v);
  const up = 1 - Math.min(1, turn / SHORE.rise), down = 0.5 + 0.5 * Math.cos((Math.max(0, turn - SHORE.rise) / (1 - SHORE.rise)) * Math.PI);
  const high = (part(Math.sin(rank * 12.9898) * 437.585) * 0.55 + 0.45) * SHORE.reach;
  return SHORE.low + high * (1 - up * up) * down * (1 - Math.min(1, Math.max(0, above / SHORE.dry)));
}

/**
 * Ce que la vague laisse sur le sable : `film`, l'eau qui luit encore, et `foam`, la dentelle d'écume qui s'y défait.
 * `above` : hauteur du sable au-dessus de la mer. À n'appeler que près du bord.
 */
export function shoreTrace(tex: Textures, xz: N, above: N, share: N): { film: N; foam: N } {
  const { rank, turn, run, high, last } = surge(driftAt(tex, xz)), up: N = above.div(share.max(0.05)).toVar(), dent: N = lobes(tex, xz, rank).toVar();
  const lace: N = (texture(tex.noise, xz.mul(0.31)) as N).b.toVar(), rag: N = lace.sub(0.5).mul(0.05);
  // Jusqu'où l'eau est montée : la hauteur atteinte, amincie comme la nappe.
  const crest = (h: N): N => h.mul(SHORE.dry).div(h.sub(SHORE.low).add(SHORE.dry));
  const now: N = crest(mix(float(SHORE.low), high, smoothstep(0, SHORE.rise, turn).max(run))).sub(dent).toVar(), before: N = crest(last).sub(0.03).toVar();
  const under = (line: N): N => smoothstep(0.015, -0.03, up.add(rag).sub(line));
  // La trace de cette vague sèche après son passage ; celle d'avant finit de sécher pendant que la suivante monte.
  const dry: N = smoothstep(1.35, SHORE.rise, turn).toVar(), older: N = smoothstep(1.35, SHORE.rise, turn.add(1));
  const film: N = under(now).mul(dry).max(under(before).mul(older)).toVar();
  // Au plus haut, un liseré ; dessous, l'écume se troue à mesure que l'eau descend.
  const left: N = smoothstep(SHORE.rise * 0.8, SHORE.rise * 1.2, turn).mul(smoothstep(0.95, 0.45, turn)).toVar();
  const line: N = smoothstep(0.022, 0.004, up.add(rag).sub(now).add(0.012).abs()).mul(smoothstep(0.25, 0.5, lace.add(left.mul(0.3))));
  const net: N = under(now).mul(smoothstep(now.sub(0.17), now, up)).mul(smoothstep(float(0.98).sub(left.mul(0.42)), float(1.06).sub(left.mul(0.36)), lace));
  return { film, foam: line.mul(0.85).max(net.mul(0.75)).mul(left) };
}
