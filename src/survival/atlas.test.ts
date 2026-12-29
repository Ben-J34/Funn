import { describe, expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { BASES } from '../craft/matter';
import { heightAt, shoreZ } from '../world/terrain';
import { isleOf, setIsle, visiting, isle } from '../world/isle';
import { Chart, known, outlook, rarities, readChart, signsOf } from './atlas';
import { farOf } from './isles';
import { parse } from './save';

const B = BASES;

describe('carte dressée en marchant', () => {
  it('ne montre que ce que l’on a vu', () => {
    const c = new Chart(240);
    expect(c.blank).toBe(true);
    c.look(0, 0, 18);
    expect(c.seen(0, 0) && c.seen(12, -9)).toBe(true);
    expect(c.seen(40, 0) || c.seen(0, 200)).toBe(false);
  });

  it('se relit sans rien perdre, y compris au bord du monde', () => {
    for (const size of [240, 300, 420]) {
      const c = new Chart(size);
      c.look(size / 2 - 3, -size / 2 + 3, 30);
      c.look(10, 40, 18);
      c.note('filon:3', 4, 5);
      c.pin(1, 2);
      const again = new Chart(size, readChart(JSON.parse(JSON.stringify(c.save()))));
      expect(again.cells).toEqual(c.cells);
      expect(again.notes).toEqual(c.notes);
    }
  });

  it('résiste à une sauvegarde abîmée ou plus ancienne', () => {
    expect(readChart(undefined)).toBeUndefined();
    expect(readChart({ seen: 4 })).toBeUndefined();
    const c = new Chart(240, readChart({ seen: '%%pas du tout%%', notes: [null, { what: 'repere', x: 'a', z: 0 }, { what: 'lieu:source', x: 1, z: 2 }] }));
    expect(c.blank).toBe(true);
    expect(c.notes).toEqual([{ what: 'lieu:source', x: 1, z: 2 }]);
    expect(parse(JSON.stringify({ lands: { epave: { camp: [], left: [] } } }))!.lands.epave!.chart).toBeUndefined();
    const kept = new Chart(240);
    kept.look(0, 0, 20);
    expect(parse(JSON.stringify({ lands: { epave: { camp: [], left: [], chart: kept.save() } } }))!.lands.epave!.chart!.seen).toBe(kept.save().seen);
  });

  it('voit plus loin de haut, moins loin sous les arbres', () => {
    expect(outlook(14, 0)).toBeGreaterThan(outlook(1, 0));
    expect(outlook(3, 1)).toBeLessThan(outlook(3, 0));
    expect(outlook(500, 0)).toBeLessThan(60);
  });

  it('se remplit entièrement à force de marcher, sans jamais l’être d’un seul pas', () => {
    const c = new Chart(240), share = () => {
      let land = 0, met = 0;
      for (let x = -80; x <= 80; x += 4) for (let z = -80; z <= 80; z += 4) if (heightAt(x, z) > 0) {
        land++;
        if (c.seen(x, z)) met++;
      }
      return met / land;
    };
    c.look(0, shoreZ(0) - 9, outlook(1.5, 0));
    expect(share()).toBeLessThan(0.15);
    for (let x = -78; x <= 78; x += 9) for (let z = -78; z <= 78; z += 9) if (heightAt(x, z) > -0.5) c.look(x, z, outlook(heightAt(x, z), 1));
    expect(share()).toBeGreaterThan(0.99);
    expect(known(share())).toMatch(/tout entière/);
  });

  it('note chaque trouvaille une fois, et oublie les filons refermés', () => {
    const c = new Chart(420);
    expect(c.note('m:nacre', 0, 0)).toBe(true);
    expect(c.note('m:nacre', 6, 0)).toBe(false);
    expect(c.note('m:nacre', 60, 0)).toBe(true);
    expect(c.note('filon:2', 5, 5)).toBe(true);
    expect(c.note('filon:2', 90, 5)).toBe(false);
    c.prune([{ n: 2, taken: 0, x: 5, z: 5 }]);
    expect(c.notes).toHaveLength(3);
    c.prune([{ n: 7, taken: 0, x: 5, z: 5 }, null]);
    expect(c.notes.every((n) => n.what === 'm:nacre')).toBe(true);
    c.pin(3, 3);
    c.unpin(3, 3);
    expect(c.notes).toHaveLength(2);
  });

  it('tient pour rare ce qui se trouve peu, et ce qui ne vient que d’ici', () => {
    const some = (key: string, n: number, native = false) => Array.from({ length: n }, () => ({ key, native })), rare = rarities([...some('bois', 40), ...some('pierre', 30), ...some('nacre', 5), ...some('ici', 20, true)]);
    expect([...rare].sort()).toEqual(['ici', 'nacre']);
  });
});

describe('signes sur la carte', () => {
  it('montre ouvrages, filons, matières et repères, chacun une fois', () => {
    const house = assemble([assemble([B.bois, B.bois, B.liane]).item, B.bois, B.liane]).item, seed = 5;
    const signs = signsOf('grande', seed, {
      camp: [{ x: 0, z: 0, matter: { ...house, plan: 'grenier', name: 'Grenier' } }, { x: 20, z: 0, matter: { ...house, plan: 'parcelle', name: 'Parcelle' } }, { x: 22, z: 0, matter: { ...house, plan: 'parcelle', name: 'Parcelle' } }] as never,
      lodes: [{ n: 0, taken: 0, x: 50, z: 50 }, { n: 1, taken: 9, x: 70, z: 50, gone: 3 }],
      village: { folk: [], works: [{ n: 0, x: 30, z: 30, yaw: 0 }] } as never,
    }, [{ what: 'filon:0', x: 50, z: 50 }, { what: 'filon:1', x: 70, z: 50 }, { what: 'filon:2', x: 1, z: 1 }, { what: 'm:nacre', x: 9, z: 9 }, { what: 'm:rien', x: 9, z: 9 }, { what: 'lieu:pierres', x: 64, z: -66 }, { what: 'repere', x: 8, z: 8 }], { x: 0, z: 90 });
    const of = (g: string) => signs.filter((s) => s.glyph === g);
    expect(of('grenier')).toHaveLength(1);
    expect(of('champ')).toHaveLength(1);
    expect(of('filon').map((s) => !!s.faint)).toEqual([false, true]);
    expect(of('matiere').map((s) => s.name)).toEqual([B.nacre.name]);
    expect(of('ouvrage')).toHaveLength(1);
    expect(of('radeau')).toHaveLength(1);
    expect(of('repere')[0].own).toBe(true);
    expect(signs.every((s) => /^[A-ZÉL]/.test(s.name))).toBe(true);
  });

  it('nomme le vestige et les matières propres d’une île lointaine', () => {
    const far = farOf(5, 3), signs = signsOf('ile-3', 5, {}, [{ what: 'lieu:vestige', x: 0, z: 0 }, { what: `m:${far.kin[0].key}`, x: 9, z: 9 }]);
    expect(signs.map((s) => s.glyph)).toEqual(['matiere', 'vestige']);
    expect(signs[0].name).toBe(far.kin[0].name);
  });
});

it('regarde une autre île sans quitter la sienne', () => {
  setIsle('epave');
  const here = isle, h = heightAt(3, 4), there = visiting('grande', 0, () => [isle.id, heightAt(3, 4)]);
  expect(there[0]).toBe('grande');
  expect(there[1]).not.toBe(h);
  expect(isle).toBe(here);
  expect(heightAt(3, 4)).toBe(h);
  expect(isleOf('ile-2', 5).size % 6).toBe(0);
});
