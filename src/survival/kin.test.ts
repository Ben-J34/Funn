import { expect, it } from 'vitest';
import { blend, CRAFT, isKin, outing, rankOf, relative, rootOf, TRADES, type KinId } from './kin';
import { stores } from './village';

it('tire une famille sans fin, toujours la même pour une graine, jamais deux fois la même personne', () => {
  for (const seed of [1, 77, 4242]) {
    const all = Array.from({ length: 60 }, (_, i) => relative(seed, i + 1));
    expect(all).toEqual(Array.from({ length: 60 }, (_, i) => relative(seed, i + 1)));
    expect(new Set(all.map((r) => r.id)).size).toBe(60);
    // Les six familles à chaque tour : personne ne ressemble à tout le monde.
    for (let k = 0; k < 60; k += 6) expect(all.slice(k, k + 6).map((r) => r.like).sort()).toEqual([...TRADES].sort());
    for (const r of all) {
      expect(isKin(r.id) && rootOf(r.id)).toBe(r.like);
      expect(rankOf(r.id)).toBe(r.n);
      expect(r.trades[0]).toBe(r.like);
      expect(r.trades[1]).not.toBe(r.like);
      // Chacun sait au moins nourrir.
      expect(r.trades.some((t) => ['passeur', 'semeuse', 'pisteur'].includes(t))).toBe(true);
      expect(r.tall).toBeGreaterThan(0.93);
      expect(r.tall).toBeLessThan(1.06);
      for (const v of [...r.cloth, ...r.hair, r.skin]) expect(v).toBeGreaterThan(0.3);
    }
    expect(new Set(all.map((r) => `${r.cloth}|${r.bond}|${r.trades}`)).size).toBeGreaterThan(40);
  }
  expect(relative(1, 1)).not.toEqual(relative(2, 1));
});

it('deux métiers font ce qu’aucun ne ferait seul, et cela se range quelque part', () => {
  for (const a of TRADES) for (const b of TRADES) if (a !== b) {
    const m = blend([a, b]);
    expect(m).toBe(blend([b, a]));
    expect(m.plan, `${a} ${b} : ${m.name}`).toBeTruthy();
    expect(m.props.instabilite).toBeLessThan(0.5);
    expect(stores(m) || !!m.plan).toBe(true);
  }
  expect(Object.keys(CRAFT).sort()).toEqual([...TRADES].sort());
});

it('se croisent à tour de rôle, un par famille', () => {
  const kin = Array.from({ length: 15 }, (_, i) => ({ id: relative(9, i + 1).id })), seen = new Set<KinId>();
  for (let day = 0; day < 20; day++) {
    const out = outing(kin, day, 3);
    expect(out).toHaveLength(3);
    expect(new Set(out.map(rootOf)).size).toBe(3);
    out.forEach((id) => seen.add(id));
  }
  expect(seen.size).toBe(15);
  expect(outing([], 3, 3)).toEqual([]);
  expect(outing(kin.slice(0, 1), 3, 3)).toHaveLength(1);
});
