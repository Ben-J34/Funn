import { expect, it } from 'vitest';
import { Climate, DAWN, DAY_SECONDS, stormAt, sunAt } from './climate';

it('commence au petit matin, soleil bas sur la mer', () => {
  const [x, y, z] = sunAt(DAWN);
  expect(x).toBeCloseTo(-0.48, 1);
  expect(y).toBeCloseTo(0.2, 2);
  expect(z).toBeCloseTo(0.85, 1);
});

it('fait tourner le soleil sans saut, avec un jour plus long que la nuit', () => {
  let up = 0;
  for (let i = 0; i < 2000; i++) {
    const a = sunAt(i / 1000), b = sunAt((i + 1) / 1000);
    expect(Math.hypot(...a)).toBeCloseTo(1, 5);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.02);
    if (a[1] > 0) up++;
  }
  expect(up / 2000).toBeCloseTo(0.64, 1);
});

it('annonce toujours la pluie par des nuages, et laisse un début calme', () => {
  const c = new Climate();
  let wet = 0;
  for (let i = 0; i < 6000; i++) {
    c.days = i / 500;
    if (c.days < 0.33) expect(stormAt(c.days)).toBe(0);
    expect(Math.abs(stormAt(c.days) - stormAt(c.days + 0.002))).toBeLessThan(0.08);
    if (c.rain > 0) expect(c.clouds).toBeGreaterThan(0.85);
    if (c.rain > 0.3) wet++;
  }
  expect(wet / 6000).toBeGreaterThan(0.05);
  expect(wet / 6000).toBeLessThan(0.3);
});

it('la nuit et la pluie refroidissent, sans dépasser le triple', () => {
  const c = new Climate();
  let most = 0, least = 9;
  for (c.days = DAWN; c.days < 12; c.days += 0.003) { most = Math.max(most, c.chill); least = Math.min(least, c.chill); }
  expect(new Climate().chill).toBeCloseTo(1, 1);
  expect(most).toBeGreaterThan(1.5);
  expect(most).toBeLessThan(3);
  expect(least).toBeLessThan(0.75);
});

it('dormir mène au matin suivant, une sieste non', () => {
  const c = new Climate();
  c.days = 0.8;
  expect(c.night).toBe(true);
  c.rest();
  expect(c.days).toBeCloseTo(1 + DAWN, 5);
  c.days = 3.01; // juste avant l'aube
  c.rest();
  expect(c.days).toBeCloseTo(3 + DAWN, 5);
  c.days = 0.3;
  c.rest();
  expect(c.days).toBeCloseTo(0.42, 5);
});

it('le sol trempe sous la pluie puis sèche', () => {
  const c = new Climate();
  c.days = 0.46;
  for (let i = 0; i < 40; i++) c.update(1);
  expect(c.soaked).toBeGreaterThan(0.8);
  c.days = 0.1;
  for (let i = 0; i < DAY_SECONDS * 0.12; i++) c.update(1);
  expect(c.soaked).toBe(0);
});
