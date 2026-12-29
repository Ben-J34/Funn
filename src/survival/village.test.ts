import { expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { Bag } from '../craft/bag';
import { BASES, type Matter } from '../craft/matter';
import { dulled } from '../craft/wear';
import { FOLK } from './meeting';
import { growth, type Crop } from './garden';
import { DAWN } from './climate';
import { founded, hungry } from './herd';
import { parse } from './save';
import { edible } from './voyage';
import { COSY, GUESTS, Hamlet, WELCOME, comforts, readVillage, stores, type Site } from './village';

const { bois, liane, poisson, igname, pierre, baies } = BASES;
const claie = assemble([bois, bois, liane]).item;
const bag = (...s: [Matter, number][]) => Bag.of(s.map(([matter, count]) => ({ matter, count })));
const site = (o: Partial<Site> = {}): Site => ({ beds: 4, store: bag([poisson, 14]), bench: Bag.of([]), jetty: true, well: true, plots: [{}, {}], friend: true, mend: () => false, ...o });
const food = (b: Bag) => b.list().reduce((n, s) => n + (edible(s.matter) ? s.count : 0), 0);
const full = (days = 10) => new Hamlet({ folk: GUESTS.map((who) => ({ who, since: days })), seen: days, done: {}, owed: 0, turn: 0 }, days);

it('ne fait venir personne sans toit, sans vivres, ni sans raison', () => {
  const h = new Hamlet(undefined, 10), wants = (o: Partial<Site>) => [h.want(site(o)), h.caller(site(o), 10)];
  expect(wants({ store: null })).toEqual(['grenier', null]);
  expect(wants({ beds: 1 })).toEqual(['toit', null]);
  expect(wants({ store: bag([poisson, WELCOME - 1]) })).toEqual(['vivres', null]);
  expect(wants({ friend: false, bench: null })).toEqual(['metier', null]);
  // Le rescapé n'a besoin de l'amitié de personne ; les gens du foyer, si.
  expect(wants({ friend: false })).toEqual([null, 'charpentier']);
  expect(wants({})).toEqual([null, 'passeur']);
  expect(wants({ jetty: false })).toEqual([null, 'semeuse']);
});

it('accueille un par un, et demande une place et des vivres de plus chaque fois', () => {
  const h = new Hamlet(undefined, 10), s = site();
  h.settle(h.caller(s, 10)!, 10);
  expect(h.caller(s, 10.1)).toBeNull();
  expect(h.caller(s, 10.5)).toBe('semeuse');
  h.settle('semeuse', 10.5);
  h.settle('semeuse', 10.6);
  expect(h.folk).toHaveLength(2);
  expect(h.want({ ...s, beds: 3 })).toBe('toit');
  expect(h.want({ ...s, store: bag([poisson, WELCOME * 3 - 1]) })).toBe('vivres');
  h.settle('charpentier', 11);
  expect([h.want(s), h.caller(s, 20)]).toEqual([null, null]);
});

it('se nourrit de son travail, sans jamais déborder', () => {
  const h = full(), s = site({ store: bag([poisson, 6], [igname, 6]) });
  h.advance(s, 40, true);
  expect(h.hungry).toBe(false);
  expect(food(s.store!)).toBeGreaterThan(8);
  const count = (b: Bag) => b.list().reduce((n, x) => n + x.count, 0);
  expect(count(s.store!)).toBeLessThanOrEqual(33);
  expect(count(s.bench!)).toBeLessThanOrEqual(24);
  expect(s.bench!.count(claie.key)).toBeGreaterThan(0);
  expect(s.plots.every((p) => p.crop)).toBe(true);
});

it('ralentit en ton absence et quand la faim est là, mais personne ne part', () => {
  const caught = (here: boolean) => {
    const h = new Hamlet({ folk: [{ who: 'passeur', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10), s = site({ store: bag([poisson, 4]), plots: [] });
    h.advance(s, 16, here);
    return food(s.store!);
  };
  expect(caught(true)).toBeGreaterThan(caught(false));
  expect(caught(false)).toBeGreaterThanOrEqual(4);
  const h = full(), s = site({ store: Bag.of([]), jetty: false, plots: [] });
  h.advance(s, 30, true);
  expect([h.hungry, h.folk.length]).toEqual([true, 3]);
  expect(h.mime('passeur', s).sign).toBe('mange');
  // Rien n'est pris à l'établi pour manger, et la faim se répare d'un repas.
  s.store!.add(poisson, 9);
  h.advance(s, 30.5, true);
  expect(h.hungry).toBe(false);
});

it('cultive de vraies parcelles : récolte, ressème, arrose', () => {
  const ripe: Crop = { matter: igname, since: 1, water: [1, 2, 3] }, plots: Site['plots'] = [{ crop: ripe }, {}];
  const h = new Hamlet({ folk: [{ who: 'semeuse', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10), s = site({ store: bag([poisson, 5]), plots });
  expect(growth(ripe, 10)).toBe(1);
  h.advance(s, 10.9, true);
  expect(s.store!.count(igname.key)).toBeGreaterThan(0);
  expect(plots.every((p) => p.crop && p.crop.since >= 10 && p.crop.water.length > 0)).toBe(true);
});

it('ferme les murs qui bâillent', () => {
  let open = 2;
  const h = new Hamlet({ folk: [{ who: 'charpentier', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10), s = site({ mend: () => open > 0 && open-- > 0 });
  h.advance(s, 25, true);
  expect(open).toBe(0);
});

it('rattrape d’un bloc ce qu’il ferait pas à pas', () => {
  const a = full(), b = full(), sa = site(), sb = site();
  a.advance(sa, 17, true);
  for (let d = 10; d <= 17; d += 0.01) b.advance(sb, d, true);
  b.advance(sb, 17, true);
  expect(sb.store!.serialize()).toBe(sa.store!.serialize());
  expect(b.toJSON()).toEqual(a.toJSON());
});

it('ne range au grenier que ce qui se mange ou se sème', () => {
  expect([poisson, igname, baies].map(stores)).toEqual([true, true, true]);
  expect([bois, pierre, claie].map(stores)).toEqual([false, false, false]);
});

it('se relit d’une sauvegarde, et ignore ce qui est abîmé', () => {
  const h = full(12.5), v = h.toJSON();
  expect(readVillage(JSON.parse(JSON.stringify(v)))).toEqual(v);
  expect([readVillage(undefined), readVillage({ folk: 3 }), readVillage({ folk: [], seen: 'hier' })]).toEqual([undefined, undefined, undefined]);
  expect(readVillage({ folk: [{ who: 'roi', since: 1 }, { who: 'semeuse', since: 2 }, { who: 'semeuse', since: 3 }, null], seen: 4, done: { passeur: 'x' } })).toEqual({ folk: [{ who: 'semeuse', since: 2 }], seen: 4, done: {}, owed: 0, turn: 0 });
  const save = parse(JSON.stringify({ isle: 'grande', days: 12.5, lands: { grande: { camp: [], left: [], village: v } } }))!;
  expect(save.lands.grande!.village).toEqual(v);
  expect(parse(JSON.stringify({ isle: 'grande', days: DAWN, lands: { grande: { camp: [], left: [] } } }))!.lands.grande).not.toHaveProperty('village');
  expect(FOLK.some((f) => (GUESTS as string[]).includes(f))).toBe(false);
});

it('affûte les lames laissées sur l’établi, sans les amincir', () => {
  const eclat = assemble([BASES.silex, pierre]).item, hache = assemble([eclat, bois, liane]).item, dead = dulled(dulled(dulled(hache)));
  const h = new Hamlet({ folk: [{ who: 'charpentier', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10), s = site({ bench: bag([dead, 1]) });
  h.advance(s, 13, true);
  expect([s.bench!.count(hache.key), s.bench!.count(dead.key)]).toEqual([1, 0]);
});

it('travaille mieux quand il fait bon vivre, et le raconte une fois', () => {
  const ease = { fire: true, lamp: true, piped: true }, plain = full(), cosy = full(), tales: string[] = [], a = site({ store: bag([poisson, 14]) }), b = site({ store: bag([poisson, 14]), ...ease });
  expect(comforts(a, 10)).toEqual(['eau']);
  expect(comforts(b, 10).length).toBe(COSY);
  cosy.onTale = (_, t) => void tales.push(t);
  plain.advance(a, 13, true);
  cosy.advance(site(), 10.2, true);
  cosy.advance(b, 13, true);
  expect(b.store!.count(poisson.key)).toBeGreaterThan(a.store!.count(poisson.key));
  expect(tales.filter((t) => t.includes('chanté')).length).toBe(1);
  expect(plain.mime('passeur', a, 13).text).toContain('paumes');
});

it('garnit l’auge et rapporte les œufs, sans vider le grenier', () => {
  const herd = { ...founded('rale', 10), n: 3 }, s = site({ store: bag([poisson, 8], [BASES.epis, 16]), herds: [herd], plots: [] });
  full().advance(s, 14, true);
  expect(hungry(herd, 13.5)).toBe(false);
  expect(s.store!.count('oeuf')).toBeGreaterThan(0);
  expect(s.store!.count('epis')).toBeGreaterThan(0);
});
