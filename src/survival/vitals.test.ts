import { expect, it } from 'vitest';
import { Vitals } from './vitals';

it('refroidit lentement, plus vite dans l’eau, et se réchauffe au feu', () => {
  const dry = new Vitals(), wet = new Vitals(), fire = new Vitals();
  dry.update(30, { depth: 0, nearFire: false, exposure: 1 });
  wet.update(30, { depth: 1, nearFire: false, exposure: 1 });
  fire.update(5, { depth: 0, nearFire: true, exposure: 1 });
  expect(wet.warmth).toBeLessThan(dry.warmth);
  expect(fire.warmth).toBeGreaterThan(0.8);
});

it('laisse au moins cinq minutes avant l’effondrement, puis fait repartir', () => {
  const v = new Vitals();
  let t = 0;
  while (!v.update(1, { depth: 0, nearFire: false, exposure: 1 })) t++;
  expect(t).toBeGreaterThan(300);
  expect(v.warmth).toBeGreaterThan(0.4);
});
