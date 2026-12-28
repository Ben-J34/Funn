import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalMap, positionGeometry, positionLocal, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { DETAIL } from '../core/renderer';
import { ink, manner } from './drawn';
import { shaped } from './foliage';
import { daylight } from './sky';
import { gain, sway, throughLight, toView } from './materials';
import { blown, gustAt, windForce } from './gusts';
import { isle } from './isle';
import { paintedPine } from './painted';
import { heightAt, shoreZ } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

export interface TreeSpot { x: number; z: number; preset: string; seed: number; scale: number; bare?: boolean }

/** Quelques pins, sur l'île à l'épave seulement, couchés par le vent du large ; le premier est mort. */
const at = (x: number, back: number) => ({ x, z: shoreZ(x) - back });
export const TREES: TreeSpot[] = isle.id !== 'epave' ? [] : [
  { ...at(-13, 17), preset: 'Ash Small', seed: 4021, scale: 0.17, bare: true },
  { ...at(-4, 24), preset: 'Pine Medium', seed: 917, scale: 0.155 },
  { ...at(2.5, 27), preset: 'Pine Small', seed: 218, scale: 0.17 },
  { ...at(12, 23), preset: 'Pine Medium', seed: 5530, scale: 0.17 },
  { ...at(17, 21), preset: 'Pine Small', seed: 73, scale: 0.19 },
  { ...at(-19, 23), preset: 'Pine Medium', seed: 1204, scale: 0.16 },
];

/** Secousse en cours de chaque arbre, après un coup. */
const shakes = TREES.map(() => uniform(0) as N);

export function shakeTree(i: number): void {
  shakes[i].value = 1;
}

export function settleTrees(dt: number): void {
  for (const s of shakes) s.value = s.value < 0.004 ? 0 : s.value * Math.exp(-dt * 3.4);
}

/** Flexion de l'arbre entier, nulle au pied : le tronc et ses feuilles bougent d'un seul tenant. */
function treeBend({ x, z, scale, seed }: { x: number; z: number; scale: number; seed: number }, shake: N): N {
  const h: N = (positionGeometry as N).y.max(0).mul(scale);
  const gust: N = gustAt(vec3(x, 0, z)), back: N = sin(time.mul(1.4).add(seed % 7)).mul(0.24).add(1);
  const lean: N = h.mul(h).mul(0.0026).mul(windForce).mul(gust).mul(back), jolt: N = sin(time.mul(31)).mul(shake).mul(h).mul(0.014);
  return blown(lean, 0.12).add(vec3(jolt, 0, jolt.mul(0.6))).div(scale);
}

/** Arbre à portée de main devant `eye`, ou -1. */
export function treeAt(eye: THREE.Vector3, forward: THREE.Vector3): number {
  return TREES.findIndex((t) => {
    const x = t.x - eye.x, z = t.z - eye.z, d = Math.hypot(x, z);
    return d < 2.3 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z)) > 0.75;
  });
}

/** Chargé à part, pendant que l'île se calcule ; le build retire ses textures (`vite.config.ts`). */
export const loadTrees = () => import('@dgreenheck/ez-tree');

export function createTrees(q: Quality, tex: Textures, { Tree }: Awaited<ReturnType<typeof loadTrees>>): { group: THREE.Group; collider: THREE.Mesh[] } {
  const group = new THREE.Group();
  const collider: THREE.Mesh[] = [];
  for (const [i, spot] of TREES.entries()) {
    const bend = treeBend(spot, shakes[i]);
    const tree = new Tree() as any;
    tree.loadPreset(spot.preset);
    const o = tree.options;
    o.seed = spot.seed;
    o.branch.force.direction = new THREE.Vector3(0.35, 0.75, -0.65).normalize();
    o.branch.force.strength *= 1.8;
    // La branche photographiée porte déjà quinze rameaux : il en faut moins, et de plus grandes.
    o.leaves.count = Math.round(o.leaves.count * 0.5);
    o.leaves.size *= 1.9;
    if (q.treeDetail < 1) {
      for (const level of [0, 1, 2, 3]) {
        o.branch.sections[level] = Math.max(3, Math.round(o.branch.sections[level] * 0.6));
        o.branch.segments[level] = Math.max(3, Math.round(o.branch.segments[level] * 0.6));
      }
      // Moins de feuilles, mais plus grandes : la masse du houppier reste la même.
      o.leaves.count = Math.max(1, Math.round(o.leaves.count * q.treeDetail));
      o.leaves.size *= 1.25;
    }
    tree.generate();

    // Les matériaux d'origine passent par du GLSL injecté, ignoré par WebGPU : on les refait en nœuds.
    const trunk = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), rind: N = (uv() as N).mul(vec2(1, 0.5));
    // Bois mort : gris argenté ; pin vivant : brun roux.
    trunk.colorNode = (spot.bare ? vec3(0.24, 0.225, 0.2) : vec3(0.15, 0.105, 0.075)).mul(gain((texture(tex.photo.ecorce.c, rind) as N).rgb));
    trunk.normalNode = normalMap(vec3((texture(tex.photo.ecorce.d, rind) as N).xy, 1), vec2(1.4));
    if (tex.paint) {
      const stroke: N = (texture(tex.paint.bark, rind) as N).g.mul(2);
      manner(trunk, 'peint').colorNode = (spot.bare ? ink('#b3a690') : ink('#a06a4c')).mul(mix(vec3(0.46, 0.5, 0.68), vec3(1.24, 1.16, 1), smoothstep(0.45, 1.45, stroke)));
      trunk.normalNode = null;
    }
    trunk.positionNode = (positionLocal as N).add(bend);
    const trunkMesh = new THREE.Mesh(tree.branchesMesh.geometry, trunk);
    trunkMesh.castShadow = trunkMesh.receiveShadow = true;
    const holder = new THREE.Group();
    holder.add(trunkMesh);

    if (!spot.bare) {
      let m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85 });
      const foliage: THREE.BufferGeometry = tree.leavesMesh.geometry;
      foliage.computeBoundingBox();
      const { min, max } = foliage.boundingBox!, p: N = positionGeometry;
      // Place dans le houppier, du tronc (0) au pourtour (1) : le cœur est sombre, le bord prend le ciel.
      const reach: N = float(max.y).sub(p.y).div(max.y - min.y).mul((max.x - min.x + max.z - min.z) * 0.22).add(0.6);
      const rim: N = (p.xz.length().div(reach).clamp(0, 1) as N).toVertexStage();
      // Une finesse de moins que la normale : de loin, les aiguilles restent des aiguilles.
      const bough: N = (texture(tex.pine, uv()) as N).bias(-0.15).toVar();
      const clump: N = (texture(tex.noise, p.xz.add(p.y.mul(0.7)).mul(0.05)) as N).r.toVertexStage();
      m.colorNode = shaped(bough.rgb.mul(vec3(0.62, 0.7, 0.56)).mul(rim.mul(rim).mul(1.1).add(0.3)).mul(clump.add(0.55)), bough.a, (texture(tex.pine, uv()) as N).a);
      // Normales du volume entier, et non de chaque carte : l'ombrage tourne autour de l'arbre.
      m.normalNode = toView((vec3(p.x, p.xz.length().mul(0.45).add(0.4), p.z).normalize() as N).toVertexStage().normalize());
      // Lumière qui traverse les aiguilles à contre-jour.
      const needle: N = bough.rgb.mul(rim);
      m.emissiveNode = needle.mul(vec3(0.05, 0.05, 0.022)).mul(daylight).add(throughLight(needle.mul(vec3(0.62, 0.8, 0.34)), float(0.2)));
      if (tex.paint) m = paintedPine(tex, rim, clump, (vec3(p.x, p.xz.length().mul(0.45).add(0.4), p.z).normalize() as N).toVertexStage().normalize(), shaped);
      m.positionNode = sway((attribute('uv', 'vec2') as N).y.mul(0.5).add(0.5), 0.45, float(spot.seed % 7)).add(bend);
      const leaves = new THREE.Mesh(foliage, m);
      leaves.castShadow = leaves.receiveShadow = true;
      leaves.layers.set(DETAIL);
      holder.add(leaves);
    }
    holder.position.set(spot.x, heightAt(spot.x, spot.z) - 0.15, spot.z);
    holder.scale.setScalar(spot.scale);
    holder.updateMatrixWorld(true);
    group.add(holder);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 4, 7), new THREE.MeshBasicMaterial());
    post.position.set(spot.x, heightAt(spot.x, spot.z) + 1.8, spot.z);
    post.updateMatrixWorld(true);
    collider.push(post);
  }
  return { group, collider };
}

