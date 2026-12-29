import { expect, it } from 'vitest';
import { COARSEST, Pace, SHARE } from './pace';

const run = (p: Pace, fps: number, n: number) => { for (let i = 0; i < n; i++) p.measure(fps); return p.ratio; };

it('affine l’image d’une machine à l’aise, une seule fois', () => {
  const p = new Pace(1, 1.25, 1.5);
  expect(run(p, 60, 10)).toBe(1.25);
  expect(run(p, 60, 10)).toBe(1.5);
  // Trop pour elle : on revient, et on ne réessaie plus.
  expect(run(p, 50, 4)).toBeCloseTo(1.275);
  expect(run(p, 60, 200)).toBeCloseTo(1.275);
});

it('rend la finesse en plus avant de toucher à celle de l’écran', () => {
  const p = new Pace(1, 1.25, 1.5);
  expect(run(p, 55, 8)).toBe(1);
  expect(run(p, 55, 100)).toBe(1);
  expect(run(p, 30, 100)).toBe(COARSEST);
});

it('vise plus haut sur un écran rapide, et ne réagit pas à un à-coup', () => {
  const p = new Pace(1, 1.25, 1.25);
  run(p, 120, 6);
  expect(run(p, 80, 3)).toBe(1.25);
  run(p, 118, 1);
  expect(run(p, 80, 5)).toBeCloseTo(1.0625);
});

it('laisse un téléphone à la densité de son écran tant qu’il suit', () => {
  const p = new Pace(2.6, 1.5, 2);
  expect(run(p, 56, 100)).toBe(1.5);
  expect(run(p, 30, 4)).toBeCloseTo(1.305);
  expect(run(p, 20, 100)).toBeCloseTo(2.6 * SHARE);
});

it('rend sa netteté au téléphone après un ralentissement passager', () => {
  const p = new Pace(2.6, 1.5, 2);
  run(p, 25, 12);
  expect(p.ratio).toBeLessThan(1.2);
  expect(run(p, 59, 120)).toBe(2);
});

it('ne fait pas clignoter la netteté quand un palier est trop haut', () => {
  const p = new Pace(2.6, 1.5, 2);
  let changes = 0;
  // 60 images par seconde jusqu'à 1,5, 48 au-dessus : dix minutes de jeu.
  for (let i = 0; i < 1200; i++) if (p.measure(p.ratio > 1.55 ? 48 : 60)) changes++;
  expect(changes).toBeLessThan(14);
  expect(p.ratio).toBeLessThanOrEqual(1.75);
});

it('dépouille le monde quand la finesse ne suffit plus, et le remplit d’abord ensuite', () => {
  const p = new Pace(2.6, 1.5, 2, 2);
  run(p, 45, 8);
  expect([p.lean, p.ratio < 1.5]).toEqual([0, true]);
  run(p, 30, 60);
  expect(p.lean).toBe(2);
  const low = p.ratio;
  run(p, 60, 130);
  expect([p.lean, p.ratio]).toEqual([1, low]);
  run(p, 60, 400);
  expect([p.lean, p.ratio]).toEqual([0, 2]);
});
