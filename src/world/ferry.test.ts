import { afterAll, beforeAll, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { Ferry, OFFING, harbour, type Port } from './ferry';
import { HEARTH } from './grande';
import { setIsle } from './isle';
import type { Items } from './items';
import { heightAt } from './terrain';
import { seaAt } from './tide';

beforeAll(() => setIsle('grande'));
afterAll(() => setIsle('epave'));
const all = (x: number, z: number, free = () => true): Port[] => {
  const g = harbour(x, z, free);
  let s = g.next();
  while (!s.done) s = g.next();
  return s.value;
};

it('trouve, de presque partout, une plage d’où le large est libre', () => {
  for (const [x, z] of [[-20, 57], [HEARTH.x, HEARTH.z], [0, 30], [60, 0], [-60, 20], [0, 62]]) {
    const ports = all(x, z);
    expect(ports.length, `${x} ${z}`).toBeGreaterThan(0);
    for (const p of ports.slice(0, 3)) {
      // Derrière le premier pas, la terre continue : jamais un cordon de sable entouré d'eau.
      for (let d = 0; d < 2.5; d += 0.4) expect(heightAt(p.ax - p.dx * d, p.az - p.dz * d)).toBeGreaterThan(0.35);
      expect(Math.hypot(p.dx, p.dz)).toBeCloseTo(1);
      for (let d = 6; d < OFFING; d += 6) expect(heightAt(p.x + p.dx * d, p.z + p.dz * d)).toBeLessThan(0);
    }
  }
  expect(all(0, 30, () => false)).toEqual([]);
});

it('la pirogue flotte au large, se pose sur le sable, et vire avant de repartir', () => {
  const look = () => ({ mat: new THREE.MeshBasicMaterial() }), ferry = new Ferry({ looks: { bois: look(), toile: look(), liane: look(), resine: look() } } as unknown as Items), [port] = all(0, 30), g = ferry.group;
  expect([ferry.out, g.visible, ferry.deckAt(0, 0)]).toEqual([false, false, null]);
  ferry.sight(port, [1, 0.5, 0.3], OFFING);
  ferry.move(0.05, 80, false);
  expect(Math.abs(g.position.y - seaAt(g.position.x, g.position.z))).toBeLessThan(0.3);
  // La proue d'abord, et celui qui la mène regarde la terre, les pieds dans la coque.
  const ahead = () => new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
  expect(ahead().dot(new THREE.Vector3(port.dx, 0, port.dz))).toBeLessThan(-0.95);
  const { x, z, yaw } = ferry.seat;
  expect(Math.sin(yaw) * port.dx + Math.cos(yaw) * port.dz).toBeLessThan(-0.95);
  expect(ferry.deckAt(x, z)).toBeCloseTo(g.position.y + 0.13);
  expect(ferry.shell.solids).toHaveLength(0);
  ferry.move(0.05, 0, false);
  expect([ferry.beached, ferry.shell.solids.length, [...ferry.feet()].length]).toEqual([true, 1, 1]);
  expect(g.position.y).toBeGreaterThanOrEqual(heightAt(g.position.x, g.position.z));
  for (let off = 0; off < 40; off += 0.1) ferry.move(0.05, off, true);
  expect(ahead().dot(new THREE.Vector3(port.dx, 0, port.dz))).toBeGreaterThan(0.95);
  ferry.gone();
  expect([ferry.out, ferry.beached, g.visible]).toEqual([false, false, false]);
});

it('les grandes coques aussi se tirent sur la plage, celui qui mène sur le plancher', () => {
  const look = () => ({ mat: new THREE.MeshBasicMaterial() }), ferry = new Ferry({ looks: { bois: look(), toile: look(), liane: look(), resine: look() } } as unknown as Items), [port] = all(0, 30), g = ferry.group;
  for (const boat of ['double', 'voilier'] as const) {
    ferry.sight(port, [1, 1, 1], OFFING, boat);
    expect(g.children.filter((c) => c.visible)).toHaveLength(1);
    ferry.move(0.05, 60, false);
    expect(g.position.y - seaAt(g.position.x, g.position.z)).toBeCloseTo(0.16, 0);
    ferry.move(0.05, 0, false);
    const { x, z } = ferry.seat, deck = ferry.deckAt(x, z)!;
    expect(deck).toBeGreaterThan(seaAt(x, z));
    expect(ferry.shell.solids).toHaveLength(1);
    // La toile regarde le ciel, la proue la terre.
    const box = new THREE.Box3().setFromObject(g.children.find((c) => c.visible)!), wide = box.getSize(new THREE.Vector3());
    expect(box.max.y - g.position.y).toBeGreaterThan(4.5);
    expect(Math.max(wide.x, wide.z)).toBeGreaterThan(5);
    ferry.gone();
  }
});
