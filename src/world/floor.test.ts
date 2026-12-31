import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { Floor, STRIDES } from './floor';

const SEG = 16, SIZE = 64;
const made = (h: (x: number, z: number) => number, range = 20) => {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return new Floor(p.array as Float32Array, g.attributes.normal.array as Float32Array, SEG, 4, SIZE, new THREE.MeshBasicMaterial(), range);
};
/** Surface vue de dessus, jupes exclues : elles sont verticales. */
const area = (m: THREE.Mesh) => {
  const { index, drawRange, attributes: { position: p } } = m.geometry, [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  let sum = 0;
  for (let k = 0; k < drawRange.count; k += 3) {
    a.fromBufferAttribute(p, index!.getX(k));
    b.fromBufferAttribute(p, index!.getX(k + 1)).sub(a);
    c.fromBufferAttribute(p, index!.getX(k + 2)).sub(a);
    sum += b.cross(c).y / 2;
  }
  return sum;
};

it('couvre toute l’île d’un seul tenant, à toutes les finesses, faces vers le ciel', () => {
  const f = made((x) => Math.sin(x));
  for (const x of [0, 40, 400]) {
    for (const t of f.tiles) f.place(t, { x, z: 0 }, false);
    f.gather(null, null);
    expect(area(f.meshes[0])).toBeCloseTo(SIZE * SIZE, 1);
  }
  expect(f.tiles.every((t) => t.level === STRIDES.length - 1)).toBe(true);
});

it('ne dessine que ce que l’on voit, et ne recopie rien tant que rien ne change', () => {
  const f = made(() => 1), left = (b: THREE.Sphere) => b.center.x < 0, { index } = f.meshes[0].geometry;
  f.gather(left, () => false);
  expect(area(f.meshes[0])).toBeCloseTo((SIZE * SIZE) / 2, 1);
  expect(f.meshes[1].visible).toBe(false);
  const was = index!.version;
  f.gather(left, () => false);
  expect(index!.version).toBe(was);
  f.gather((b) => b.center.z < 0, () => false);
  expect(index!.version).toBeGreaterThan(was);
});

it('laisse de côté le fond que l’eau cache, et ce qui est derrière une colline', () => {
  const f = made((x) => (x > 0 ? -9 : 1));
  // Le bord d'une tuile à x = 0 est encore hors de l'eau.
  expect(f.tiles.length).toBeLessThan(16);
  for (const t of f.tiles) f.place(t, { x: 0, z: 0 }, true);
  f.gather(null, null);
  expect(f.meshes[0].visible).toBe(false);
});
