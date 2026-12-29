import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { CELL, Frame, HIGH, begin, type Form, type Place } from '../craft/frame';
import { BASES, type Matter } from '../craft/matter';
import { Building } from './building';
import type { Items } from './items';
import { shove } from './solids';

const { bois, liane, fougere, argile, toile } = BASES, make = (...p: Matter[]) => assemble(p).item;
const claie = make(bois, bois, liane), mur = make(claie, make(argile, fougere)), toit = make(fougere, bois, liane), porte = make(claie, toile, bois, liane);
const mat = new THREE.MeshStandardNodeMaterial(), items = { looks: new Proxy({}, { get: () => ({ mat }) }) } as unknown as Items;
const flat = { ground: () => 3, taken: () => null };
const place = (form: Form, i = 0, j = 0, k = 0, d = 0): Place => ({ form, i, j, k, d });
const start = () => {
  const { frame } = begin('sol', claie, 0, 0, 0, flat);
  frame.put(place('sol'), claie);
  return frame;
};
const cabin = () => {
  const f = start();
  f.put(place('porte', 0, 0, 0, 0), porte);
  for (const p of [place('mur', 0, 0, 0, 1), place('mur', 0, -1, 0, 0), place('mur', -1, 0, 0, 1)]) f.put(p, mur);
  f.put(place('faite', 0, 0, 1), toit);
  return f;
};

it('la porte ne laisse passer qu’ouverte, les murs jamais', () => {
  const f = cabin(), b = new Building(f, items), door = [...f.all].find((p) => p.form === 'porte')!;
  const stops = (x: number, z: number) => !!shove(x, z, f.y, b.near(x, z, 0.3), 0.25);
  expect(stops(0, 1)).toBe(true);
  expect(stops(1, 0)).toBe(true);
  f.swing(door);
  b.refresh();
  expect(stops(0, 1)).toBe(false);
  expect(stops(0.8, 1)).toBe(true);
  // Dedans, on circule ; au-dessus, le mur n'arrête plus personne.
  expect(stops(0, 0)).toBe(false);
  expect(shove(1, 0, f.y + HIGH * 2, b.near(1, 0, 0.3), 0.25)).toBeNull();
});

it('on touche du regard la pièce que l’on voit', () => {
  const f = cabin(), b = new Building(f, items), eye = new THREE.Vector3(0, f.y + 1.6, -3.4);
  expect(b.aimed(eye, new THREE.Vector3(0, 0, 1), 4)!.piece).toMatchObject({ form: 'mur', i: 0, j: -1, d: 0 });
  expect(b.aimed(eye, new THREE.Vector3(0, 0, -1), 4)).toBeNull();
  expect(b.aimed(new THREE.Vector3(0, f.y + 1.6, 0), new THREE.Vector3(0, -1, 0), 4)!.piece.form).toBe('sol');
});

it('une grande construction tient en peu de dessins, et seul le quartier touché est refait', () => {
  const f = start();
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) f.put(place('sol', i, j), claie);
  const b = new Building(f, items), before = [...b.group.children];
  expect(f.size).toBe(64);
  expect(before.length).toBeLessThanOrEqual(12);
  f.put(place('mur', 7, 7, 0, 1), mur);
  b.refresh();
  const kept = before.filter((o) => b.group.children.includes(o));
  expect(kept.length).toBeGreaterThan(before.length / 2);
  expect(kept.length).toBeLessThan(before.length);
  expect(b.walkable).toBe(true);
  // Le plancher foulé couvre tout, d'un seul tenant.
  b.deck.geometry.computeBoundingBox();
  const { min, max } = b.deck.geometry.boundingBox!;
  expect(min.x).toBeLessThan(-0.99);
  expect(max.x).toBeGreaterThan(7 * CELL + 0.99);
});

it('sans plancher, rien à fouler', () => {
  const f = new Frame(0, 0, 0, 3, () => 3);
  f.put(place('barriere'), claie);
  expect(new Building(f, items).walkable).toBe(false);
});
