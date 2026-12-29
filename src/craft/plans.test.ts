import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { assemble, cook, portionsOf, usesOf } from './assemble';
import { BASES, type Matter } from './matter';
import { BRANCHES, PLANS, begins, formula, insight, ponder, rolesOf, type DiscoveryId } from './plans';
import { bake, filled, milked, skinned } from './kiln';
import { plainKey } from './wear';
import { sprouts } from '../survival/garden';
import { fitsRaft, raftState } from './raft';
import { shelterBeds } from './shelter';
import { REACH, WELCOME } from '../survival/village';

const { pierre, silex, bois, os, liane, fougere, peau, toile, resine, argile, algue, chair, cuivre, baies, fer, poisson, lanterne, bambou, sel, nacre, obsidienne, igname, minerai, loupe, palourde, graisse, epis, oeuf } = BASES;
const make = (...p: Matter[]) => assemble(p);
const eclat = make(pierre, silex).item;
const corde = make(liane, liane).item;
const hamecon = make(eclat, os).item;
const claie = make(bois, bois, liane).item, toit = make(fougere, bois, liane).item, epais = make(toit, peau).item, torchis = make(argile, fougere).item;
const moule = bake(make(argile, eclat).item)!, fonte = bake(make(moule, cuivre, cuivre).item)!, eau = filled(bake(make(argile, argile).item)!);

it('mène des matières brutes à la lance et au radeau, étape par étape', () => {
  const hull = make(make(bois, bois, liane, liane).item, toile, resine, toile).item;
  const cases: [string, Matter[]][] = [
    ['eclat', [silex, silex]], ['eclat', [cuivre, pierre]], ['corde', [liane, liane]], ['couteau', [eclat, liane]],
    ['hache', [eclat, bois, liane]], ['hache', [corde, os, eclat]], ['masse', [pierre, bois, corde]],
    ['lance', [bois, bois, eclat, corde]], ['torche', [bois, resine]], ['foyer', [pierre, pierre, argile]],
    ['abri', [fougere, bois, bois, liane]], ['manteau', [peau, peau, liane]], ['flotteur', [bois, bois, bois, corde]],
    ['voile', [toile, toile, bois, corde]], ['hamecon', [eclat, os]], ['hamecon', [bois, eclat]], ['eclat', [fer, pierre]],
    ['canne', [hamecon, bois, liane]], ['canne', [corde, make(eclat, bois).item, os]],
    ['claie', [bois, os, liane]], ['toit', [peau, bois, corde]], ['abri', [toit, bois]], ['toitepais', [toit, fougere]], ['toitetanche', [epais, resine]],
    ['torchis', [argile, toile]], ['mur', [claie, torchis]], ['moellon', [pierre, torchis, silex]], ['ossature', [claie, claie, corde]], ['litiere', [fougere, fougere]],
    ['porte', [claie, peau, bois, liane]], ['coffre', [claie, claie, peau, corde]], ['rame', [claie, bois, corde]], ['gouvernail', [claie, bois, os, liane]],
    ['balancier', [bambou, bambou, bambou, corde]], ['nasse', [claie, bambou, claie]], ['salaison', [igname, poisson, sel]], ['salaison', [cook(chair)!, baies, sel]],
    ['parure', [nacre, nacre, liane]], ['coupecoupe', [obsidienne, bois, corde, obsidienne]], ['eclat', [obsidienne, pierre]], ['rame', [claie, bambou, liane]],
    ['houe', [eclat, eclat, bois, liane]], ['houe', [fonte, eclat, os, corde]], ['four', [pierre, bake(argile)!, argile, argile]], ['potcru', [argile, argile]], ['moulecru', [argile, eclat]],
    ['coulee', [moule, cuivre, fer]], ['cognee', [fonte, bois, liane]], ['grenier', [claie, bois, toit, claie]], ['atelier', [claie, pierre, bois, bambou]], ['puits', [pierre, silex, bois, corde]], ['ponton', [claie, bois, claie, bambou]], ['potage', [eau, chair, baies]],
    ['pelle', [pierre, bois, os, corde]], ['panier', [bois, liane, corde, liane]], ['fanal', [claie, toile, resine]], ['fumoir', [toit, claie]], ['bottes', [peau, peau, liane, corde]], ['longuevue', [loupe, loupe, peau, corde]],
    ['pic', [fonte, fonte, bois, corde]], ['soufflet', [peau, toile, claie]],
    ['outre', [peau, resine, liane]], ['citerne', [toile, graisse, bois, bambou]], ['conduite', [bambou, bois, bambou]], ['roue', [claie, claie, bois, corde]], ['enclos', [claie, corde, claie, claie]],
    ['membrure', [bois, bois, liane, liane]], ['bordage', [cuivre, bois, bois]], ['pirogue', [make(bois, bois, liane, liane).item, toile, resine, toile]], ['voilier', [make(bois, bois, liane, liane).item, make(cuivre, bois, bois).item, make(cuivre, bois, bois).item, resine]],
    ['double', [hull, claie, liane, hull]], ['goelette', [make(cuivre, bois, bois).item, make(bois, bois, liane, liane).item, make(fer, bois, bois).item, make(bois, bois, liane, liane).item]],
    ['faucille', [eclat, eclat, corde]], ['pate', [epis, eau, epis]], ['potage', [eau, epis, igname]], ['fromage', [milked(eau.keeps!), sel]], ['reverbere', [make(claie, toile, resine).item, bois]],
  ];
  for (const [id, parts] of cases) {
    const r = make(...parts);
    expect([parts.map((p) => p.name).join('+'), r.plan?.id, r.effect]).toEqual([parts.map((p) => p.name).join('+'), id, null]);
  }
  expect(new Set(cases.map((c) => c[0])).size).toBe(PLANS.length);
});

it('explique les rôles par ce que chaque matière sait faire', () => {
  const roles = (m: Matter) => rolesOf(m, usesOf(m));
  expect([bois, liane, corde, fougere, toile, pierre, eclat, resine, argile, baies, sel, bambou, nacre, minerai, cuivre, fonte, loupe, palourde].map(roles)).toEqual(
    [['manche'], ['lien'], ['lien'], ['nappe'], ['nappe'], ['dur'], ['lame'], ['poix'], ['terre'], ['vivre'], ['cristal'], ['manche', 'tige'], ['dur', 'perle'], ['dur'], ['dur', 'metal'], ['lame'], ['dur', 'perle', 'lentille'], ['vivre']]);
  // Un toit ne redevient pas une nappe, une claie ne redevient pas une perche.
  for (const m of [claie, toit, epais, torchis, moule, eau]) expect(roles(m)).toEqual([]);
  const plan = PLANS.find((p) => p.id === 'flotteur')!;
  expect(formula(plan.roles, [bois, os, pierre], usesOf)).toEqual([{ count: 3, name: 'perches', with: ['Bois', 'Os'] }, { count: 1, name: 'lien', with: [] }]);
});

it('garde les surprises des mélanges instables', () => {
  expect(make(algue, algue).effect).not.toBeNull();
  expect(make(pierre, algue).plan).toBeNull();
});

it('exige des flotteurs fabriqués puis reliés', () => {
  const f = make(bois, bois, bois, liane).item;
  expect(fitsRaft(bois)).toBe(false);
  expect(raftState([f, f, f]).ready).toBe(false);
  expect(raftState([f, f, corde, corde]).ready).toBe(false);
  expect(raftState([f, f, f, liane, liane]).ready).toBe(true);
  const sail = make(peau, peau, bois, liane).item;
  expect(raftState([f, f, f, corde, corde, sail]).speed).toBeGreaterThan(raftState([f, f, f, corde, corde]).speed + 1);
});

it('porte plus lourd sur des flotteurs creux', () => {
  const solid = make(bois, bois, bois, liane).item, hollow = make(bambou, bambou, bambou, liane).item;
  expect(raftState([solid, solid, solid]).load).toBeGreaterThan(30);
  expect(raftState([hollow, hollow, hollow, liane, liane]).ready).toBe(true);
  expect(raftState([hollow, hollow, hollow]).load).toBeGreaterThan(raftState([solid, solid, solid]).load * 1.5);
});

it('cuit ce qui se mange, et apaise l’instable', () => {
  expect(usesOf(cook(chair)!).nourrir).toBeGreaterThan(usesOf(chair).nourrir * 1.3);
  expect(cook(algue)!.props.instabilite).toBeLessThan(0.2);
  expect(cook(cook(baies)!)).toBeNull();
  expect(cook(pierre)).toBeNull();
  expect(cook(poisson)!.name).toBe('Sar cuit');
  expect(cook(lanterne)!.props.instabilite).toBeLessThan(0.2);
});

it('fait du pain, et rend le pot', () => {
  const dough = make(epis, epis, eau).item, bread = bake(dough)!;
  expect([bread.name, portionsOf(bread), portionsOf(dough), dough.keeps?.plan, bread.keeps]).toEqual(['Pain', 3, 0, 'pot', undefined]);
  expect(make(milked(eau.keeps!), sel).item.keeps?.plan).toBe('pot');
  expect([cook(oeuf)!.name, cook(epis)!.name, sprouts(oeuf), sprouts(epis)]).toEqual(['Œuf cuit', 'Graines cuites', false, true]);
  expect([rolesOf(epis, usesOf(epis)), rolesOf(oeuf, usesOf(oeuf))]).toEqual([['vivre', 'grain'], ['vivre']]);
});

it('compte les gorgées sans changer l’outre', () => {
  const skin = make(peau, resine, liane).item, full = skinned(skin, 4);
  expect([full.gulps, plainKey(full), skinned(full, 0)]).toEqual([4, skin.key, skin]);
});

it('dit vrai dans les pages du journal', () => {
  // « Liées au cuivre, elles ont chanté » ; « ceux qui en ont mangé marchent plus légers » (seuil de Game.eat).
  expect(make(cuivre, algue).effect?.kind).toBe('resonance');
  expect(algue.props.instabilite * algue.props.vivant).toBeGreaterThan(0.4);
});

it('ouvre l’arbre de proche en proche, sans impasse', () => {
  const known = new Set<DiscoveryId>();
  const all = BRANCHES.flatMap((b) => b.items.map((d) => d.id));
  expect(insight('lance', known)).toBe('inconnu');
  for (let i = 0; i < 30; i++) all.filter((d) => insight(d, known) === 'pressenti').forEach((d) => known.add(d));
  expect(known.size).toBe(all.length);
  for (const p of PLANS) expect(all).toContain(p.id);
});

it('éclaire un pressentiment pièce par pièce', () => {
  expect(ponder('hache', 0, [], usesOf)).toEqual({ thoughts: [], left: 3, aid: null });
  const once = ponder('lance', 1, [bois], usesOf);
  expect([once.thoughts.map((t) => t.name), once.left]).toEqual([['lame'], 3]);
  const all = ponder('lance', 3, [bois], usesOf);
  expect(all.thoughts.map((t) => [t.count, t.name, t.where === null])).toEqual([[1, 'lame', false], [2, 'perches', true], [1, 'lien', false]]);
  expect(all.left).toBe(0);
  // Rien ne reste muet : un plan, ou une aide écrite.
  for (const d of BRANCHES.flatMap((b) => b.items)) {
    const end = ponder(d.id, 9, [], usesOf);
    expect([d.id, end.left, end.thoughts.length > 0 || !!end.aid]).toEqual([d.id, 0, true]);
  }
});

it('reconnaît le début d’une idée pressentie, et seulement celle-là', () => {
  const felt = new Set<DiscoveryId>(['hache']);
  expect(begins([eclat, bois], felt, usesOf)).toBe(true);
  expect(begins([liane], felt, usesOf)).toBe(true);
  expect(begins([eclat, bois, liane], felt, usesOf)).toBe(false);
  expect(begins([bois, bois], felt, usesOf)).toBe(false);
  expect(begins([bois, bois], new Set(['claie']), usesOf)).toBe(true);
});

it('dit vrai sur ce qui fait venir quelqu’un', () => {
  const aid = (id: DiscoveryId) => ponder(id, 9, [], usesOf).aid!;
  expect(WELCOME).toBe(4);
  expect(aid('voisin')).toContain('quatre vivres par personne');
  // Un pas du jeu fait 70 cm.
  expect(REACH / 0.7).toBeGreaterThan(50);
  expect([shelterBeds(make(bois, toit).item, []), shelterBeds(make(claie, claie, corde).item, [{ matter: toit }, ...[0, 1, 2].map((side) => ({ matter: claie, side }))])]).toEqual([1, 2]);
});

it('ne nomme aucune matière dans les règles', () => {
  const src = readFileSync(new URL('./plans.ts', import.meta.url), 'utf8');
  for (const id of Object.keys(BASES)) expect(src).not.toMatch(new RegExp(`['"\`]${id}['"\`]`));
});
