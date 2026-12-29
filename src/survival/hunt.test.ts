import { expect, it } from 'vitest';
import { usesOf } from '../craft/assemble';
import { BASES } from '../craft/matter';
import { rolesOf } from '../craft/plans';
import { BEASTS } from './bestiary';
import { GAME, NATURE, charges, spoils, wasted } from './hunt';
import { ASTIR } from './seasons';

it('chaque bête a sa page, sa saison, et ne dit son usage que si elle se chasse', () => {
  for (const s of GAME) {
    const page = BEASTS.get(s)!, prey = spoils(s, true).length > 0;
    expect(page, s).toBeTruthy();
    expect(!!page.use, s).toBe(prey);
    expect(prey, s).toBe(!NATURE[s].spared && !NATURE[s].tiny);
    for (let d = 0; d < 20; d++) expect(ASTIR[s](d)).toBeGreaterThanOrEqual(0);
  }
});

it('une lame sauve davantage, les grosses bêtes donnent plus', () => {
  expect(spoils('sanglier', true).length).toBeGreaterThan(spoils('chevre', false).length);
  expect(spoils('sanglier', true).length).toBeGreaterThan(spoils('lapin', true).length);
  expect([wasted('lapin', false), wasted('lapin', true), wasted('crabe', false)]).toEqual([true, false, false]);
});

it('seul le sanglier fonce, blessé ou serré de près', () => {
  const s = NATURE.sanglier;
  expect(charges(s, s.hp, 0.9, 0.8)).toBe(false);
  expect(charges(s, s.hp, 0.4, 0.8)).toBe(true);
  expect(charges(s, s.hp - 1, 1.5, 1.2)).toBe(true);
  for (const k of GAME) if (k !== 'sanglier') expect(charges(NATURE[k], 0.01, 0.1, 0.7)).toBe(false);
});

it('ce qu’elles laissent sert à tout ce qui convient déjà', () => {
  const roles = (id: 'graisse' | 'corne' | 'plume') => rolesOf(BASES[id], usesOf(BASES[id]));
  expect(roles('graisse')).toContain('poix');
  expect(roles('plume')).toContain('nappe');
  expect(roles('corne')).toEqual(expect.arrayContaining(['dur', 'perle']));
});
