import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { sprouts } from '../survival/garden';
import { usesOf } from './assemble';
import { BASES, PROPERTIES, type Matter } from './matter';
import { breeds, cross, variety } from './breed';
import { rolesOf } from './plans';

const { igname, liane, baies, algue, pierre, poisson } = BASES;

it('ne nomme aucune matière', () => {
  const code = readFileSync(new URL('./breed.ts', import.meta.url), 'utf8');
  for (const id of Object.keys(BASES)) expect(code).not.toMatch(new RegExp(`['".]${id}\\b`));
});

it('donne toujours le même enfant, qui tient des deux', () => {
  const a = cross(igname, liane), b = cross(igname, liane);
  expect(a).toEqual(b);
  expect(a.key).not.toBe(igname.key);
  expect(a.props.souplesse).toBeGreaterThan(igname.props.souplesse);
  expect(a.content).toEqual(igname.content);
  expect(cross(liane, igname).key).not.toBe(a.key);
});

it('laisse tranquille ce qui ne se croise pas', () => {
  expect(cross(igname, igname)).toBe(igname);
  expect(cross(igname, pierre)).toBe(igname);
  expect(breeds({ ...igname, cooked: true })).toBe(false);
  expect(variety(baies, { ...baies.props, durete: 0.08 })).toBe(baies);
});

it('accorde le nom', () => {
  expect(variety(baies, { ...baies.props, durete: 0.4 }).name).toBe('Baies coriaces');
  expect(variety(igname, { ...igname.props, vivant: 0.95, souplesse: 0.5 }).name).toBe('Igname vigoureuse et souple');
  expect(variety(poisson, { ...poisson.props, instabilite: 0.7 }).name).toBe('Poisson frémissant');
  expect(variety(baies, { ...baies.props, inflammabilite: 0.5 }).name).toBe('Baies résineuses');
});

it('ne tarit pas : de lignée en lignée, du neuf, encore semable, et bon à d’autres rôles', () => {
  const seen = new Map<string, Matter>();
  let stock = [igname, liane, baies, algue];
  for (let i = 0; i < 6; i++) {
    const young = stock.flatMap((a) => stock.map((b) => cross(a, b, 0.5))).filter(sprouts);
    for (const m of young) seen.set(m.key, m);
    stock = [...new Map(young.map((m) => [m.key, m])).values()].filter((_, k) => k % 3 === i % 3).slice(0, 8);
    expect(stock.length).toBeGreaterThan(1);
  }
  expect(seen.size).toBeGreaterThan(120);
  for (const m of seen.values()) for (const k of PROPERTIES) expect(m.props[k]).toBeGreaterThanOrEqual(0);
  const roles = new Set([...seen.values()].flatMap((m) => rolesOf(m, usesOf(m))));
  expect(roles.has('lien') && roles.has('vivre')).toBe(true);
  expect(roles.size).toBeGreaterThan(2);
});
