import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assemble, usesOf } from './assemble';
import { BELT_SIZE, BELT_WIDE, Belt } from './belt';
import { bake, filled } from './kiln';
import { BASES, type Matter } from './matter';
import { PLANS, gather } from './plans';
import { familyOf, isTool, sorted } from './sort';

const { pierre, bois, liane, silex, baies, chair, toile, resine, algue } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const eclat = make(silex, pierre), hache = make(eclat, bois, liane), abri = make(toile, bois, bois, liane);

describe('ceinture', () => {
  it('remplit les places libres, puis remplace le moins utilisé en épargnant les outils', () => {
    const b = new Belt();
    for (let i = 0; i < BELT_SIZE; i++) b.place(`k${i}`);
    b.place('k0'); // resservi
    b.place('neuf', (k) => k === 'k1');
    expect(b.slots).toEqual(['k0', 'k1', 'neuf', 'k3', 'k4']);
  });

  it('ne chasse rien quand elle se remplit d’elle-même', () => {
    const b = new Belt();
    for (let i = 0; i < BELT_SIZE + 2; i++) b.offer(`k${i}`);
    expect(b.slots).toEqual(['k0', 'k1', 'k2', 'k3', 'k4']);
  });

  it('fait le tour en passant par les mains vides, et oublie ce qui est épuisé', () => {
    const b = new Belt();
    b.place('a');
    b.place('b');
    expect([b.next(null, 1), b.next('a', 1), b.next('b', 1), b.next(null, -1)]).toEqual(['a', 'b', null, 'b']);
    b.prune((k) => k === 'b');
    expect(b.next(null, 1)).toBe('b');
  });

  it('supporte une sauvegarde abîmée', () => {
    const b = new Belt();
    b.restore('n’importe quoi');
    b.restore([1, 'x', null, {}, 'y', 'trop']);
    expect(b.slots).toEqual([null, 'x', null, null, 'y', 'trop', null].slice(0, b.slots.length));
  });

  it('s’élargit et se resserre sans rien perdre tant qu’il y a la place', () => {
    const b = new Belt();
    b.place('a');
    b.resize(BELT_WIDE);
    b.slots[6] = 'z';
    b.resize(BELT_SIZE);
    expect(b.slots).toEqual(['a', 'z', null, null, null]);
    b.resize(BELT_SIZE);
    expect(b.slots).toHaveLength(BELT_SIZE);
  });
});

describe('rangement', () => {
  it('classe chaque chose d’après ce qu’elle permet', () => {
    expect([hache, eclat, chair, baies, abri, pierre, bois, make(liane, liane)].map(familyOf)).toEqual(['outil', 'outil', 'vivre', 'vivre', 'camp', 'matiere', 'matiere', 'creation']);
    expect(isTool(hache)).toBe(true);
  });

  it('met les outils devant et les matières derrière, quel que soit l’ordre de ramassage', () => {
    const names = sorted([pierre, baies, eclat, abri, bois, hache].map((matter) => ({ matter, count: 1 }))).map((s) => s.matter.name);
    expect(names).toEqual(['Hache', 'Éclat', 'Baies', 'Tente', 'Bois', 'Pierre']);
  });

  it('ne nomme aucune matière', () => {
    for (const file of ['sort', 'belt']) {
      const src = readFileSync(`src/craft/${file}.ts`, 'utf8');
      for (const m of Object.values(BASES)) expect(src).not.toMatch(new RegExp(`['"\`]${m.key}['"\`]`));
    }
  });
});

describe('refaire une création connue', () => {
  const claie = make(bois, bois, liane), toit = make(toile, bois, liane), epais = make(toit, toile), torchis = make(BASES.argile, toile);
  const WORKS: [Matter, number][] = [[claie, 2], [toit, 1], [epais, 1], [torchis, 1]];
  const bag = (...list: [Matter, number][]) => list.map(([matter, count]) => ({ matter, count }));

  it('réunit des pièces du sac qui redonnent bien le même plan', () => {
    const pot = filled(bake(make(BASES.argile, BASES.argile))!), moule = bake(make(BASES.argile, eclat))!;
    const stock = bag([hache, 1], [silex, 3], [pierre, 3], [bois, 6], [liane, 4], [toile, 4], [resine, 2], [algue, 2], [BASES.argile, 2], [eclat, 2], [make(eclat, BASES.os), 1], [make(bois, bois, bois, liane), 1],
      [BASES.bambou, 3], [BASES.obsidienne, 2], [BASES.nacre, 2], [BASES.sel, 1], [baies, 2], [BASES.loupe, 2],
      [BASES.cuivre, 2], [pot, 1], [moule, 1], [bake(make(moule, BASES.cuivre, BASES.cuivre))!, 1], ...WORKS);
    for (const p of PLANS) {
      const parts = gather(p.id, stock, usesOf);
      expect(parts, p.name).not.toBeNull();
      expect(assemble(parts!).plan?.id).toBe(p.id);
    }
  });

  it('ne sacrifie pas un objet fabriqué si une matière brute convient, et avoue quand il manque une pièce', () => {
    expect(gather('corde', bag([make(liane, liane), 1], [liane, 2]), usesOf)!.every((m) => m.key === 'liane')).toBe(true);
    expect(gather('hache', bag([bois, 3], [liane, 1]), usesOf)).toBeNull();
    expect(gather('corde', bag([liane, 1]), usesOf)).toBeNull();
  });
});
