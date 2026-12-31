import * as THREE from 'three/webgpu';
import { beforeAll, expect, it } from 'vitest';
import { LIGHT, Pack, Packs, packing } from './pack';
import { lattice } from './items';

const wood = new THREE.MeshStandardNodeMaterial(), earth = new THREE.MeshStandardNodeMaterial(), clear = new THREE.MeshStandardNodeMaterial({ transparent: true });
const cast = (m: THREE.Mesh) => Object.assign(m, { castShadow: true, receiveShadow: true });
const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};
const cabin = () => {
  const g = new THREE.Group(), door = new THREE.Group(), side = new THREE.Group();
  side.position.set(1, 0, 2);
  side.rotation.y = 1;
  side.add(cast(new THREE.Mesh(lattice(2, 2, 8, 21, 0.02, true), wood)), cast(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.1), earth)));
  g.add(side, cast(new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 3), wood)), cast(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), clear)), door);
  door.add(cast(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1), wood)));
  return { g, door };
};
/** Somme signée des volumes : change de signe si les faces se retournent. */
const volume = (g: THREE.BufferGeometry) => {
  const p = g.attributes.position, [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()), i = g.index!;
  let v = 0;
  for (let k = 0; k < i.count; k += 3) v += a.fromBufferAttribute(p, i.getX(k)).dot(b.fromBufferAttribute(p, i.getX(k + 1)).cross(c.fromBufferAttribute(p, i.getX(k + 2)))) / 6;
  return v;
};

beforeAll(() => packing);

it('ne fait qu’un maillage par matière, sans rien déplacer, et laisse la porte à part', () => {
  const { g, door } = cabin(), before = new THREE.Box3().setFromObject(g, true), p = new Pack(g, [door]), after = new THREE.Box3().setFromObject(g, true);
  expect(p.size).toBe(3);
  expect(meshes(g)).toHaveLength(4);
  expect(door.parent).toBe(g);
  expect(before.min.distanceTo(after.min) + before.max.distanceTo(after.max)).toBeLessThan(1e-4);
});

it('garde les teintes propres et les attributs différents séparés', () => {
  const g = new THREE.Group(), a = cast(new THREE.Mesh(new THREE.BoxGeometry(), wood)), b = cast(new THREE.Mesh(new THREE.BoxGeometry(), wood)), c = cast(new THREE.Mesh(new THREE.BoxGeometry(), wood)), kin = {};
  b.userData.kin = kin;
  c.geometry.setAttribute('robe', new THREE.BufferAttribute(new Float32Array(24), 1));
  g.add(a, b, c);
  expect(new Pack(g).size).toBe(3);
  expect(meshes(g).filter((m) => m.userData.kin === kin)).toHaveLength(1);
});

it('une pièce posée en miroir garde ses faces au dehors', () => {
  const g = new THREE.Group(), m = cast(new THREE.Mesh(new THREE.BoxGeometry(), wood));
  m.scale.x = -1;
  g.add(m);
  new Pack(g);
  expect(volume(meshes(g)[0].geometry)).toBeCloseTo(1);
});

it('de loin : bien moins de triangles, la même silhouette, et une seule ombre', () => {
  const { g, door } = cabin(), p = new Pack(g, [door]);
  p.lighten();
  const walls = meshes(g).find((m) => m.material === wood && m.parent === g && m.visible && m.layers.test(new THREE.Layers()))!, near = walls.geometry, full = near.index!.count;
  p.show(LIGHT.at + 5, false, null);
  expect(walls.geometry.index!.count).toBeLessThan(full * 0.45);
  // Aucun point nouveau : la forme légère choisit parmi ceux qui existent.
  expect(walls.geometry.attributes.position).toBe(near.attributes.position);
  // Une seule silhouette porte l'ombre de tout ce qui est fondu et opaque.
  expect(meshes(g).filter((m) => m.castShadow && m.parent === g && !(m.material as THREE.Material).transparent)).toHaveLength(1);
  // Sans hésiter à la frontière.
  p.show(LIGHT.at - 0.5, false, null);
  expect(walls.geometry).not.toBe(near);
  p.show(LIGHT.at - 5, false, null);
  expect(walls.geometry).toBe(near);
});

it('ce qu’une colline cache n’est pas dessiné ; un ouvrage refait ou retiré ne laisse rien', () => {
  const packs = new Packs(), { g, door } = cabin(), eye = new THREE.Vector3(0, 1.6, 0);
  g.position.set(60, 0, 0);
  packs.add(g, [door]);
  packs.show(eye, () => 0, null, true);
  expect(meshes(g).filter((m) => m.layers.mask === 1).every((m) => m.visible)).toBe(true);
  packs.show(eye.setX(2), (x) => (x > 20 && x < 40 ? 30 : 0), null);
  expect(meshes(g).filter((m) => m.layers.mask === 1).some((m) => m.visible)).toBe(false);
  packs.drop(g);
  packs.show(eye.setX(4), () => 0, null);
  expect(meshes(g).filter((m) => m.layers.mask === 1).some((m) => m.visible)).toBe(false);
});
