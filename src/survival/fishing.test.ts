import { expect, it } from 'vitest';
import { Line, STRIKE_WINDOW, abundance, speciesAt } from './fishing';

it('frémit toujours avant de plonger, et ne se ferre qu’alors', () => {
  for (const r of [0, 0.5, 0.99]) {
    const line = new Line(1, () => r), seen: string[] = [];
    let t = 0;
    expect(line.strike()).toBe('rien');
    while (line.phase !== 'prise') { const e = line.update(0.05); if (e) seen.push(e); t += 0.05; if (line.phase === 'fremit') expect(line.strike()).toBe('effarouche'); }
    expect(seen).toEqual(['fremit', 'prise']);
    expect(t).toBeLessThan(18);
    expect(line.strike()).toBe('pris');
  }
});

it('laisse filer ce qu’on ne ferre pas, puis recommence', () => {
  const line = new Line(1, () => 0);
  while (line.phase !== 'prise') line.update(0.05);
  expect(line.update(STRIKE_WINDOW + 0.1)).toBe('echappe');
  expect(line.phase).toBe('attente');
});

it('donne plus au large et aux heures basses, moins au même endroit', () => {
  const day = { depth: 0.6, sun: 0.7, rain: 0, tired: 0 };
  expect(abundance({ ...day, depth: 4 })).toBeGreaterThan(abundance(day));
  expect(abundance({ ...day, sun: 0 })).toBeGreaterThan(abundance(day));
  expect(abundance({ ...day, tired: 3 })).toBeLessThan(abundance(day) / 2);
  expect(speciesAt(4, true, 0.1)).toBe('lanterne');
  expect(speciesAt(4, false, 0.1)).toBe('poisson');
  expect(speciesAt(0.6, true, 0.1)).toBe('poisson');
});
