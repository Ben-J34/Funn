import { describe, expect, it } from 'vitest';
import { PLANS, type DiscoveryId, BRANCHES } from '../craft/plans';
import { ERAS, KNACKS, ahead, draw, eraName, eraOf, mastery, offer, type Knack } from './eras';

const ids = new Set(BRANCHES.flatMap((b) => b.items.map((d) => d.id)));
/** Ce qu'il faut savoir, au plus court, pour être à une époque. */
const upTo = (i: number, from = 0): Set<DiscoveryId> => new Set(ERAS.slice(0, i + 1).flatMap((e) => [...(e.key ? [e.key] : []), ...e.ways.slice(from, from + e.need)]));

describe('époques', () => {
  it('ne demandent que des trouvailles qui existent, au choix', () => {
    for (const e of ERAS) {
      for (const w of [...e.ways, ...(e.key ? [e.key] : [])]) expect(ids.has(w), w).toBe(true);
      expect(e.ways.includes(e.key!)).toBe(false);
      if (e.need) expect(e.ways.length).toBeGreaterThanOrEqual(e.need * 2);
    }
  });
  it('se franchissent dans l’ordre, sans en sauter', () => {
    for (let i = 0; i < ERAS.length; i++) expect(eraOf(upTo(i))).toBe(i);
    const late = upTo(ERAS.length - 1);
    late.delete('pot');
    expect(eraOf(late)).toBe(1);
  });
  it('par des chemins différents', () => {
    expect(eraOf(new Set(['corde', ...ERAS[1].ways.slice(-ERAS[1].need)]))).toBe(1);
  });
  it('ne finissent jamais, et chacune a son nom', () => {
    const all = upTo(ERAS.length - 1), names = new Set<string>();
    for (let t = 0; t < 14; t++) {
      expect(eraOf(all, t)).toBe(ERAS.length - 1 + t);
      names.add(eraName(ERAS.length + t, 42).name);
    }
    expect(names.size).toBe(14);
    expect(eraName(ERAS.length, 1).name === eraName(ERAS.length, 2).name && eraName(ERAS.length, 3).name === eraName(ERAS.length, 4).name).toBe(false);
    // Le cercle ne remplace pas les époques encore à franchir.
    expect(eraOf(upTo(2), 5)).toBe(2);
  });
  it('disent le chemin parcouru, jamais une recette', () => {
    expect(ahead(new Set()).share).toBe(0);
    for (let i = 0; i < ERAS.length; i++) {
      const { share, scent } = ahead(upTo(i));
      expect(share).toBeLessThan(1);
      expect(scent.length).toBeGreaterThan(20);
      for (const p of PLANS) if (p.name.length > 4) expect(scent.toLowerCase().split(/[^a-zà-ÿ]+/), p.name).not.toContain(p.name.toLowerCase());
    }
  });
});

describe('tours de main', () => {
  it('se proposent par trois, toujours les mêmes tant qu’on n’a pas choisi', () => {
    for (let s = 0; s < 50; s++) {
      const three = offer(s, ['fil']);
      expect(new Set(three).size).toBe(3);
      expect(three).not.toContain('fil');
      expect(offer(s, ['fil'])).toEqual(three);
    }
  });
  it('changent d’une partie à l’autre', () => {
    expect(new Set(Array.from({ length: 40 }, (_, s) => offer(s * 7919, []).join())).size).toBeGreaterThan(25);
  });
  it('s’apprennent tous avant de revenir, puis s’approfondissent de moins en moins', () => {
    const have: Knack[] = [];
    for (let i = 0; i < Object.keys(KNACKS).length; i++) have.push(offer(5, have)[0]);
    expect(new Set(have).size).toBe(have.length);
    expect(offer(5, have).length).toBe(3);
    const twice = mastery(['mer', 'mer'], 'mer');
    expect(mastery(['mer'], 'mer')).toBe(1);
    expect(twice).toBeGreaterThan(1);
    expect(twice).toBeLessThan(2);
    expect(mastery(Array(200).fill('mer') as Knack[], 'mer')).toBeLessThanOrEqual(2.5);
  });
  it('tirent un sort bien étalé', () => {
    const all = Array.from({ length: 4000 }, (_, i) => draw(12345, i, i % 7)), mean = all.reduce((a, b) => a + b) / all.length;
    expect(mean).toBeGreaterThan(0.47);
    expect(mean).toBeLessThan(0.53);
    expect(Math.min(...all)).toBeLessThan(0.01);
    expect(Math.max(...all)).toBeGreaterThan(0.99);
  });
});
