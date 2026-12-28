import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS, assemble, canAssemble, omen } from './assemble';
import { BASES, PROPERTIES, USES, type Matter } from './matter';

const { pierre, bois, liane, algue } = BASES;
const all = Object.values(BASES);

function* mixes(max: number): Generator<Matter[]> {
  const grow = function* (prefix: Matter[]): Generator<Matter[]> {
    if (prefix.length >= 2) yield prefix;
    if (prefix.length < max) for (const m of all) yield* grow([...prefix, m]);
  };
  yield* grow([]);
}

describe('assemblage', () => {
  /** Usage et effet de chaque mélange : calculés une fois, lus par deux tests. */
  let seen: { use: string | null; effect: string | null }[] | null = null;
  const results = () => (seen ??= [...mixes(4)].map((p) => assemble(p)).map((r) => ({ use: r.use, effect: r.effect?.kind ?? null })));

  it('reste borné et déterministe pour tous les mélanges de 2 à 4 matières', () => {
    // Des dizaines de milliers de mélanges : on compare d'abord, `expect` ne sert qu'à signaler l'écart.
    for (const parts of mixes(4)) {
      const r = assemble(parts);
      const bounded = PROPERTIES.every((k) => r.item.props[k] >= 0 && r.item.props[k] <= 1);
      if (!bounded) expect.fail(`hors bornes : ${r.item.key}`);
      if (JSON.stringify(assemble(parts)) !== JSON.stringify(r)) expect.fail(`changeant : ${r.item.key}`);
    }
  }, 40000);

  it('ne dépend que des propriétés, jamais de l’identité des matières', () => {
    const src = readFileSync('src/craft/assemble.ts', 'utf8');
    for (const m of all) expect(src).not.toMatch(new RegExp(`['"\`]${m.key}['"\`]`));
    const alias = { ...pierre, key: 'x', name: 'Inconnu' };
    expect(assemble([alias, bois, liane]).item.props).toEqual(assemble([pierre, bois, liane]).item.props);
  });

  it('rend atteignables tous les usages et tous les effets', () => {
    const uses = new Set<string>();
    const effects = new Set<string>();
    for (const r of results()) {
      if (r.use) uses.add(r.use);
      if (r.effect) effects.add(r.effect);
    }
    expect([...uses].sort()).toEqual([...USES].sort());
    expect([...effects].sort()).toEqual([...EFFECTS].sort());
  }, 40000);

  it('surprend parfois, pas toujours', () => {
    const list = results();
    const share = list.filter((r) => r.effect).length / list.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.7);
  }, 40000);

  it('donne des résultats intuitifs', () => {
    expect(assemble([pierre, bois, liane]).use).toBe('frapper');
    expect(assemble([pierre, bois, liane]).effect).toBeNull();
    expect(assemble([pierre, pierre]).use).toBe('trancher');
    expect(assemble([liane, liane]).use).toBe('lier');
    expect(assemble([bois, bois]).use).toBe('bruler');
    expect(assemble([algue, algue]).use).toBe('eclairer');
    expect(assemble([pierre, bois, liane]).cohesion).toBeGreaterThan(assemble([pierre, bois]).cohesion);
  });

  it('permet de réassembler un objet, dans une limite', () => {
    const outil = assemble([pierre, bois, liane]).item;
    const deux = assemble([outil, algue]).item;
    expect(deux.content).toEqual({ pierre: 1, bois: 1, liane: 1, algue: 1 });
    const gros = assemble([outil, outil, outil]).item;
    expect(canAssemble([gros, outil])).toBe(true);
    expect(canAssemble([gros, outil, bois])).toBe(false);
  });

  it('annonce un risque sans fausse sérénité sur les effets puissants', () => {
    for (const parts of mixes(3)) {
      const e = assemble(parts).effect;
      if (e && e.power > 0.4) expect(omen(parts)).not.toBe('calme');
    }
  });
});
