import { afterAll, expect, it } from 'vitest';
import { WEST } from '../survival/climate';
import { FACES, farId, farOf } from '../survival/isles';
import { isle, setIsle } from './isle';
import * as large from './large';
import { FENCE, TOWER, raise } from './relics';
import { calm, freshAt, heightAt, jungle, layOf, meadow, settleSpring, shoreZ } from './terrain';

afterAll(() => setIsle('epave'));

const CASES = [5, 77, 2024].flatMap((seed) => Array.from({ length: 12 }, (_, i): [number, number] => [seed, i + 1]));

it.each(CASES)('une île jouable (graine %i, rang %i)', (seed, n) => {
  setIsle(farId(n), seed);
  const half = isle.size / 2, { face } = isle.far!;
  let dry = 0, high = 0;
  for (let x = -half; x <= half; x += 5) for (let z = -half; z <= half; z += 5) {
    const h = heightAt(x, z);
    for (const v of [h, calm(x, z), jungle(x, z, h), meadow(x, z, h)]) expect(Number.isFinite(v)).toBe(true);
    if (Math.max(Math.abs(x), Math.abs(z)) === half) expect(h).toBeLessThan(-3);
    if (h > 0) dry += 25;
    high = Math.max(high, h);
    // Tout ce qui se sème tient dans l'aire que l'on parcourt.
    if (h > 0.2) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(isle.reach + 12);
  }
  expect(dry).toBeGreaterThan(6000);
  if (face === 'dent') expect(high).toBeGreaterThan(28);
  if (face === 'atoll') expect(high).toBeLessThan(5);
  // On débarque sur du sable, et le radeau trouve de l'eau des deux côtés.
  expect(heightAt(0, shoreZ(0) - 4)).toBeGreaterThan(0.15);
  expect(heightAt(0, shoreZ(0) + 9)).toBeLessThan(-0.4);
  for (const way of [1, -1]) expect(heightAt(WEST[0] * way * isle.bar, WEST[1] * way * isle.bar)).toBeLessThan(-3);
  for (let a = 0; a < 6.3; a += 0.1) expect(heightAt(Math.sin(a) * isle.bar * 0.85, Math.cos(a) * isle.bar * 0.85)).toBeLessThan(-0.8);
  // On fait un bon bout de l'île à pied, jusqu'au vestige et jusqu'à l'eau.
  const { walk, springs, relic } = large.plan();
  expect(walk.length * 9).toBeGreaterThan(dry * 0.55);
  expect(springs.length).toBeGreaterThan(2);
  expect(heightAt(relic.x, relic.z)).toBeGreaterThan(isle.far!.relic === 'coque' ? 0.1 : 1);
  expect(Math.hypot(relic.x, relic.z - shoreZ(0))).toBeGreaterThan(24);
  const well = settleSpring([])!;
  expect(freshAt(...well)).toBe(true);
  expect(settleSpring([{ x: well[0], z: well[1] }])).not.toEqual(well);
  expect(layOf().sheltered).toBe(['atoll', 'croissant', 'marais'].includes(face));
  if (layOf().sheltered) expect(large.plan().walk.length).toBeGreaterThan(0);
});

it('dresse la tour et la clôture là où elles échoient, à presque rien près', () => {
  const kinds = new Set<string>();
  for (const [seed, n] of CASES) {
    setIsle(farId(n), seed);
    if (isle.far!.relic === 'coque') continue;
    const { x, z, yaw } = large.plan().relic;
    expect(raise(TOWER, x, z, yaw, 0.1, heightAt, (f, p) => f.put(p, p.matter))).toBeGreaterThanOrEqual(TOWER.length - 1);
    expect(raise(FENCE, x, z, yaw, 0, heightAt, (f, p) => f.put(p, p.matter))).toBeGreaterThanOrEqual(FENCE.length - 5);
    kinds.add(farOf(seed, n).face);
  }
  expect(kinds.size).toBe(FACES.length);
});
