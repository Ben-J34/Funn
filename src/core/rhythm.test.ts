import { describe, expect, it } from 'vitest';
import { DOZE, LULL, Rhythm, TEMPOS, readTempo, type Sight } from './rhythm';

/** Images dessinées en dix secondes sur un écran de `hz`, chaque battement un peu en avance ou en retard. */
const drawn = (r: Rhythm, hz: number, sight: Sight = 'plein', from = 0, awake = true): number => {
  let n = 0;
  for (let i = 0; i < hz * 10; i++) {
    const t = from + (i * 1000) / hz + Math.sin(i * 7.3) * 0.8;
    if (awake) r.stir(t);
    if (r.due(t, sight)) n++;
  }
  return n / 10;
};

describe('rythme des images', () => {
  it('s’en tient à soixante, quel que soit l’écran', () => {
    for (const hz of [60, 75, 90, 120, 144]) expect(drawn(new Rhythm('fluide'), hz), `${hz} Hz`).toBeCloseTo(60, -0.5);
    // Sur un écran ordinaire, pas une image ne saute.
    expect(drawn(new Rhythm('fluide'), 60)).toBe(60);
    expect(drawn(new Rhythm('fluide'), 59.94)).toBeGreaterThan(59.8);
  });

  it('suit le choix du joueur', () => {
    expect(drawn(new Rhythm('libre'), 120)).toBe(120);
    for (const hz of [60, 90, 120]) expect(drawn(new Rhythm('econome'), hz), `${hz} Hz`).toBeCloseTo(30, -0.5);
    expect(readTempo(null, true)).toBe('fluide');
    expect(readTempo(null, false)).toBe('libre');
    expect(readTempo('econome', false)).toBe('econome');
    expect(readTempo('n’importe quoi', true)).toBe('fluide');
  });

  it('ne dessine presque rien quand on ne voit rien', () => {
    expect(drawn(new Rhythm('fluide'), 120, 'cache')).toBeLessThan(13);
    expect(drawn(new Rhythm('libre'), 120, 'menu')).toBeLessThan(31);
  });

  it('ralentit quand plus rien ne bouge, et repart au premier geste', () => {
    const r = new Rhythm('fluide');
    r.stir(0);
    r.due(0, 'plein');
    expect(drawn(r, 60, 'plein', LULL * 1000 + 50, false)).toBeLessThan(31);
    expect(r.full).toBe(false);
    expect(drawn(r, 60, 'plein', DOZE * 1000 + 50, false)).toBeLessThan(16);
    const t = DOZE * 1000 + 2e4;
    r.stir(t);
    expect(r.due(t, 'plein')).toBe(true);
    expect(r.due(t + 16.7, 'plein')).toBe(true);
    expect(r.full).toBe(true);
  });

  it('une machine lente n’est pas ralentie davantage', () => {
    expect(drawn(new Rhythm('fluide'), 41)).toBe(41);
    expect(drawn(new Rhythm('econome'), 24)).toBe(24);
    for (const { most, finest } of Object.values(TEMPOS)) expect(most >= 30 && finest >= 1.5).toBe(true);
  });
});
