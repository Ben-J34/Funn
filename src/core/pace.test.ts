import { expect, it } from 'vitest';
import { COARSEST, Pace } from './pace';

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
  expect(run(p, 50, 8)).toBe(1);
  expect(run(p, 50, 100)).toBe(1);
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
  const p = new Pace(3, 1.5, 1.5);
  expect(run(p, 50, 100)).toBe(1.5);
  expect(run(p, 30, 4)).toBeCloseTo(1.275);
});
