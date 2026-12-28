import { expect, it } from 'vitest';
import { fallenWood, footprint } from './deadwood';
import { plantJungle } from './forest';
import { heightAt, jungle, shoreZ, slopeAt } from './terrain';

const trunks = plantJungle([], []), lying = fallenWood(trunks);

it('le bois mort se couche sous les grands arbres, toujours aux mêmes endroits', () => {
  expect(lying.length).toBeGreaterThan(35);
  expect(fallenWood(trunks)).toEqual(lying);
  for (const f of lying) {
    const h = heightAt(f.x, f.z);
    expect(jungle(f.x, f.z, h)).toBeGreaterThan(0.45);
    expect(slopeAt(f.x, f.z)).toBeLessThan(0.45);
    expect(Math.hypot(f.x, f.z - shoreZ(0) + 9)).toBeGreaterThan(8);
  }
});

it('laisse passer entre lui, les troncs et les ouvrages', () => {
  for (const f of lying) for (const p of footprint(f)) for (const t of trunks) expect(Math.hypot(t.x - p.x, t.z - p.z) - t.radius - p.radius).toBeGreaterThan(0.7);
  const f = lying[3], hut = { x: f.x, z: f.z, radius: 3 };
  for (const o of fallenWood([...trunks, hut])) for (const p of footprint(o)) expect(Math.hypot(p.x - hut.x, p.z - hut.z)).toBeGreaterThan(3.7);
});
