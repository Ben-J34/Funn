import { expect, it } from 'vitest';
import { assemble, canAssemble } from './assemble';
import { BASES } from './matter';
import { CRAFTS, MAX_RAFT_PARTS, fitsRaft, paceUnder, raftSpot, raftState, refloat } from './raft';

it('va plus vite et plus haut avec de l’instable', () => {
  const { bois, liane, algue } = BASES;
  const f = assemble([bois, bois, bois, liane]).item;
  const plain = raftState([f, f, f, liane, liane]);
  const odd = raftState([f, f, f, liane, liane, algue, algue, algue, algue]);
  expect(odd.speed).toBeGreaterThan(plain.speed);
  expect(odd.hover).toBeGreaterThan(plain.hover);
});

it('avance mieux avec le vent, et avance toujours', () => {
  const sailed = { speed: 4.3, sails: 2 }, bare = { speed: 1.7, sails: 0 };
  expect(paceUnder(sailed, 1, 1)).toBeGreaterThan(paceUnder(sailed, 0, 1));
  expect(paceUnder(sailed, 0, 1)).toBeGreaterThan(paceUnder(sailed, -1, 1));
  expect(paceUnder(sailed, -1, 0.7)).toBeGreaterThan(bare.speed);
  // Sans voile, le vent ne change rien.
  expect(paceUnder(bare, 1, 1.9)).toBe(bare.speed);
});

it('trouve toujours une place à une meilleure pièce', () => {
  const { bois, liane, bambou, toile } = BASES;
  const solid = assemble([bois, bois, bois, liane]).item, hollow = assemble([bambou, bambou, bambou, liane]).item, sail = assemble([toile, toile, bois, liane]).item;
  const base = [solid, solid, solid, liane, liane];
  expect(raftSpot(base, hollow)).toBe(-1);
  // Cinq flotteurs de front : le creux prend la place d'un plein, jamais l'inverse.
  const wide = [solid, solid, hollow, solid, solid, liane, liane];
  expect(raftSpot(wide, hollow)).toBe(0);
  expect(raftSpot(wide, solid)).toBeNull();
  expect(raftSpot(Array(5).fill(hollow), hollow)).toBeNull();
  // Un pont encombré de liens fait encore place à une voile, sans se défaire.
  const crowded = [solid, solid, solid, ...Array(MAX_RAFT_PARTS - 3).fill(liane)], at = raftSpot(crowded, sail)!;
  expect(crowded[at]).toBe(liane);
  expect(raftState(crowded.map((p, i) => (i === at ? sail : p))).ready).toBe(true);
  expect(raftSpot(crowded, liane)).toBeNull();
  expect(raftSpot([...base, sail, sail], sail)).toBeNull();
});

it('passe du radeau à la pirogue, puis au voilier, sans rien perdre', () => {
  const { bois, liane, bambou, toile, resine, cuivre } = BASES, make = (...p: (typeof bois)[]) => assemble(p).item;
  const solid = make(bois, bois, bois, liane), hollow = make(bambou, bambou, bambou, liane), sail = make(toile, toile, bois, liane), claie = make(bois, bois, liane), helm = make(claie, bois, bois, liane);
  const ribs = make(bois, bois, liane, liane), nailed = make(cuivre, bois, bois), pirogue = make(ribs, toile, toile, resine), voilier = make(ribs, nailed, nailed, resine);
  expect([pirogue.plan, voilier.plan]).toEqual(['pirogue', 'voilier']);
  const raft = [solid, solid, hollow, liane, liane, sail, sail, helm], one = refloat(raft, pirogue), two = refloat(one.parts, voilier);
  expect(one.parts.length + one.back.length).toBe(raft.length + 1);
  // Elle garde le meilleur flotteur, une voile et le gouvernail.
  expect(one.parts).toEqual(expect.arrayContaining([pirogue, hollow, sail, helm]));
  expect(one.back.filter((p) => p === solid)).toHaveLength(2);
  expect(two.back).toEqual(expect.arrayContaining([pirogue, hollow]));
  const s = [raft, one.parts, [...two.parts, sail]].map(raftState);
  expect(s.map((x) => x.ready)).toEqual([true, true, true]);
  expect(s.map((x) => x.kind)).toEqual(['radeau', 'pirogue', 'voilier']);
  expect(s[1].speed).toBeGreaterThan(s[0].speed);
  expect(s[2].speed).toBeGreaterThan(s[1].speed);
  expect(s[2].load).toBeGreaterThan(s[1].load);
  expect(CRAFTS.voilier.days).toBeLessThan(CRAFTS.pirogue.days);
  // Vent debout, c'est la coque bordée qui perd le moins.
  const lost = s.map((x) => paceUnder(x, -1, 1) / paceUnder(x, 0, 1));
  expect(lost[2]).toBeGreaterThan(lost[1]);
  expect(raftState([pirogue]).ready).toBe(false);
  expect(raftSpot([pirogue], hollow)).toBe(-1);
  expect(raftSpot([pirogue, solid], hollow)).toBe(1);
  expect(raftSpot([voilier], hollow)).toBeNull();
  // Une coque en remplace une autre, dans un sens ou dans l'autre, jamais la même.
  expect(raftSpot([voilier], pirogue)).toBe(-1);
  expect(raftSpot([voilier], voilier)).toBeNull();
});

it('voit plus grand : deux coques sous un plancher, puis deux mâts, une parure et une lampe', () => {
  const { bois, liane, bambou, toile, resine, cuivre, nacre } = BASES, make = (...p: (typeof bois)[]) => assemble(p).item;
  const ribs = make(bois, bois, liane, liane), nailed = make(cuivre, bois, bois), pirogue = make(ribs, toile, toile, resine), claie = make(bois, bois, liane), sail = make(toile, toile, bois, liane), hollow = make(bambou, bambou, bambou, liane);
  const double = make(pirogue, pirogue, claie, liane), tall = make(ribs, nailed, ribs, nailed), bead = make(nacre, nacre, liane), lamp = make(claie, toile, resine);
  expect([double.plan, tall.plan, bead.plan, lamp.plan]).toEqual(['double', 'goelette', 'parure', 'fanal']);
  // Trop de pièces pour tout autre assemblage : seules ces deux coques dépassent la mesure.
  expect(canAssemble([pirogue, pirogue])).toBe(false);
  const two = refloat([pirogue, hollow, liane, sail], double);
  expect(two.back).toEqual(expect.arrayContaining([pirogue, hollow]));
  const a = raftState(two.parts), b = raftState([tall, sail, sail, sail]), v = raftState([make(ribs, nailed, nailed, resine), sail, sail]), p = raftState([pirogue, hollow, liane, sail]);
  expect([a.ready, b.ready]).toEqual([true, true]);
  expect(p.speed).toBeLessThan(a.speed);
  expect(a.speed).toBeLessThan(v.speed);
  expect(v.speed).toBeLessThan(b.speed);
  expect(b.load).toBeGreaterThan(v.load);
  // Ce qui est beau ne tient lieu ni de lien ni de flotteur, et ne se met qu'une fois.
  expect(fitsRaft(bead) && fitsRaft(lamp)).toBe(true);
  expect(raftSpot([tall], bead)).toBe(-1);
  expect(raftSpot([tall, bead], bead)).toBeNull();
  expect(raftState([pirogue, hollow, bead, bead, bead]).ready).toBe(false);
  expect(refloat([tall, bead, lamp], double).parts).toEqual([double, bead, lamp]);
});
