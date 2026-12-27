import { expect, it } from 'vitest';
import { heightAt, shoreZ, slopeAt } from './terrain';

it('forme une île : relief au centre, eau profonde tout autour', () => {
  expect(heightAt(0, -5)).toBeGreaterThan(4);
  for (let a = 0; a < 6.28; a += 0.2) expect(heightAt(Math.sin(a) * 115, Math.cos(a) * 115)).toBeLessThan(-2.5);
});

it('offre une plage praticable du rivage jusqu’à 12 m dans les terres', () => {
  for (const x of [-15, 0, 15]) {
    const z = shoreZ(x);
    for (let i = 1; i < 12; i++) {
      expect(heightAt(x, z - i)).toBeGreaterThan(0);
      expect(slopeAt(x, z - i)).toBeLessThan(0.45);
    }
  }
});
