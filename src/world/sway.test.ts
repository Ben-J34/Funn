import { expect, it } from 'vitest';
import { Strand, type Limb, type Vec } from './sway';

const rest: Vec[] = [[0, 1, 0.1], [0, 0.88, 0.12], [0, 0.75, 0.12], [0, 0.62, 0.12]];
const leg = (z: number): Limb[] => [{ a: [0, 0.95, 0], b: [0, 0.5, z] }];
const shift = (x: number, z = 0) => rest.map((p) => [p[0] + x, p[1], p[2] + z] as Vec);
const calm: Vec = [0, 0, 0];

it('pend sans bouger quand rien ne bouge', () => {
  const s = new Strand(rest, leg(0), 0.06);
  for (let i = 0; i < 240; i++) s.update(1 / 60, rest, leg(0), calm);
  s.points.forEach((p, i) => expect(Math.hypot(p[0] - rest[i][0], p[1] - rest[i][1], p[2] - rest[i][2])).toBeLessThan(0.03));
});

it('traîne derrière la marche, puis se remet en place ; ne s’étire jamais', () => {
  const s = new Strand(rest, [], 0.05);
  let most = 0;
  for (let i = 0; i < 60; i++) {
    s.update(1 / 60, shift(i * 0.03), [], calm);
    most = Math.max(most, s.points[0][0] - s.points[3][0]);
    for (let k = 1; k < 4; k++) expect(Math.hypot(...[0, 1, 2].map((c) => s.points[k][c] - s.points[k - 1][c]))).toBeCloseTo(Math.hypot(...[0, 1, 2].map((c) => rest[k][c] - rest[k - 1][c])), 5);
  }
  expect(most).toBeGreaterThan(0.04);
  for (let i = 0; i < 300; i++) s.update(1 / 60, shift(1.77), [], calm);
  expect(Math.abs(s.points[3][0] - 1.77)).toBeLessThan(0.02);
});

it('est poussée par la jambe qui avance, sans la laisser passer', () => {
  const s = new Strand(rest, leg(0), 0.06);
  for (let i = 0; i < 120; i++) s.update(1 / 60, rest, leg(Math.min(0.35, i * 0.01)), calm);
  // La cuisse est venue devant : le bas du pan est plus loin qu'elle.
  const [, y, z] = s.points[3], front = (0.35 * (0.95 - y)) / 0.45;
  expect(z).toBeGreaterThan(front + 0.05);
});

it('repart du repos quand l’attache saute, et garde la même allure à 20 comme à 120 images', () => {
  const s = new Strand(rest, [], 0.05);
  s.update(1 / 60, shift(50), [], calm);
  expect(s.points[3][0]).toBeCloseTo(50, 1);
  const end = [20, 120].map((fps) => {
    const q = new Strand(rest, [], 0.05);
    for (let i = 1; i <= fps; i++) q.update(1 / fps, shift((i / fps) * 1.2), [], calm);
    return q.points[3][0];
  });
  expect(Math.abs(end[0] - end[1])).toBeLessThan(0.05);
});
