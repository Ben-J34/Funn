import { describe, expect, it } from 'vitest';
import { PAINT, paintHour } from './drawn';
import { HANDOVER } from './sky';

const seen = () => Object.values(PAINT).flatMap((u) => u.value.toArray() as number[]);

describe('palette du style Dessin', () => {
  it.each([[false], [true]])('tourne sans à-coup, du plein jour à la nuit (matin : %s)', (dawn) => {
    let before: number[] | null = null, last = 0;
    for (let h = 0.95; h > -0.95; h -= 0.005) {
      const { power, daylight, fog } = paintHour(h, 0, 0, dawn), now = [...seen(), power / 3, daylight, fog * 300];
      expect(now.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      if (before) last = Math.max(last, ...now.map((v, i) => Math.abs(v - before![i])));
      before = now;
    }
    expect(last).toBeLessThan(0.08);
  });

  it('éteint la lumière quand le soleil laisse la place à la lune', () => {
    expect(paintHour(HANDOVER, 0, 0).power).toBeCloseTo(0, 5);
    expect(paintHour(0.5, 0, 0).power).toBeGreaterThan(2);
    expect(paintHour(-0.4, 0, 0).power).toBeGreaterThan(0.8);
  });

  it('retire ses couleurs sous une dépression, sans éteindre l’image', () => {
    paintHour(0.5, 0, 0);
    const clear = PAINT.top.value.clone();
    const { power, daylight } = paintHour(0.5, 1, 0), grey = PAINT.top.value;
    expect(Math.max(...grey.toArray()) - Math.min(...grey.toArray())).toBeLessThan(Math.max(...clear.toArray()) - Math.min(...clear.toArray()));
    expect(power).toBeGreaterThan(0.2);
    expect(daylight).toBeGreaterThan(0.7);
  });

  it('le matin n’a pas les couleurs du soir, et les deux se rejoignent à midi comme à minuit', () => {
    const at = (h: number, dawn: boolean) => (paintHour(h, 0, 0, dawn), seen()), gap = (h: number) => Math.max(...at(h, true).map((v, i) => Math.abs(v - at(h, false)[i])));
    expect(gap(0.08)).toBeGreaterThan(0.1);
    expect(gap(0.5)).toBe(0);
    expect(gap(-0.6)).toBe(0);
  });

  it('oppose l’ombre au soleil : lui tire vers l’orange, elle vers le bleu', () => {
    for (const h of [0.02, 0.1, 0.3, 0.8]) for (const dawn of [false, true]) {
      paintHour(h, 0, 0, dawn);
      const warm = (k: 'sun' | 'edge' | 'sky') => PAINT[k].value.x - PAINT[k].value.z;
      expect(warm('sun')).toBeGreaterThan(0.2);
      expect(warm('edge')).toBeGreaterThan(0.2);
      expect(warm('sky')).toBeLessThan(-0.2);
    }
  });
});
