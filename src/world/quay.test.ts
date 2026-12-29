import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { OFFING, harbour, type Port } from './ferry';
import { fromQuay, QUAY, quayAt, quayDeck, quayFits, quayFoot, quayHard, quayLevel, quayOn, quayPort, quaySide, quayTaken, toQuay, type Quay } from './quay';
import { touch } from './solids';
import { setIsle } from './isle';
import { heightAt } from './terrain';

beforeAll(() => setIsle('grande'));
afterAll(() => setIsle('epave'));

const open = () => true;
const shores = (x: number, z: number): Port[] => {
  const search = harbour(x, z, open, 70);
  let s = search.next();
  while (!s.done) s = search.next();
  return s.value;
};
const quays = (): Quay[] => [[-20, 57.8], [40, 40], [0, 60], [-60, 30]].flatMap(([x, z]) => shores(x, z).flatMap((p) => quayOn(p, open) ?? []));

it('trouve où se poser autour d’un village, et refuse ce qui est pris', () => {
  for (const at of [[-20, 57.8], [40, 40], [0, 60]]) expect(shores(at[0], at[1]).some((p) => quayOn(p, open)), at.join()).toBe(true);
  const q = quays()[0];
  expect(quayFits(q, (x, z) => Math.hypot(x - q.x, z - q.z) > 1)).toBe(false);
});

it('se foule du sable jusqu’au bout, et les planches du joueur sont les mêmes', () => {
  for (const q of quays().slice(0, 8)) {
    const deck = quayDeck(q), ray = new THREE.Raycaster();
    deck.updateMatrixWorld(true);
    let last = heightAt(...fromQuay(q, 0, -QUAY.ramp - 0.2));
    for (let b = -QUAY.ramp + 0.05; b < QUAY.long - 0.05; b += 0.2) {
      const [x, z] = fromQuay(q, 0.2, b), y = quayAt(q, x, z)!;
      expect(Math.abs(y - last)).toBeLessThan(0.25);
      last = y;
      ray.set(new THREE.Vector3(x, 9, z), new THREE.Vector3(0, -1, 0));
      expect(Math.abs(ray.intersectObject(deck)[0].point.y - y)).toBeLessThan(0.08);
    }
    const at = (a: number, b: number) => quayAt(q, ...fromQuay(q, a, b));
    expect([at(QUAY.half + 0.1, 1), at(QUAY.pier + 0.1, 5), at(0, QUAY.long + 0.1)]).toEqual([null, null, null]);
    expect(at(QUAY.half - 0.1, 1)).toBe(quayLevel(q));
    expect(quayFoot(q, ...fromQuay(q, 0, -QUAY.ramp - 0.5))).toBe(true);
    const [a, b] = toQuay(q, ...fromQuay(q, 1.3, -0.7));
    expect([a, b].map((n) => +n.toFixed(6))).toEqual([1.3, -0.7]);
  }
});

it('la voile qui vient longe la jetée sans la toucher, et l’on y descend sur les planches', () => {
  for (const q of quays().slice(0, 8)) {
    const p = quayPort(q);
    expect(quayAt(q, p.ax, p.az, 0.2)).not.toBeNull();
    // Le large lui est ouvert, tout droit.
    for (let d = 0; d < 20; d += 1) expect(heightAt(p.x + p.berth![0] * 1.3 + p.dx * d, p.z + p.berth![1] * 1.3 + p.dz * d)).toBeLessThan(-0.25);
    for (let d = 20; d < OFFING; d += 6) expect(heightAt(p.x + p.dx * d, p.z + p.dz * d)).toBeLessThan(0);
    // La place du passeur est de l'autre côté.
    expect(quayTaken(q, p.x + p.berth![0], p.z + p.berth![1])).toBe(false);
    expect(quayTaken(q, ...fromQuay(q, -2, QUAY.berth))).toBe(true);
    // À couple, on débarque ; au large, non.
    expect(quaySide(q, ...fromQuay(q, 2.2, 6), 2.1)).not.toBeNull();
    expect(quaySide(q, ...fromQuay(q, 6, 6), 2.1)).toBeNull();
  }
});

it('rien ne barre le passage, de la rampe au bout de la jetée', () => {
  const all = quayHard(4, 0);
  expect(all.length).toBeGreaterThan(5);
  for (let b = 0; b < QUAY.long - 0.9; b += 0.15) expect(all.every((s) => touch([0, 0.6, b], s).gap > 0.3), b.toFixed(2)).toBe(true);
});
