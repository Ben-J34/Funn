import * as THREE from 'three/webgpu';
import { attribute, float, hash, instanceIndex, mix, positionGeometry, texture, uv, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { fbm, rng } from '../core/noise';
import { daylight } from './sky';
import { sway } from './materials';
import { heightAt, shoreZ, slopeAt } from './terrain';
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

/** Arbre à portée de main devant `eye`, ou -1. */
export function treeAt(eye: THREE.Vector3, forward: THREE.Vector3): number {
  return TREES.findIndex((t) => {
    const x = t.x - eye.x, z = t.z - eye.z, d = Math.hypot(x, z);
    return d < 2.3 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z)) > 0.75;
  });
}

/** ez-tree pèse 4 Mo (textures incluses) : chargé à part, après l'île. */
export async function createTrees(q: Quality): Promise<{ group: THREE.Group; collider: THREE.Mesh[] }> {
  const { Tree } = await import('@dgreenheck/ez-tree');
  const group = new THREE.Group();
  const collider: THREE.Mesh[] = [];
  for (const spot of TREES) {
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
    const trunkMesh = new THREE.Mesh(tree.branchesMesh.geometry, trunk);
    trunkMesh.castShadow = trunkMesh.receiveShadow = true;
    const holder = new THREE.Group();
    holder.add(trunkMesh);

    if (!spot.bare) {
      const leaf: THREE.MeshPhongMaterial = tree.leavesMesh.material;
      const m = new THREE.MeshStandardNodeMaterial({ map: leaf.map, alphaTest: 0.45, side: THREE.DoubleSide, color: 0x8a9a68, roughness: 0.95 });
      // Lumière qui traverse les aiguilles à contre-jour.
      m.emissiveNode = (texture(leaf.map!, uv()) as N).rgb.mul(vec3(0.07, 0.07, 0.022)).mul(daylight);
      m.positionNode = sway((attribute('uv', 'vec2') as N).y.mul(0.5).add(0.5), 0.45, float(spot.seed % 7));
      const leaves = new THREE.Mesh(tree.leavesMesh.geometry, m);
      leaves.castShadow = leaves.receiveShadow = true;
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

/** Oyats : touffes de brins courbés, en haut de plage et sur les replats. */
export function createGrass(q: Quality): THREE.Mesh {
  const rand = rng(12);
  const pos: number[] = [], index: number[] = [];
  const BLADES = 11, STEPS = 3;
  for (let b = 0; b < BLADES; b++) {
    const a = rand() * 6.28, lean = 0.12 + rand() * 0.4, h = 0.35 + rand() * 0.4, w = (0.004 + rand() * 0.004) * (q.smallShadows ? 1 : 1.7);
    const ox = (rand() - 0.5) * 0.16, oz = (rand() - 0.5) * 0.16;
    const base = pos.length / 3;
    for (let s = 0; s <= STEPS; s++) {
      const t = s / STEPS, bend = lean * t * t, half = w * (1 - t * 0.9);
      for (const side of [-1, 1]) {
        pos.push(ox + Math.cos(a) * bend - Math.sin(a) * half * side, h * t, oz + Math.sin(a) * bend + Math.cos(a) * half * side);
      }
      if (s) index.push(base + s * 2 - 2, base + s * 2 - 1, base + s * 2, base + s * 2 - 1, base + s * 2 + 1, base + s * 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  // Normales vers le ciel : l'herbe prend la lumière du sol, sans scintiller.
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));

  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 });
  const seed: N = hash(instanceIndex);
  const tip: N = (positionGeometry as N).y.div(0.7);
  m.colorNode = mix(vec3(0.06, 0.066, 0.024), mix(vec3(0.21, 0.225, 0.08), vec3(0.46, 0.36, 0.19), seed), tip.pow(0.8));
  m.positionNode = sway(tip.mul(tip), 0.2, seed.mul(6));

  const mesh = new THREE.InstancedMesh(geo, m, q.grass);
  const mat = new THREE.Matrix4(), rot = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let n = 0;
  for (let tries = 0; n < q.grass && tries < q.grass * 40; tries++) {
    const x = (rand() - 0.5) * 100, z = 58 - rand() * 90, h = heightAt(x, z);
    if (h < 1.5 || h > 9 || slopeAt(x, z) > 0.55) continue;
    if (fbm(x * 0.13, z * 0.13, 40, 3) < 0.06 + rand() * 0.12) continue;
    const s = 0.7 + rand() * 0.9;
    mesh.setMatrixAt(n++, mat.compose(new THREE.Vector3(x, h - 0.03, z), rot.setFromAxisAngle(up, rand() * 6.28), new THREE.Vector3(s, s, s)));
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  mesh.castShadow = q.smallShadows;
  mesh.computeBoundingSphere();
  return mesh;
}
