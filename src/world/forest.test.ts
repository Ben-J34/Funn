import { describe, expect, it } from 'vitest';
import { Plots, plantJungle } from './forest';
import { TREES } from './plants';
import { heightAt, jungle, shoreZ, slopeAt } from './terrain';

const wild = plantJungle([], []);

describe('la jungle', () => {
  it('garde les pins en tête, et pousse toujours aux mêmes endroits', () => {
    expect(wild.slice(0, TREES.length).every((t) => t.species === 'pin')).toBe(true);
    expect(plantJungle([], [])).toEqual(wild);
    expect(wild.length).toBeGreaterThan(200);
  });

  it('laisse la plage et l’endroit du réveil dégagés', () => {
    const z = shoreZ(0) - 9;
    for (const t of wild) {
      expect(heightAt(t.x, t.z)).toBeGreaterThan(1.4);
      expect(Math.hypot(t.x, t.z - z)).toBeGreaterThan(4);
    }
  });

  it('laisse passer entre les troncs', () => {
    wild.forEach((a, i) => wild.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius).toBeGreaterThan(0.8)));
  });

  it('garde des clairières où bâtir', () => {
    let clear = 0;
    for (let x = -40; x <= 40; x += 2) for (let z = -40; z <= 40; z += 2) {
      if (heightAt(x, z) > 1.5 && slopeAt(x, z) < 0.4 && jungle(x, z, heightAt(x, z)) < 0.1 && !wild.some((t) => Math.hypot(t.x - x, t.z - z) < 1.9)) clear++;
    }
    expect(clear).toBeGreaterThan(40);
  });

  it('ne pousse pas sur un abri, et ne déplace pas les autres arbres', () => {
    const t = wild[40], around = plantJungle([], [{ x: t.x, z: t.z }]);
    expect(around.some((o) => o.x === t.x && o.z === t.z)).toBe(false);
    expect(wild.filter((o) => around.some((k) => k.x === o.x && k.z === o.z)).length).toBe(around.length);
  });
});

it('trouve un tronc voisin comme si on les regardait tous', () => {
  const plots = new Plots(wild);
  for (let i = 0; i < 4000; i++) {
    const x = Math.sin(i * 1.7) * 90, z = Math.cos(i * 2.3) * 90, r = 0.1 + (i % 20) / 10;
    expect(plots.near(x, z, r)).toBe(wild.some((t) => Math.hypot(t.x - x, t.z - z) < r + t.radius));
  }
});
