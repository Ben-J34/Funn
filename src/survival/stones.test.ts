import { expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { BASES, PROPERTIES, type Matter } from '../craft/matter';
import { CALLS, Circle, FALLEN, callsOf, chronicle, hear, murmur, readWaking } from './stones';

const { pierre, argile, liane, algue, igname, silex, baies, bois } = BASES;
/** Tout ce que l'on peut offrir de simple : matières seules, puis par deux, puis par trois. */
const raw = Object.values(BASES), pairs = raw.flatMap((a) => raw.map((b) => assemble([a, b]).item));
const answer = (c: Circle, stone: number, days: number): Matter | undefined => {
  const call = c.calls(days).find((x) => x.stone === stone)!, ok = (m: Matter) => !hear(m, call, c.age).wrong.length;
  return raw.find(ok) ?? pairs.find(ok) ?? pairs.flatMap((_, i) => (i % 7 ? [] : raw.map((b) => assemble([raw[i % raw.length], raw[Math.floor(i / raw.length)], b]).item))).find(ok);
};

it('appelle trois qualités différentes, sur trois pierres debout', () => {
  for (let age = 0; age < 30; age++) for (const shift of [0, 1, 2]) {
    const calls = callsOf(age, shift);
    expect(calls).toHaveLength(CALLS);
    expect(new Set(calls.map((c) => c.stone)).size).toBe(3);
    expect(calls.some((c) => c.stone === FALLEN)).toBe(false);
    expect(new Set(calls.map((c) => c.wants[0].prop)).size).toBe(3);
    expect(callsOf(age, shift)).toEqual(calls);
  }
});

it('se comble au premier âge avec une matière ramassée', () => {
  for (const shift of [0, 1, 2, 3, 4]) for (const c of callsOf(0, shift)) expect(raw.some((m) => !hear(m, c, 0).wrong.length)).toBe(true);
});

it('n’a pas de dernier âge : on y répond toujours, et l’île change à chaque fois', () => {
  const c = new Circle(undefined, 5);
  let days = 5, total = 0;
  for (let i = 0; i < 12; i++) {
    for (const { stone } of c.calls(days)) {
      const m = answer(c, stone, days);
      expect(m, `âge ${i}, ${murmur(c.calls(days).find((x) => x.stone === stone)!)}`).toBeDefined();
      const a = c.offer(m!, stone, days)!;
      total++;
      expect(c.force(a.gift)).toBeGreaterThan(0);
      expect(a.closes).toBe(total % CALLS === 0);
      if (a.closes) break;
    }
    expect(c.age).toBe(i + 1);
    expect(c.calls(days)).toHaveLength(0);
    days += 0.6;
  }
  // Les dons s'estompent : l'île ne se remplit jamais, elle penche.
  const sum = PROPERTIES.reduce((n, k) => n + c.gifts[k], 0);
  expect(sum).toBeGreaterThan(8);
  expect(sum).toBeLessThan(12.1);
});

it('refuse sans rien prendre, et dit ce qui cloche', () => {
  const call = { stone: 0, wants: [{ prop: 'durete' as const, value: 0.95 }, { prop: 'vivant' as const, value: 0 }] };
  expect(hear(silex, call, 0)).toEqual({ accord: 1, wrong: [] });
  expect(hear(liane, call, 0).wrong).toEqual(['ce n’est pas assez dur', 'c’est trop vivant']);
  expect(hear(bois, call, 0).accord).toBeGreaterThan(hear(liane, call, 0).accord);
  expect(murmur(call)).toBe('quelque chose de très dur et sans vie');
  const c = new Circle(undefined, 5), [first] = c.calls(5);
  const bad = [pierre, argile, liane, algue].find((m) => hear(m, first, 0).wrong.length)!;
  expect(c.offer(bad, first.stone, 5)).toBeNull();
  expect(c.calls(5).every((x) => !x.lit)).toBe(true);
});

it('change un appel resté sans réponse, sans éteindre les autres', () => {
  const c = new Circle(undefined, 5), [a, b] = c.calls(5);
  c.offer(answer(c, a.stone, 5)!, a.stone, 5);
  const later = c.calls(5 + 2.1);
  expect(later[0].lit).toBe(true);
  expect(later[1].stone).toBe(b.stone);
  expect(later[1].wants).not.toEqual(b.wants);
});

it('se relit d’une sauvegarde, et repart de zéro si elle est abîmée', () => {
  const c = new Circle({ age: 4, lit: [1], since: 9, gifts: { durete: 1, inflammabilite: 0, souplesse: 2, vivant: 7, instabilite: 3 }, seen: [] }, 10);
  expect(readWaking(JSON.parse(JSON.stringify(c)))).toEqual(c.toJSON());
  expect(chronicle(c, 10)).toBe('Cinquième âge. L’île penche vers le vivant. Deux pierres appellent encore.');
  const young = c.strain(baies);
  expect([c.note(baies), c.note(young), c.note(young)]).toEqual([false, true, false]);
  expect(chronicle(c, 10)).toContain('Une variété recueillie.');
  expect(readWaking({ age: -1 })).toBeUndefined();
  expect(readWaking({ age: 2, since: 3, lit: [0, 0, 9, 'x'], gifts: { vivant: 'beaucoup' } })).toEqual({ age: 2, since: 3, lit: [0], gifts: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 }, seen: [] });
});

it('fait naître d’âge en âge des variétés nouvelles', () => {
  const keys = Array.from({ length: 12 }, (_, age) => new Circle({ age, lit: [], since: 0, gifts: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: age, instabilite: 0 }, seen: [] }, 1).strain(baies).key);
  expect(keys[0]).toBe(baies.key);
  expect(new Set(keys).size).toBeGreaterThan(9);
  expect(igname.key).toBe('igname');
});
