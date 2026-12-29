import { PORT } from './works';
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
import { COSY, GUESTS, HAMLET, Hamlet, WELCOME, comforts, readVillage, stores, type Piece, type Site } from './village';

const { bois, liane, poisson, igname, pierre, baies } = BASES;
const claie = assemble([bois, bois, liane]).item;
const bag = (...s: [Matter, number][]) => Bag.of(s.map(([matter, count]) => ({ matter, count })));
const site = (o: Partial<Site> = {}): Site => ({ beds: 4, store: bag([poisson, 14]), bench: Bag.of([]), jetty: true, well: true, plots: [{}, {}], friend: true, mend: () => false, ...o });
const food = (b: Bag) => b.list().reduce((n, s) => n + (edible(s.matter) ? s.count : 0), 0);
const FIRST = GUESTS.slice(0, HAMLET);
const full = (days = 10, who = FIRST) => new Hamlet({ folk: who.map((who) => ({ who, since: days })), seen: days, done: {}, owed: 0, turn: 0 }, days);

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
  // Trois, c'est un village : les suivants ont d'autres raisons, et n'en ont aucune ici.
  expect([h.want(site({ beds: 5, store: bag([poisson, 16]) })), h.caller(s, 20)]).toEqual(['metier', null]);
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

it('un village attire encore trois personnes : un four, un fumoir, un enclos', () => {
  const rich = (o: Partial<Site>) => site({ beds: 9, store: bag([poisson, 30]), ...o });
  expect(new Hamlet(undefined, 10).caller(rich({ kiln: true, smoke: true, pen: true, jetty: false, plots: [], bench: null }), 10)).toBeNull();
  const h = full(), all = rich({ kiln: true, smoke: true, pen: true });
  expect(h.caller(rich({ smoke: true, friend: false }), 20)).toBe('pisteur');
  expect(h.caller(rich({ kiln: true, friend: false }), 20)).toBeNull();
  for (const who of ['potiere', 'pisteur', 'tisseuse'] as const) {
    expect(h.caller(all, 20)).toBe(who);
    h.settle(who, 15);
  }
  expect([h.want(all), h.caller(all, 30), h.folk.length]).toEqual([null, null, GUESTS.length]);
});

it('à six, on mange à sa faim, on cuit, on file, et rien ne déborde', () => {
  const h = full(10, GUESTS), s = site({ store: bag([poisson, 24], [igname, 8]), kiln: true, smoke: true, pen: true, fire: true, beds: 7 });
  h.advance(s, 40, true);
  const list = s.store!.list(), sum = (b: Bag) => b.list().reduce((n, x) => n + x.count, 0);
  expect(h.hungry).toBe(false);
  expect(food(s.store!)).toBeGreaterThan(8);
  expect(list.some((x) => x.matter.plan === 'pot')).toBe(true);
  expect(list.some((x) => x.matter.cooked)).toBe(true);
  expect(s.bench!.list().some((x) => x.matter.plan === 'corde')).toBe(true);
  expect(sum(s.store!)).toBeLessThanOrEqual(45);
  expect(sum(s.bench!)).toBeLessThanOrEqual(26);
});

it('façonne de vraies pièces, que l’atelier reconnaîtrait', () => {
  const laid: string[] = [], plan: Piece[] = ['porte', 'torchis'];
  const s = site({ bench: bag(), yard: () => plan[laid.length] ?? null, lay: (m) => (laid.push(m.plan!), true) });
  new Hamlet({ folk: [{ who: 'charpentier', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10).advance(s, 22, true);
  expect(laid).toEqual(['porte', 'mur']);
});

it('le charpentier bâtit une maison quand les lits manquent, dans l’ordre, et une seule', () => {
  const plan: Piece[] = ['ossature', 'toit', 'mur', 'mur', 'mur', 'litiere'], laid: string[] = [];
  const build = (stock: [Matter, number][], days: number) => {
    laid.length = 0;
    let i = 0;
    const s = site({ beds: 2, bench: bag(...stock), yard: (short) => (i ? (plan[i] ?? null) : short ? 'ossature' : null), lay: (m) => (laid.push(m.plan!), i++, i === plan.length && (s.beds += 2), true) });
    new Hamlet({ folk: [{ who: 'charpentier', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10).advance(s, 10 + days, true);
    return laid.length;
  };
  expect(build([], 14)).toBe(plan.length);
  expect(laid).toEqual(['ossature', 'toit', 'claie', 'claie', 'claie', 'litiere']);
  // Ce que tu laisses sur l'établi fait monter les murs plus vite.
  expect(build([[bois, 14], [liane, 8], [BASES.fougere, 4]], 4)).toBeGreaterThan(build([], 4));
});

it('sans place où bâtir, ou sous les yeux, il fait autre chose en attendant', () => {
  const s = site({ beds: 2, store: bag([poisson, 30]), yard: (short) => (short ? 'ossature' : null), lay: () => false }), h = new Hamlet({ folk: [{ who: 'charpentier', since: 10 }], seen: 10, done: {}, owed: 0, turn: 0 }, 10);
  h.advance(s, 24, true);
  expect(s.bench!.list().filter((x) => x.matter.plan === 'ossature')).toHaveLength(1);
  expect(s.bench!.list().reduce((n, x) => n + x.count, 0)).toBeGreaterThan(6);
  expect(h.mime('charpentier', s, 24).text).toContain('établi');
});

const COMFY = () => ({ kiln: true, smoke: true, pen: true, fire: true, lamp: true, piped: true, beds: 60 });
it('une fois les six là, leurs proches arrivent, sans fin, tant qu’il y a où dormir et de quoi manger', () => {
  const h = full(10, GUESTS), s = site({ store: bag([poisson, 20], [igname, 20], [baies, 20]), ...COMFY() });
  h.seed = 7;
  expect(h.caller(s, 10.2)).toBeNull();
  let days = 10;
  for (let i = 0; i < 400; i++) {
    h.advance(s, (days += 0.125), true);
    const who = h.caller(s, days);
    if (who) h.settle(who, days);
  }
  // On ne compte plus en métiers, mais en bouches : le grenier suit.
  expect(h.kin.length).toBeGreaterThan(8);
  expect(h.people).toBe(6 + h.kin.length);
  expect(h.hungry).toBe(false);
  expect(food(s.store!)).toBeGreaterThan(h.people);
  expect(new Set(h.kin.map((k) => k.id)).size).toBe(h.kin.length);
  expect(h.want({ ...s, beds: h.people })).toBe('toit');
  // Un lieu où l'on vit mal n'attire pas les familles.
  expect(h.caller({ ...s, fire: false, lamp: false, piped: false, well: false }, days + 20)).toBeNull();
  for (const k of h.kin) expect(h.mime(k.id, { ...s, beds: 60 }).text.length).toBeGreaterThan(10);
  const again = new Hamlet(readVillage(JSON.parse(JSON.stringify(h))), days);
  expect(again.toJSON()).toEqual(JSON.parse(JSON.stringify(h)));
});

it('le village plante des piquets quand il va bien, et ses ouvrages le changent', () => {
  const h = full(10, GUESTS), s = site({ store: bag([poisson, 30], [igname, 20], [baies, 20]), ...COMFY() }), said: string[] = [];
  h.seed = 7;
  h.onWork = (t, n) => said.push(`${t} ${n}`);
  h.advance(s, 11, true);
  // Sans sol où bâtir, rien ne commence et rien ne casse.
  expect(h.yard).toBeNull();
  s.ground = (kind) => (kind === 'moulin' ? null : { x: 3, z: 4, yaw: 0 });
  h.advance(s, 11.25, true);
  expect(said).toHaveLength(1);
  expect(h.yard).toMatchObject({ stage: 0, x: 3 });
  // On peut refuser l'endroit tant que rien n'est posé.
  expect(h.uproot(11.25)).toBe(true);
  h.advance(s, 11.5, true);
  expect(h.yard).toBeNull();
  h.advance(s, 12, true);
  expect(h.yard).not.toBeNull();
  h.advance(s, 13, true);
  expect(h.uproot(13)).toBe(false);
  h.advance(s, 60, true);
  expect(h.works.length).toBeGreaterThan(3);
  expect([h.stands('halle'), h.stands('vigie'), h.stands('moulin'), h.stands('mat')]).toEqual([true, true, false, true]);
  expect(said.filter((t) => t.startsWith('fini')).length).toBe(h.works.length);
  expect(new Set(h.works.map((w) => w.n)).size).toBe(h.works.length);
  // La halle loge du monde.
  expect([h.want({ ...s, beds: h.people }), full(10, GUESTS).want({ ...s, beds: h.people })]).toEqual([null, 'toit']);
});

it('un coup de main avance le chantier, et chacun montre ce qui y manque', () => {
  const h = full(10, GUESTS), s = site({ store: bag([poisson, 30], [igname, 20], [baies, 20]), ...COMFY(), ground: () => ({ x: 0, z: 0, yaw: 0 }) });
  h.seed = 7;
  h.advance(s, 10.25, true);
  expect(h.yard).not.toBeNull();
  expect(h.mime('passeur', s).text).toContain('chantier');
  let n = 0;
  while (Object.values(BASES).some((m) => h.offer(m))) n++;
  expect(n).toBeGreaterThan(5);
  expect(h.mime('passeur', s).text).toContain('hisser');
  const was = h.yard!.stage;
  for (let i = 0; i < 40 && h.yard?.stage === was; i++) h.pull(11);
  expect(h.yard!.stage).toBe(was + 1);
});

it('un feu au large, un ponton, une île trouvée : le passeur s’en va et revient', () => {
  const s = site({ store: bag([poisson, 30], [igname, 20], [baies, 20]), ...COMFY() }), tales: string[] = [];
  const h = new Hamlet({ folk: GUESTS.map((who) => ({ who, since: 5 })), seen: 10, done: {}, owed: 0, turn: 0, works: [0, 1, 2].map((n) => ({ n, x: n * 9, z: 0, yaw: 0 })) }, 10);
  h.seed = 7;
  h.onTale = (_, t) => tales.push(t);
  h.advance(s, 16, true);
  expect(tales.some((t) => t.includes('avant l’aube'))).toBe(false);
  h.known = [3];
  let away = 0;
  for (let d = 16; d < 26; d += 0.125) {
    h.advance(s, d, true);
    away += +h.abroad('passeur');
  }
  expect(away).toBeGreaterThan(20);
  expect(tales.filter((t) => t.includes('avant l’aube')).length).toBeGreaterThan(1);
  expect(tales.some((t) => t.includes('Au fond de sa coque'))).toBe(true);
  expect(s.bench!.list().concat(s.store!.list()).some((x) => x.matter.key.includes('~'))).toBe(true);
});

it('déplace un grand ouvrage : démonté ensemble, il attend sa place, puis se redresse', () => {
  const s = site({ store: bag([poisson, 60], [igname, 40], [baies, 40]), ...COMFY() }), said: string[] = [];
  const make = () => new Hamlet({ folk: GUESTS.map((who) => ({ who, since: 5 })), seen: 10, done: {}, owed: 0, turn: 0, works: [0, 1].map((n) => ({ n, x: n * 9, z: 0, yaw: 0 })) }, 10);
  const h = make();
  h.seed = 7;
  h.onWork = (t, n) => said.push(`${t} ${n}`);
  expect(h.lower(4)).toBe(false);
  expect(h.lower(0)).toBe(true);
  // Un seul chantier à la fois.
  expect([h.lower(1), h.uproot(10), h.works.length]).toEqual([false, false, 1]);
  expect(h.mime('passeur', s).text).toContain('défait');
  for (let i = 0; i < 200 && h.yard; i++) h.pull(10);
  expect(said.at(-1)).toBe('defait 0');
  expect(h.bundle).toMatchObject({ n: 0 });
  expect(h.mime('passeur', s).text).toContain('fagots');
  // Relue, la partie n'a rien oublié.
  const again = new Hamlet(readVillage(JSON.parse(JSON.stringify(h))), 10);
  expect(again.toJSON()).toEqual(JSON.parse(JSON.stringify(h)));
  expect(h.replant({ x: 20, z: 5, yaw: 0 })).toBe(true);
  // On peut encore changer d'avis.
  expect(h.uproot(10)).toBe(true);
  expect(h.bundle).not.toBeNull();
  h.replant({ x: 25, z: 5, yaw: 0 });
  h.advance(s, 14, true);
  expect(h.works.find((w) => w.n === 0)).toMatchObject({ x: 25, z: 5 });
  // Sans réponse, ils choisissent eux-mêmes ; sans place nulle part, ils attendent.
  const alone = make();
  alone.seed = 7;
  alone.lower(1);
  alone.advance(s, 16, true);
  expect(alone.works).toHaveLength(1);
  expect(alone.bundle).toMatchObject({ n: 1 });
  alone.advance({ ...s, ground: () => ({ x: 40, z: 0, yaw: 0 }) }, 20, true);
  expect(alone.works.find((w) => w.n === 1)).toMatchObject({ x: 40 });
});

it('un port vient après un premier ouvrage, là où il y a déjà un ponton, et ne trouble pas le rang des mâts', () => {
  const run = (jetty: boolean) => {
    const h = full(10, GUESTS), s = site({ store: bag([poisson, 30], [igname, 20], [baies, 20]), ...COMFY(), jetty, ground: () => ({ x: 3, z: 4, yaw: 0 }) });
    h.seed = 7;
    h.advance(s, 70, true);
    return h.works.map((w) => w.n);
  };
  const port = run(true), dry = run(false);
  expect(port.indexOf(PORT)).toBe(1);
  expect(dry).not.toContain(PORT);
  const masts = port.filter((n) => n !== PORT);
  expect(masts).toEqual(masts.map((_, i) => i));
  expect(masts.length).toBeGreaterThan(3);
});
