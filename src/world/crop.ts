import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, floor, fract, mix, smoothstep, uniform, vec2 } from 'three/tsl';
import type { N } from './tsl';

/** Ce que l'on sème dans une zone (`zones.ts`). */
export interface Crop {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Essais par zone. */
  tries: number;
  range: number;
  shadow: boolean;
  /** Part de la taille enfoncée dans le sol. */
  sink: number;
  /** Taille de la touffe posée en (x, z), ou 0 si rien n'y pousse ; plus `KIND` fois son espèce, s'il y en a plusieurs. */
  sow(x: number, z: number, rand: () => number): number;
}

/** Sépare l'espèce de la taille dans ce que rend `sow` : une touffe fait toujours moins de quatre mètres. */
export const KIND = 4.096;

/** Le joueur couche l'herbe sur son passage. */
export const walker: N = uniform(new THREE.Vector3(0, -99, 0));

/** Les bêtes proches foulent l'herbe : lieu (x, z), longueur couchée du côté de l'œil, force. */
export const dens: N[] = [0, 1, 2].map(() => uniform(new THREE.Vector4(0, 0, 0.3, 0)));
/** Part couchée d'une touffe (0 à 1) : autour de chaque bête, et entre elle et nous, sans quoi l'herbe la cache. */
export function trodden(foot: N, wide = 0.74): N {
  let k: N = float(0);
  for (const den of dens) {
    const from: N = foot.xz.sub(den.xy), eye: N = (walker as N).xz.sub(den.xy), dir: N = eye.div(eye.length().max(0.1)), t: N = from.dot(dir).clamp(0, den.z);
    k = k.max(smoothstep(wide, wide * 0.3, from.sub(vec2(dir).mul(t)).length()).mul(den.w));
  }
  return k;
}

/** Rang d'une touffe dans sa zone (0 à 1) et taille : les dernières s'effacent les premières avec la distance. */
export function unpackSpot(range: number): { at: N; size: N; kind: N; turn: N; thin: N; away: N } {
  const spot: N = attribute('spot', 'vec4');
  const rank: N = fract(spot.w), code: N = floor(spot.w), kind: N = floor(code.div(KIND * 1000)), size: N = code.sub(kind.mul(KIND * 1000)).div(1000);
  const away: N = spot.xyz.distance(cameraPosition).div(range);
  const share: N = smoothstep(1, 0.16, away);
  // Moins de touffes, mais plus larges : la masse reste la même, sans apparition brutale.
  const shown: N = smoothstep(rank.sub(0.02), rank.add(0.1), share);
  return { at: spot.xyz, size: size.mul(shown), kind, turn: fract(spot.x.mul(12.9).add(spot.z.mul(78.2))).mul(6.283), thin: mix(float(1), float(2.4), away.min(1)), away };
}
