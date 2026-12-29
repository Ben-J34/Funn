import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assemble, usesOf } from './assemble';
import { BELT_SIZE, BELT_WIDE, Belt } from './belt';
import { bake, filled, milked } from './kiln';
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

  it('relit une ancienne ceinture en n’y gardant que ce qui y a encore sa place', () => {
    const b = new Belt();
    b.restore(['hache', 'caillou'], (k) => k === 'hache');
    expect(b.slots.slice(0, 2)).toEqual(['hache', null]);
    const c = new Belt();
    b.pick('soupe');
    c.restore(JSON.parse(JSON.stringify(b.save())));
    c.feed([{ key: 'soupe', ready: false, feeds: 0.1 }, { key: 'x', ready: true, feeds: 1 }, { key: 'y', ready: true, feeds: 2 }]);
    expect([c.slots[0], ...c.meals]).toEqual(['hache', 'soupe', 'y']);
  });

  it('garde deux places aux vivres, le cuit d’abord, sans jamais prendre celle d’un outil', () => {
    const b = new Belt(), cru = { key: 'cru', ready: false, feeds: 2 }, cuit = { key: 'cuit', ready: true, feeds: 0.6 }, baie = { key: 'baie', ready: false, feeds: 0.3 };
    for (let i = 0; i < BELT_SIZE; i++) b.place(`k${i}`);
    b.feed([baie, cru]);
    expect(b.meals).toEqual(['cru', 'baie']);
    b.feed([baie, cru, cuit]);
    expect(b.meals).toEqual(['cru', 'cuit']);
    // Ce que le joueur a choisi passe devant, tant qu'il en reste.
    b.pick('baie');
    b.feed([baie, cru, cuit]);
    expect(b.meals).toEqual(['baie', 'cuit']);
    b.feed([cuit]);
    expect(b.meals).toEqual([null, 'cuit']);
    expect(b.slots).toHaveLength(BELT_SIZE);
    expect(b.next('k4', 1)).toBe('cuit');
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
  const cotes = make(bois, bois, liane, liane), cloue = make(BASES.cuivre, bois, bois), fanal = make(make(bois, bois, liane), toile, resine);
  const claie = make(bois, bois, liane), toit = make(toile, bois, liane), epais = make(toit, toile), torchis = make(BASES.argile, toile);
  const WORKS: [Matter, number][] = [[claie, 3], [toit, 1], [epais, 1], [torchis, 1]];
  const bag = (...list: [Matter, number][]) => list.map(([matter, count]) => ({ matter, count }));

  it('réunit des pièces du sac qui redonnent bien le même plan', () => {
    const pot = filled(bake(make(BASES.argile, BASES.argile))!), moule = bake(make(BASES.argile, eclat))!;
    const stock = bag([hache, 1], [silex, 3], [pierre, 3], [bois, 6], [liane, 4], [toile, 4], [resine, 2], [algue, 2], [BASES.argile, 2], [eclat, 2], [make(eclat, BASES.os), 1], [make(bois, bois, bois, liane), 1],
      [BASES.bambou, 3], [BASES.obsidienne, 2], [BASES.nacre, 2], [BASES.sel, 1], [baies, 2], [BASES.loupe, 2],
      [BASES.cuivre, 2], [pot, 1], [moule, 1], [bake(make(moule, BASES.cuivre, BASES.cuivre))!, 2], [BASES.epis, 2], [milked(bake(make(BASES.argile, BASES.argile))!), 1], [cotes, 2], [cloue, 2], [make(cotes, BASES.peau, toile, resine), 2], [fanal, 1], ...WORKS);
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
