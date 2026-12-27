import * as THREE from 'three/webgpu';
import { attribute, float, positionGeometry, positionLocal, sin, texture, time, uniform, uv, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { DETAIL } from '../core/renderer';
import { daylight } from './sky';
import { sway, windForce } from './materials';
import { heightAt, shoreZ } from './terrain';
import type { N } from './tsl';

export interface TreeSpot { x: number; z: number; preset: string; seed: number; scale: number; bare?: boolean }

/** Quelques arbres seulement, couchés par le vent du large ; le premier est mort. */
const at = (x: number, back: number) => ({ x, z: shoreZ(x) - back });
export const TREES: TreeSpot[] = [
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
function treeBend(scale: number, phase: number, shake: N): N {
  const h: N = (positionGeometry as N).y.max(0).mul(scale);
  const gust: N = sin(time.mul(0.8).add(phase)).mul(0.5).add(sin(time.mul(1.9).add(phase * 2.3)).mul(0.22)).add(0.45);
  const lean: N = h.mul(h).mul(0.0036).mul(windForce).mul(gust), jolt: N = sin(time.mul(31)).mul(shake).mul(h).mul(0.014);
  return vec3(lean.mul(0.6).add(jolt), lean.mul(-0.12), lean.mul(-0.8).add(jolt.mul(0.6))).div(scale);
}

/** Arbre à portée de main devant `eye`, ou -1. */
export function treeAt(eye: THREE.Vector3, forward: THREE.Vector3): number {
  return TREES.findIndex((t) => {
    const x = t.x - eye.x, z = t.z - eye.z, d = Math.hypot(x, z);
    return d < 2.3 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z)) > 0.75;
  });
}

/** ez-tree pèse 4 Mo (textures incluses) : chargé à part, pendant que l'île se calcule. */
export const loadTrees = () => import('@dgreenheck/ez-tree');

export function createTrees(q: Quality, { Tree }: Awaited<ReturnType<typeof loadTrees>>): { group: THREE.Group; collider: THREE.Mesh[] } {
  const group = new THREE.Group();
  const collider: THREE.Mesh[] = [];
  for (const [i, spot] of TREES.entries()) {
    const bend = treeBend(spot.scale, spot.seed % 7, shakes[i]);
    const tree = new Tree() as any;
    tree.loadPreset(spot.preset);
    const o = tree.options;
    o.seed = spot.seed;
    o.branch.force.direction = new THREE.Vector3(0.35, 0.75, -0.65).normalize();
    o.branch.force.strength *= 1.8;
    if (q.treeDetail < 1) {
      for (const level of [0, 1, 2, 3]) {
        o.branch.sections[level] = Math.max(3, Math.round(o.branch.sections[level] * 0.6));
        o.branch.segments[level] = Math.max(3, Math.round(o.branch.segments[level] * 0.6));
      }
      // Moins de feuilles, mais plus grandes : la masse du houppier reste la même.
      o.leaves.count = Math.max(1, Math.round(o.leaves.count * q.treeDetail));
      o.leaves.size *= 1.4;
    }
    tree.generate();

    // Les matériaux d'origine passent par du GLSL injecté, ignoré par WebGPU : on les refait en nœuds.
    const bark: THREE.MeshPhongMaterial = tree.branchesMesh.material;
    const trunk = new THREE.MeshStandardNodeMaterial({ map: bark.map, normalMap: bark.normalMap, color: spot.bare ? 0x9a948a : 0x8d7f72, roughness: 0.95 });
    trunk.positionNode = (positionLocal as N).add(bend);
    const trunkMesh = new THREE.Mesh(tree.branchesMesh.geometry, trunk);
    trunkMesh.castShadow = trunkMesh.receiveShadow = true;
    const holder = new THREE.Group();
    holder.add(trunkMesh);

    if (!spot.bare) {
      const leaf: THREE.MeshPhongMaterial = tree.leavesMesh.material;
      const m = new THREE.MeshStandardNodeMaterial({ map: leaf.map, alphaTest: 0.45, side: THREE.DoubleSide, color: 0x8a9a68, roughness: 0.95 });
      // Lumière qui traverse les aiguilles à contre-jour.
      m.emissiveNode = (texture(leaf.map!, uv()) as N).rgb.mul(vec3(0.07, 0.07, 0.022)).mul(daylight);
      m.positionNode = sway((attribute('uv', 'vec2') as N).y.mul(0.5).add(0.5), 0.45, float(spot.seed % 7)).add(bend);
      const leaves = new THREE.Mesh(tree.leavesMesh.geometry, m);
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

