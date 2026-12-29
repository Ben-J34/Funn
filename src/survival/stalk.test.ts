import { expect, it } from 'vitest';
import { canStalk, quiet, scentOf, surprise, windWord } from './stalk';

it('on ne se met à l’affût qu’armé, les pieds au sec et les mains libres', () => {
  expect(canStalk({ armed: true, busy: false, depth: 0 })).toBe(true);
  expect(canStalk({ armed: false, busy: false, depth: 0 })).toBe(false);
  expect(canStalk({ armed: true, busy: true, depth: 0 })).toBe(false);
  expect(canStalk({ armed: true, busy: false, depth: 0.9 })).toBe(false);
});

it('à l’affût, on approche bien plus près, et plus encore sans bouger', () => {
  expect(quiet(false, 1)).toBe(1);
  expect(quiet(true, 1)).toBeLessThan(0.6);
  expect(quiet(true, 0)).toBeLessThan(quiet(true, 1));
});

it('le vent porte l’odeur : contre lui, elles te sentent moins', () => {
  const wind = { x: 1, z: 0, force: 1 };
  expect(scentOf(10, 0, wind)).toBeGreaterThan(1.3);
  expect(scentOf(-10, 0, wind)).toBeLessThan(0.9);
  expect(scentOf(0, 10, wind)).toBeCloseTo(1);
  expect(scentOf(10, 0, wind, 1)).toBeLessThan(scentOf(10, 0, wind));
  expect(windWord(scentOf(10, 0, wind))).toContain('porte ton odeur');
  expect(windWord(scentOf(-10, 0, wind))).toContain('ne te sent pas');
  expect(windWord(1)).toBe('');
});

it('le premier coup compte plus sur une bête qui n’a rien vu, et sur elle seule', () => {
  expect(surprise(true, 0, false)).toBeGreaterThan(1.5);
  for (const v of [surprise(false, 0, false), surprise(true, 0.9, false), surprise(true, 0, true)]) expect(v).toBe(1);
});
