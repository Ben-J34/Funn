import { expect, it } from 'vitest';
import { departed, haul, readTrip, returned, sailing, type Trip } from './expeditions';
import { farOf } from './isles';

it('part vers les îles trouvées, et en revient avec ce qui n’existe que là', () => {
  const trips: Trip[] = [];
  for (let d = 0; d < 90; d += 0.125) {
    const t = sailing(11, [2, 5], d, d + 0.125);
    if (t) trips.push(t);
  }
  expect(trips.length).toBe(30);
  expect(new Set(trips.map((t) => t.to))).toEqual(new Set([2, 5]));
  trips.forEach((t, i) => {
    // Rentré avant de pouvoir repartir.
    if (i) expect(t.from).toBeGreaterThan(trips[i - 1].until);
    const goods = haul(11, t), own = farOf(11, t.to).kin.map((k) => k.key);
    expect(own).toContain(goods[0][0].key);
    expect(goods.reduce((n, [, k]) => n + k, 0)).toBeLessThanOrEqual(4);
    expect(haul(11, t)).toEqual(goods);
    expect(departed(11, t)).toContain(farOf(11, t.to).name);
    expect(returned(11, t, goods)).toContain(goods[0][0].name.toLowerCase());
  });
  expect(sailing(11, [], 0, 3)).toBeNull();
});

it('se relit d’une sauvegarde', () => {
  const t = { to: 2, from: 3.2, until: 4.9 };
  expect(readTrip(JSON.parse(JSON.stringify(t)))).toEqual(t);
  for (const bad of [null, 'x', { ...t, to: 0 }, { ...t, until: 1 }, { ...t, until: 99 }, { ...t, from: NaN }]) expect(readTrip(bad)).toBeUndefined();
});
