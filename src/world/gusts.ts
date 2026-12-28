import * as THREE from 'three/webgpu';
import { float, sin, uniform, vec3 } from 'three/tsl';
import type { N } from './tsl';
import { BLOW, GUSTS, STEADY, wind } from './wind';

/** Le vent de `wind.ts`, vu des shaders. Ce module n'importe aucun autre module du décor, pour éviter les cycles. */

/** Le vent forcit avec la dépression. */
export const windForce: N = uniform(1);
/** Sens où il va, à plat (x, z). */
export const windDir: N = uniform(new THREE.Vector2(wind.x, wind.z));
/** Chemin de l'air : les rafales au sol, et les nuages, bien plus haut. */
const travel: N = uniform(0);
export const cloudDrift: N = uniform(new THREE.Vector2());

/** Part de souffle en un point du monde : la même formule que `Wind.gust()`. */
export function gustAt(at: N): N {
  const s: N = at.x.mul(windDir.x).add(at.z.mul(windDir.y)), c: N = at.z.mul(windDir.x).sub(at.x.mul(windDir.y));
  let g: N = float(STEADY);
  for (const [along, across, pace, weight] of GUSTS) g = g.add(sin(s.sub(travel.mul(pace)).mul(along).add(c.mul(across))).mul(weight));
  return g;
}

/** Déplacement couché dans le sens du vent : `push` mètres, dont une part descend. */
export const blown = (push: N, down = 0.15): N => vec3(windDir.x.mul(push), push.mul(-down), windDir.y.mul(push));

let last = 0;
/** Recopie le vent dans les shaders, une fois par image. */
export function shareWind(): void {
  windForce.value = wind.force;
  windDir.value.set(wind.x, wind.z);
  // Le ciel lit son bruit à `point + dérive` : pour qu'un nuage aille avec le vent, la dérive va contre.
  const far = (wind.travel - last) * (0.0042 / BLOW);
  cloudDrift.value.x -= wind.x * far;
  cloudDrift.value.y -= wind.z * far;
  travel.value = last = wind.travel;
}
