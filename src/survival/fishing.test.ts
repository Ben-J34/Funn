import { expect, it } from 'vitest';
import { FISH_IDS, type FishId } from '../craft/fish';
import { rng } from '../core/noise';
import { FISHES, Line, abundance, speciesAt, weigh, type Spot } from './fishing';
import { yearAt } from './seasons';

const beach: Spot = { depth: 1.2, sun: 0.7, dark: 0, rain: 0, calm: 0, fresh: 0, lagoon: 0, mangrove: 0, shoal: 0, year: yearAt(2) };
const bitten = (id: FishId, kg: number, seed = 1, supple = 0.4) => {
  const line = new Line(1, id, kg, supple, rng(seed));
  while (line.phase !== 'prise') line.update(0.05);
  line.update(FISHES[id].window * 0.42);
  return line;
};
/** Mène un combat ; `pull` décide à chaque instant. Rend l'issue et sa durée. */
function fight(line: Line, pull: (l: Line) => boolean, long = 180): [string, number] {
  expect(line.strike(8)).toBe('ferre');
  for (let t = 0; t < long; t += 0.05) {
    const e = line.update(0.05, pull(line));
    if (e === 'casse' || e === 'decroche') return [e, t];
    if (line.out <= 2) return ['pris', t];
  }
  return ['jamais', long];
}
/** Un pêcheur ordinaire : il relâche un peu après que le poisson s'est enfui, et reprend un peu après son repos. */
const hand = () => {
  let late = 0, was = false;
  return (l: Line) => {
    if (l.running !== was) { was = l.running; late = 8; }
    return late-- > 0 ? was : !was || l.tension < 0.35;
  };
};

it('frémit toujours avant de plonger, et ne se ferre qu’alors', () => {
  for (const r of [0, 0.5, 0.99]) {
    const line = new Line(1, 'sar', 0.5, 0.4, () => r), seen: string[] = [];
    let t = 0;
    expect(line.strike(8)).toBe('rien');
    while (line.phase !== 'prise') { const e = line.update(0.05); if (e) seen.push(e); t += 0.05; if (line.phase === 'fremit') expect(line.strike(8)).toBe('effarouche'); }
    expect(seen.at(-1)).toBe('prise');
    expect(seen.filter((e) => e === 'touche')).toHaveLength(FISHES.sar.nibbles);
    expect(t).toBeLessThan(20);
  }
});

it('laisse filer ce qu’on ne ferre pas, puis recommence', () => {
  const line = new Line(1, 'sar', 0.5, 0.4, () => 0);
  while (line.phase !== 'prise') line.update(0.05);
  expect(line.update(FISHES.sar.window + 0.1)).toBe('echappe');
  expect(line.phase).toBe('attente');
});

it('pique mieux au milieu de la plongée', () => {
  const at = (k: number) => {
    const line = new Line(1, 'bar', 2, 0.4, () => 0.5);
    while (line.phase !== 'prise') line.update(0.01);
    line.update(FISHES.bar.window * k);
    line.strike(8);
    return line.hooked;
  };
  expect(at(0.45)).toBe(1);
  expect(at(0.02)).toBeLessThan(0.7);
  expect(at(0.97)).toBeLessThan(0.4);
});

it('tout poisson se ramène, même le plus gros, en tirant quand il se repose', () => {
  for (const id of FISH_IDS) for (let seed = 1; seed < 9; seed++) {
    const [end, t] = fight(bitten(id, FISHES[id].kg[1], seed), hand());
    expect(`${id} ${end}`).toBe(`${id} pris`);
    expect(t).toBeLessThan(90);
  }
  expect(fight(bitten('sardine', 0.1), hand())[1]).toBeLessThan(9);
  expect(fight(bitten('congre', 10), hand())[1]).toBeGreaterThan(14);
});

it('tirer sans relâche casse le fil sur un gros, pas sur un petit', () => {
  expect(fight(bitten('sardine', 0.1), () => true)[0]).toBe('pris');
  expect(fight(bitten('sar', 0.4), () => true)[0]).toBe('pris');
  for (const id of ['bar', 'congre', 'raie'] as const) expect(fight(bitten(id, FISHES[id].kg[1]), () => true)[0]).toBe('casse');
});

it('un fil qu’on laisse mou finit par se décrocher', () => {
  for (const id of ['sardine', 'bar', 'congre'] as const) expect(fight(bitten(id, FISHES[id].kg[0]), () => false)[0]).toBe('decroche');
});

it('une canne souple pardonne davantage', () => {
  const last = (supple: number) => { const l = bitten('congre', 10, 3, supple); return fight(l, () => true)[1]; };
  expect(last(0.9)).toBeGreaterThan(last(0));
});

it('donne plus au large et aux heures basses, moins au même endroit', () => {
  const day = { depth: 0.6, sun: 0.7, rain: 0, tired: 0 };
  expect(abundance({ ...day, depth: 4 })).toBeGreaterThan(abundance(day));
  expect(abundance({ ...day, sun: 0 })).toBeGreaterThan(abundance(day));
  expect(abundance({ ...day, tired: 3 })).toBeLessThan(abundance(day) / 2);
});

it('chacun a son lieu, son heure et sa saison', () => {
  const often = (s: Partial<Spot>) => {
    const n = Object.fromEntries(FISH_IDS.map((id) => [id, 0])) as Record<FishId, number>;
    for (let i = 0; i < 400; i++) n[speciesAt({ ...beach, ...s }, (i + 0.5) / 400)]++;
    return n;
  };
  const top = (s: Partial<Spot>) => Object.entries(often(s)).sort((a, b) => b[1] - a[1])[0][0];
  expect(top({})).toBe('sar');
  expect(top({ shoal: 1 })).toBe('sardine');
  expect(top({ sun: 0, rain: 1 })).toBe('bar');
  expect(top({ depth: 3, dark: 1, sun: -0.6 })).toBe('lanterne');
  expect(top({ calm: 1, fresh: 1 })).toBe('perche');
  expect(top({ calm: 1, mangrove: 1, dark: 1 })).toBe('anguille');
  expect(top({ calm: 1, lagoon: 1 })).toBe('perroquet');
  expect(often({ depth: 3, year: yearAt(7.5) }).maquereau).toBeGreaterThan(3 * often({ depth: 3 }).maquereau);
  expect(often({ year: yearAt(12.5) }).raie).toBeGreaterThan(2 * often({}).raie);
  expect(often({ dark: 1, sun: -0.6 }).congre).toBeGreaterThan(20);
  // Jamais d'eau douce ni de lagon sur la première île.
  const first = often({ dark: 0.5 });
  expect(first.perche + first.anguille + first.perroquet).toBe(0);
});

it('les gros sont rares', () => {
  expect(weigh('bar', 0)).toBeCloseTo(0.8);
  expect(weigh('bar', 1)).toBeCloseTo(5.5);
  expect(weigh('bar', 0.5)).toBeLessThan(2);
});
