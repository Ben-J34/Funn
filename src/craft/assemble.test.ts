import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS, assemble, canAssemble, omen } from './assemble';
import { BASES, USES } from './matter';
import { mixes } from './mixes';

const { pierre, bois, liane, algue } = BASES;
const all = Object.values(BASES);

describe('assemblage', () => {
  /** Usage et effet d'un mélange sur trois : calculés une fois, lus par deux tests. Tous le sont dans `mixes-*.test.ts`. */
  let seen: { use: string | null; effect: string | null }[] | null = null;
  const results = () => {
    if (!seen) {
      seen = [];
      let k = 0;
      for (const p of mixes(4)) {
        if (k++ % 3) continue;
        const r = assemble(p);
        seen.push({ use: r.use, effect: r.effect?.kind ?? null });
      }
    }
    return seen;
  };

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
