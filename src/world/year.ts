import { float, mix, smoothstep, uniform, vec3 } from 'three/tsl';
import { frostAt, yearAt } from '../survival/seasons';
import type { N } from './tsl';

/** Ce que la saison montre : lu par les herbes, les feuillages, le sol et le ciel. Sans autre dépendance. */

/** Part de chaque saison, de 0 à 1 ; la claire est l'aspect d'origine. */
export const rousse: N = uniform(0), brumes: N = uniform(0), pluies: N = uniform(0);
/** Gelée blanche des matins de brume. */
export const frost: N = uniform(0);

export function turnYear(days: number, soaked: number): void {
  const y = yearAt(days);
  rousse.value = y.rousse;
  brumes.value = y.brumes;
  pluies.value = y.pluies;
  frost.value = frostAt(days) * (1 - Math.min(1, soaked * 1.5));
}

export const clarity = (tone: N): N => tone.dot(vec3(0.3, 0.6, 0.1));
/** Vient d'un pied après l'autre : `own`, de 0 à 1, dit lequel. */
const oneByOne = (share: N, own: N): N => smoothstep(own.mul(0.6), own.mul(0.6).add(0.4), share);

/** Teinte d'une herbe selon la saison ; `tip` : 0 au pied, 1 à la pointe, où se pose le givre. */
export function grassy(tone: N, own: N, tip: N): N {
  const l: N = clarity(tone).toVar();
  const gold: N = l.mul(mix(vec3(1.85, 1.2, 0.42), vec3(1.7, 0.86, 0.34), own)), dull: N = l.mul(mix(vec3(1.22, 1.02, 0.7), vec3(0.95, 0.72, 0.5), own));
  const lush: N = tone.mul(vec3(0.74, 1.02, 0.66));
  const worn: N = mix(mix(mix(tone, gold, oneByOne(rousse, own).mul(0.85)), dull, oneByOne(brumes, own).mul(0.85)), lush, pluies.mul(0.8));
  return mix(worn, vec3(0.5, 0.56, 0.6), frost.mul(tip.mul(tip)).mul(own.mul(0.45).add(0.15)));
}

/** Teinte propre d'un pied, ramenée parmi celles des arbres qui gardent leurs feuilles (voir `leafing`). */
export const evergreen = (own: number): number => (Math.floor(own * 7) + ((own * 7) % 1) * 0.4) / 7.13;

/** Part des feuilles qu'un arbre a tournées, et part de celles qu'il a perdues. `falls` : 1 pour une espèce qui perd les siennes. */
export function leafing(own: N, falls: N): { turned: N; bare: N } {
  // Près de la moitié des arbres seulement : les autres gardent leurs feuilles toute l'année.
  const kin: N = smoothstep(0.42, 0.52, own.mul(7.13).fract()).mul(falls);
  return { turned: rousse.max(brumes).mul(kin), bare: brumes.mul(0.5).add(rousse.mul(0.12)).mul(kin) };
}

/** Teinte d'un feuillage : roux ou or selon le pied, terne sous les brumes, vert tendre aux pluies. */
export function leafy(green: N, own: N, turned: N): N {
  const l: N = clarity(green), fire: N = l.mul(mix(vec3(2.1, 0.88, 0.24), vec3(2.05, 1.35, 0.3), own.mul(3.7).fract())), dead: N = l.mul(vec3(1.5, 0.95, 0.55));
  const kept: N = mix(green, l.mul(vec3(0.95, 0.98, 0.62)), brumes.mul(0.6));
  return mix(mix(kept, mix(fire, dead, brumes), turned), green.mul(vec3(0.92, 1.1, 0.72)), pluies.mul(0.75));
}

/** Givre du sol : par plaques, là où l'herbe tient. */
export const rime = (tone: N, patch: N, green: N): N => mix(tone, vec3(0.46, 0.5, 0.53), frost.mul(green).mul(smoothstep(0.3, 0.65, patch)).mul(float(0.6)));
