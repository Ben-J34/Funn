import { expect, it } from 'vitest';
import { placeFor, shelterState, type Part } from '../craft/shelter';
import { bladeOf, CRAFTS, ease, first, garbOf, huesOf, lend, manners, METAL, proud, readVogue, tide, toolOf, townEra, type Vogue } from './customs';
import { colonyOf } from './neighbours';
import { betterment, GUESTS, Hamlet, pieceOf, readVillage } from './village';

const SEEDS = [1, 7, 42, 9001];

it('une époque passe de main en main, et finit par gagner tout le monde', () => {
  for (const seed of SEEDS) {
    const v = tide(tide(undefined, 2, 10), 3, 20), adopted = (d: number) => GUESTS.filter((g) => manners(seed, v, g, d) === 3).length;
    expect(v).toEqual({ era: 3, from: 2, since: 20 });
    expect(adopted(20)).toBe(0);
    expect(adopted(20.95)).toBeGreaterThan(0);
    expect(adopted(20.95)).toBeLessThan(GUESTS.length);
    expect(adopted(22)).toBe(GUESTS.length);
    const lead = first(seed, GUESTS)!;
    for (const g of GUESTS) for (let d = 20; d < 23; d += 0.1) if (manners(seed, v, g, d) === 3) expect(manners(seed, v, lead, d)).toBe(3);
    // L'ancienne vient en dernier.
    for (let d = 20; d < 24; d += 0.1) if (manners(seed, v, 'ancienne', d) === 3) expect(adopted(d)).toBe(GUESTS.length);
  }
});

it('une partie d’avant n’est pas prise de court : chacun est déjà de son temps', () => {
  const v = tide(undefined, 5, 40);
  for (const g of GUESTS) {
    expect(manners(3, v, g, 40)).toBe(5);
    expect(proud(3, v, g, 40.1)).toBe(false);
  }
  expect(tide(v, 5, 50)).toBe(v);
  expect(tide(v, 4, 50)).toBe(v);
});

it('un outil de métal fait gagner du temps, une seule fois, et jamais une pierre', () => {
  const v: Vogue = { era: 4, from: 2, since: 10 }, tool = toolOf('ancienne', 4), after = lend(1, v, 'ancienne', tool, 10)!;
  expect(manners(1, after, 'ancienne', 10)).toBe(4);
  expect(manners(1, after, 'semeuse', 10)).toBe(2);
  expect(lend(1, after, 'ancienne', tool, 10)).toBeNull();
  expect(lend(1, v, 'ancienne', toolOf('ancienne', 1), 10)).toBeNull();
  expect(lend(1, { era: 2, from: 1, since: 10 }, 'ancienne', tool, 10)).toBeNull();
});

it('chacun a l’outil de son métier, dans le métal du moment, sans fin', () => {
  const plans = (era: number) => Object.fromEntries(Object.keys(CRAFTS).map((w) => [CRAFTS[w as keyof typeof CRAFTS], toolOf(w as keyof typeof CRAFTS, era).plan]));
  expect(plans(0)).toEqual({ cogner: 'hache', 'bêcher': 'houe', chasser: 'lance', couper: 'couteau' });
  for (let era = METAL; era < 14; era++) {
    expect(plans(era).cogner).toBe('cognee');
    expect(bladeOf(era).forged).toBeTruthy();
    for (const w of ['semeuse', 'pisteur', 'potiere'] as const) expect(toolOf(w, era).plan, `${w} ${era}`).toBeTruthy();
    expect(bladeOf(era).name).not.toBe(bladeOf(era + 1).name);
    expect(ease(era)).toBeLessThan(1.4);
  }
  expect(toolOf('potiere', 5)).toBe(toolOf('potiere', 5));
});

it('chaque époque a sa teinte, même celles qui n’ont pas de nom', () => {
  for (const seed of SEEDS) for (let era = 2; era < 30; era++) {
    const a = huesOf(seed, era)!, b = huesOf(seed, era + 1)!;
    for (const c of [...a.dyes, a.thread]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(a.dyes).not.toEqual(b.dyes);
    const g = garbOf(seed, 'tisseuse', era);
    expect(garbOf(seed, 'tisseuse', era)).toEqual(g);
    expect(g.worn).toBeGreaterThan(0);
    // Au foyer, on tient à sa toile.
    expect(garbOf(seed, 'ancienne', era).strength).toBeLessThan(g.strength);
  }
  expect(garbOf(1, 'semeuse', 1)).toMatchObject({ strength: 0, worn: 0 });
});

it('les îles voisines avancent à leur pas, sans jamais reculer', () => {
  const c = colonyOf(5, 1, 10)!;
  let was = 0;
  for (let d = 10; d < 120; d += 0.5) {
    const era = townEra(c, d);
    expect(era).toBeGreaterThanOrEqual(was);
    was = era;
  }
  expect(was).toBeGreaterThanOrEqual(3);
});

it('une maison finie s’améliore avec l’époque, une chose à la fois', () => {
  const parts: Part[] = [], base = pieceOf('ossature'), put = (p: Parameters<typeof pieceOf>[0]) => {
    const m = pieceOf(p), at = placeFor(base, parts, m);
    expect(at, p).not.toBeNull();
    const part = { matter: m, ...(at!.side !== undefined && { side: at!.side }) };
    if (at!.index < 0) parts.push(part);
    else parts[at!.index] = part;
  };
  for (const p of ['toit', 'mur', 'mur', 'mur', 'litiere', 'porte', 'torchis', 'torchis', 'torchis'] as const) put(p);
  const next = (era: number, worn = 0) => {
    const t = shelterState(base, parts), stone = parts.filter((p) => p.side !== undefined).every((p) => p.matter.plan === 'moellon');
    return betterment(era, t.roof, stone, worn);
  };
  expect(next(1)).toBeNull();
  const done: string[] = [];
  for (let n = next(4); n && n !== 'couleurs'; n = next(4)) {
    done.push(n);
    put(n);
    expect(done.length).toBeLessThan(9);
  }
  expect(done).toEqual(['epais', 'etanche', 'pierre', 'pierre', 'pierre']);
  expect(next(4)).toBe('couleurs');
  expect(next(4, 4)).toBeNull();
  expect(next(9, 4)).toBe('couleurs');
  expect(shelterState(base, parts)).toMatchObject({ roof: 1, closed: 1 });
});

it('la vague se garde avec la partie, et ce qui est illisible repart de zéro', () => {
  const h = new Hamlet({ folk: [{ who: 'charpentier', since: 5 }], seen: 10, vogue: { era: 4, from: 3, since: 9, keen: { charpentier: 4 }, told: 4 } } as never, 10);
  const back = readVillage(JSON.parse(JSON.stringify(h.toJSON())))!;
  expect(back.vogue).toEqual({ era: 4, from: 3, since: 9, keen: { charpentier: 4 }, told: 4 });
  for (const bad of [null, 3, {}, { era: -1, from: 0, since: 1 }, { era: 2, from: 1, since: 'x' }]) expect(readVogue(bad)).toBeUndefined();
  expect(readVogue({ era: 2, from: 5, since: 1, keen: { a: 'b' } })).toEqual({ era: 2, from: 2, since: 1 });
});

it('le premier qui s’y met entre au journal, une seule fois', () => {
  const h = new Hamlet({ folk: GUESTS.map((who) => ({ who, since: 5 })), seen: 10 } as never, 10), tales: string[] = [], site = { beds: 9, store: null, bench: null, jetty: true, well: true, plots: [], friend: true, mend: () => false };
  h.onTale = (_, what) => void tales.push(what);
  h.era = 3;
  h.advance(site as never, 10, true);
  h.era = 4;
  for (let d = 10; d < 14; d += 0.1) h.advance(site as never, d, true);
  expect(tales.filter((t) => t.includes('du bronze'))).toHaveLength(1);
  expect(h.mannersOf('potiere', 14)).toBe(4);
});
