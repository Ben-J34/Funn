import { describe, expect, it } from 'vitest';
import { Gait } from './gait';

const walk = (g: Gait, seconds: number, speed: number, running = false) => {
  let steps = 0, x = 0;
  for (let t = 0; t < seconds; t += 1 / 60) if (g.update(1 / 60, (x += speed / 60), 0, 0, true, running)) steps++;
  return steps;
};

describe('démarche', () => {
  it('pose un pied tous les 78 cm en marchant, et reste muette à l’arrêt', () => {
    expect(walk(new Gait(), 10, 1.56)).toBeGreaterThanOrEqual(19);
    expect(walk(new Gait(), 10, 1.56)).toBeLessThanOrEqual(21);
    expect(walk(new Gait(), 10, 0)).toBe(0);
  });

  it('ne compte pas un déplacement soudain pour des pas', () => {
    const g = new Gait();
    expect(g.update(1 / 60, 50, 50, 0, true, false)).toBe(false);
    expect(g.amount).toBe(0);
  });

  it('fléchit à la réception, puis se redresse', () => {
    const g = new Gait();
    for (let i = 0; i < 30; i++) g.update(1 / 60, 0, 0, -i * 0.18, false, false);
    let low = 0;
    for (let i = 0; i < 120; i++) {
      g.update(1 / 60, 0, 0, 0, true, false);
      low = Math.min(low, g.dip);
    }
    expect(low).toBeLessThan(-0.02);
    expect(Math.abs(g.dip)).toBeLessThan(0.005);
  });
});
