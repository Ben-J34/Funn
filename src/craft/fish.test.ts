import { expect, it } from 'vitest';
import { cook, portionsOf, usesOf } from './assemble';
import { FISH } from './fish';
import { smoke } from './kiln';
import { BASES } from './matter';
import { rolesOf } from './plans';
import { familyOf } from './sort';

it('chaque poisson est un vivre : il se cuit, se fume, et nourrit selon sa taille', () => {
  for (const m of Object.values(FISH)) {
    expect(familyOf(m), m.name).toBe('vivre');
    expect(cook(m)?.fish, m.name).toBe(m.fish);
    expect(smoke(m)?.name).toMatch(/fumée?$/);
    expect(portionsOf(cook(m)!)).toBeGreaterThan(portionsOf(m));
    // Ce qui se mange ne doit pas passer pour un manche ou une nappe.
    expect(rolesOf(m, usesOf(m)), m.name).toEqual(rolesOf(BASES.poisson, usesOf(BASES.poisson)));
  }
  expect(portionsOf(FISH.congre)).toBeGreaterThan(3 * portionsOf(FISH.sardine));
  expect(cook(FISH.dorade)!.name).toBe('Dorade cuite');
});
