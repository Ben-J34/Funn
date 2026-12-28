import { afterEach, expect, it } from 'vitest';
import { LAGOON, MANGROVE } from './grande';
import { setIsle } from './isle';
import { heightAt, shoreZ } from './terrain';
import { EBB, openAt, seaAt, setEbb } from './tide';

afterEach(() => {
  setEbb(0);
  setIsle('epave');
});

it('hors des grandes marées, la mer est à zéro partout', () => {
  expect(seaAt(0, 60)).toBe(0);
  expect(seaAt(40, -80)).toBe(0);
});

it('retirée, elle découvre de quoi marcher longtemps devant la plage', () => {
  for (const id of ['epave', 'grande'] as const) {
    setIsle(id);
    setEbb(1);
    for (const x of [-12, 0, 12]) {
      const z = shoreZ(x);
      let far = 0;
      while (far < 30 && heightAt(x, z + far) > seaAt(x, z + far)) far += 0.25;
      expect(far).toBeGreaterThan(4);
    }
    setEbb(0);
  }
});

it('la rivière garde son eau ; le lagon et la mangrove suivent la mer', () => {
  setIsle('grande');
  setEbb(1);
  expect(seaAt(15, 12)).toBeCloseTo(0, 1);
  expect(seaAt(40, 33)).toBeCloseTo(0, 1);
  expect(seaAt(LAGOON.x, LAGOON.z)).toBeCloseTo(-EBB, 5);
  expect(seaAt(MANGROVE.x, MANGROVE.z)).toBeCloseTo(-EBB, 5);
  expect(openAt(0, 150)).toBe(1);
});
