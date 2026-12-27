import { expect, it } from 'vitest';
import { assemble, usesOf } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { fits } from '../craft/plans';
import { FOLK, Meeting, NEEDS, WARES, worth } from './meeting';

const { liane, pierre, algue, nacre, bois, silex } = BASES, all = Object.values(BASES);
const make = (...p: Matter[]) => assemble(p).item;

it('gagne la confiance par le troc muet, et rend une valeur voisine', () => {
  const m = new Meeting();
  expect(m.stage).toBe('guet');
  const back = m.silent(liane)!;
  expect(back.key).not.toBe(liane.key);
  expect(worth(back) / worth(liane)).toBeGreaterThan(0.5);
  expect(m.stage).toBe('guet');
  m.silent(bois);
  expect(m.stage).toBe('accueil');
  expect(new Meeting().silent(algue)).toBeNull();
});

it('une parure ouvre le chemin à elle seule', () => {
  const m = new Meeting();
  m.silent(make(nacre, nacre, liane));
  expect(m.stage).toBe('accueil');
});

it('n’accepte que ce qui manque, et ne prend jamais un outil', () => {
  const m = new Meeting({ trust: 0.5, credit: {}, turn: {} });
  expect(m.need('pecheur').role).toBe('lien');
  expect(m.give('pecheur', pierre)).toMatchObject({ taken: false, back: null });
  expect(m.give('pecheur', algue)).toMatchObject({ taken: false, sign: 'recul' });
  m.give('pecheur', make(liane, liane));
  const knife = make(make(silex, pierre), liane);
  for (let i = 0; i < 6; i++) for (const w of FOLK) expect(m.give(w, knife).taken).toBe(false);
});

it('chaque manque se comble en quatre dons au plus, avec ce que l’on trouve sur les îles', () => {
  for (const who of FOLK) for (let turn = 0; turn < 3; turn++) {
    const m = new Meeting({ trust: 0.5, credit: {}, turn: { [who]: turn } }), { role } = m.need(who), ware = m.ware(who).matter;
    // L'éclat et la corde se font ; tout le reste se ramasse.
    const thing = [...all, make(silex, pierre)].find((x) => x.props.instabilite < 0.5 && fits(role, x, usesOf(x)))!;
    expect([who, role, !!thing]).toEqual([who, role, true]);
    let n = 0, back: Matter | null = null;
    while (!back && n < 5) [n, back] = [n + 1, m.give(who, thing).back];
    expect(back).toBe(ware);
    expect(n).toBeLessThanOrEqual(4);
    // Personne ne réclame ce qu'il a déjà en main.
    expect(fits(role, ware, usesOf(ware))).toBe(false);
  }
});

it('un manque se dit par un geste, jamais par le nom d’une matière', () => {
  for (const n of Object.values(NEEDS).flat()) for (const b of all) expect(` ${n.text.toLowerCase().replace(/[^\p{L}]+/gu, ' ')} `).not.toContain(` ${b.name.toLowerCase()} `);
  for (const w of Object.values(WARES).flat()) expect(w.matter.name.length).toBeGreaterThan(1);
});

it('un coup fait presque tout perdre, et la confiance se relit', () => {
  const m = new Meeting({ trust: 0.9, credit: { pecheur: 0.4 }, turn: { pecheur: 2 } });
  expect(m.stage).toBe('amitie');
  const again = new Meeting(JSON.parse(JSON.stringify(m)));
  expect([again.trust, again.need('pecheur').role]).toEqual([0.9, 'tige']);
  m.hurt();
  expect(m.stage).toBe('guet');
});
