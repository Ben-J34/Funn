import { describe, expect, it } from 'vitest';
import { STRIPS, crest } from './drift';

describe('paysage de l’accueil', () => {
  it('compte cinq couches, de plus en plus rapides vers l’avant', () => {
    expect(STRIPS.length).toBe(5);
    for (let i = 1; i < 5; i++) expect(STRIPS[i].pace).toBeGreaterThan(STRIPS[i - 1].pace * 1.8);
    // Les montagnes bougent à peine : moins d'un tiers de centième d'écran par seconde.
    expect(STRIPS[0].pace).toBeLessThan(0.33);
  });

  it.each([[2, 5, true], [5, 7, true], [11, 6, false], [17, 5, false], [23, 9, false]])('se referme sans marche ni cassure (graine %i)', (seed, waves, sharp) => {
    const at = (u: number) => crest(u, seed, waves, sharp), step = 1 / 4000;
    let inside = 0;
    for (let u = 0.1; u < 0.9; u += step) inside = Math.max(inside, Math.abs(at(u + step) - at(u)));
    expect(at(0)).toBeCloseTo(at(1), 9);
    expect(Math.abs(at(1 - step) - at(0))).toBeLessThanOrEqual(inside);
    expect(Math.abs(at(step) - at(1))).toBeLessThanOrEqual(inside);
  });
});
