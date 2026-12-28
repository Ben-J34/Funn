import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, positionGeometry, positionWorld, sin, smoothstep, time, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { force, hue } from './awake';
import { HEARTH, RUINS, river } from './grande';
import { windSway } from './materials';
import { dark } from './sky';
import { heightAt, slopeAt } from './terrain';
import type { N } from './tsl';

/** Jusqu'où la floraison peut aller depuis le cercle, en mètres. */
const REACH = 190;

/** Une corolle à cinq pétales sur une tige ; `w` de `petal` : 0 pour la tige, 1 au bout du pétale. */
function flower(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], petal: number[] = [];
  const tri = (a: number[], b: number[], c: number[], w: number[]) => {
    pos.push(...a, ...b, ...c);
    petal.push(...w);
    for (let i = 0; i < 3; i++) nor.push(0, 1, 0);
  };
  for (const [x, z] of [[0.006, 0], [0, 0.006]]) {
    tri([-x, -0.12, -z], [x, -0.12, z], [x * 0.6, 0.24, z * 0.6], [0, 0, 0]);
    tri([-x, -0.12, -z], [x * 0.6, 0.24, z * 0.6], [-x * 0.6, 0.24, -z * 0.6], [0, 0, 0]);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, at = (turn: number, r: number, y: number) => [Math.sin(a + turn) * r, 0.24 + y, Math.cos(a + turn) * r];
    tri([0, 0.235, 0], at(-0.5, 0.045, 0.028), at(0, 0.085, 0.034), [0.05, 0.6, 1]);
    tri([0, 0.235, 0], at(0, 0.085, 0.034), at(0.5, 0.045, 0.028), [0.05, 1, 0.6]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('petal', new THREE.Float32BufferAttribute(petal, 1));
  return g;
}

/** Fleurs que l'île fait lever à mesure qu'on lui donne du vivant : du cercle vers la plage, touffe après touffe. */
export function createBloom(q: Quality): THREE.Mesh {
  const rand = rng(8181), many = q.smallShadows ? 2200 : 1100, at = new Float32Array(many * 4), start = new Float32Array(many);
  let n = 0;
  for (let tries = 0; n < many && tries < 9000; tries++) {
    const a = rand() * 6.283, d = Math.pow(rand(), 0.75) * REACH, x = RUINS.x + Math.sin(a) * d, z = RUINS.z + Math.cos(a) * d, h = heightAt(x, z);
    if (h < 1.4 || slopeAt(x, z) > 0.55 || river(x, z)[0] < 4 || Math.hypot(x - HEARTH.x, z - HEARTH.z) < 7) continue;
    for (let k = 0, tuft = 4 + Math.floor(rand() * 7); k < tuft && n < many; k++) {
      const t = rand() * 6.283, r = Math.sqrt(rand()) * 0.9, px = x + Math.sin(t) * r, pz = z + Math.cos(t) * r;
      at.set([px, heightAt(px, pz), pz, 0.7 + rand() * 0.75], n * 4);
      // Chacune attend son heure : les plus proches du cercle d'abord.
      start[n++] = Math.min(0.96, (d / REACH) * 0.85 + rand() * 0.12);
    }
  }
  const shape = flower(), g = new THREE.InstancedBufferGeometry();
  g.instanceCount = n;
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
  g.setAttribute('foot', new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute('start', new THREE.InstancedBufferAttribute(start, 1));

  const foot: N = attribute('foot', 'vec4'), petal: N = attribute('petal', 'float'), p: N = positionGeometry, own: N = foot.x.mul(12.9).add(foot.z.mul(78.2)).sin().mul(0.5).add(0.5);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
  // Un don la fait naître, les suivants la font grandir ; trop loin, elle ne se verrait pas.
  const open: N = smoothstep(0, 0.12, force.vivant.sub(attribute('start', 'float'))).mul(smoothstep(62, 46, foot.xz.distance((cameraPosition as N).xz)));
  // La nuit, la corolle se referme un peu autour de sa lueur.
  const cup: N = vec3(p.x.mul(float(1).sub(dark.mul(petal).mul(0.35))), p.y.add(dark.mul(petal).mul(0.03)), p.z.mul(float(1).sub(dark.mul(petal).mul(0.35))));
  m.positionNode = cup.mul(foot.w).mul(open).add(windSway(p.y.max(0).mul(3).mul(open), 0.05, own.mul(6), foot.xyz)).add(foot.xyz);
  const tone: N = mix(hue, hue.yzx, own.mul(0.35)), pale: N = mix(vec3(0.62, 0.6, 0.55), tone, 0.45);
  m.colorNode = mix(vec3(0.07, 0.12, 0.03), mix(tone.mul(0.35), pale, petal), smoothstep(0, 0.1, petal));
  m.emissiveNode = tone.mul(petal.mul(0.7).add(0.3)).mul(smoothstep(0, 0.1, petal)).mul(sin(time.mul(1.1).add(own.mul(20)).add((positionWorld as N).x)).mul(0.25).add(0.75)).mul(dark).mul(0.85);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.layers.set(DETAIL);
  return mesh;
}
