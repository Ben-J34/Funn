import { Group, Object3D, Scene, Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import { sparing } from './sparing';

const at = (o: Object3D) => new Vector3().setFromMatrixPosition(o.matrixWorld).toArray();

it('laisse attendre ce qui est caché, et le replace dès qu’on le montre', () => {
  const scene = new Scene(), group = new Group(), still = new Object3D(), leaf = new Object3D();
  still.matrixAutoUpdate = false;
  still.add(leaf);
  group.add(still);
  scene.add(group);
  sparing(scene);
  still.visible = false;
  scene.updateMatrixWorld();
  group.position.x = 4;
  leaf.position.y = 1;
  scene.updateMatrixWorld();
  expect(at(group)).toEqual([4, 0, 0]);
  expect(at(leaf)).toEqual([0, 0, 0]);
  // Le groupe ne bouge plus : l'enfant retrouve pourtant sa place.
  scene.updateMatrixWorld();
  still.visible = true;
  scene.updateMatrixWorld();
  expect(at(leaf)).toEqual([4, 1, 0]);
});

it('fait tout quand on le demande vraiment', () => {
  const scene = new Scene(), group = new Group(), leaf = new Object3D();
  group.visible = false;
  group.add(leaf);
  scene.add(group);
  sparing(scene);
  group.position.x = 2;
  scene.updateMatrixWorld(true);
  expect(at(leaf)).toEqual([2, 0, 0]);
  group.position.x = 3;
  group.updateMatrixWorld();
  expect(at(leaf)).toEqual([3, 0, 0]);
});
