import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { shelterState } from '../craft/shelter';
import { PLOT } from '../survival/garden';
import { FOLK, type Who } from '../survival/meeting';
import { visitOf } from '../survival/ties';
import { GUESTS, HAMLET, pieceOf, type Guest, type Village } from '../survival/village';
import { isKin, rankOf, type KinId, type Relative } from '../survival/kin';
import { SAIL, SHUT, callOf, isCaller, lackOf, weighed } from '../survival/callers';
import { colonyOf } from '../survival/neighbours';
import { coursesOf, kindAt, PORT } from '../survival/works';
import { Camp, type Structure } from './camp';
import { Folk } from './folk';
import { HEARTH } from './grande';
import { Settlers, type Word } from './hamlet';
import { SPAN } from './landmarks';
import { setIsle } from './isle';
import { rng } from '../core/noise';
import { dice } from './whims';
import type { Items } from './items';
import type { Person } from './people';
import { JETTY, jettyLevel } from './steading';
import { fromQuay, QUAY, quayFits, quayLevel, toQuay } from './quay';
import { Route, type Walker } from './steer';
import { heightAt, shoreZ } from './terrain';

beforeAll(() => setIsle('grande'));
beforeEach(() => void (dice.roll = rng(7)));
afterAll(() => setIsle('epave'));

const { bois, liane, pierre, fougere, poisson, igname, bambou, argile, nacre } = BASES;
const make = (...p: Matter[]) => assemble(p).item;
const claie = make(bois, bois, liane), toit = make(fougere, bois, liane);
const grenier = make(claie, claie, toit, bois), etabli = make(claie, pierre, bois, bois), ponton = make(claie, claie, bois, bambou), four = make(pierre, pierre, argile, argile), fumoir = make(claie, toit), enclos = make(claie, claie, claie, liane), puits = make(pierre, pierre, bois, liane), tente = make(toit, bois), foyer = make(pierre, pierre, argile), ossature = make(claie, claie, liane);

/** Tout au bord du lagon : le village le plus serré possible, sans image. */
const X = -20, SEA = 63.8;
function scene(o: { at?: [number, number]; food?: number; village?: Village; days?: number; without?: string[] } = {}) {
  const { looks, works } = fake();
  const items = { pickups: [], groundAt: heightAt, looks, works, mesh: () => new THREE.Group() } as unknown as Items;
  const camp = new Camp(items, () => {}), [OX, OZ] = o.at ?? [X, SEA];
  const put = (matter: Matter, x: number, z: number, yaw = 0, more: Partial<Structure> = {}) => !o.without?.includes(matter.plan!) && camp.place({ matter, x: OX + x, z: OZ + z, yaw, ...more });
  put(grenier, 0, -6);
  put(etabli, -4, -7);
  put(puits, 4.5, -8);
  put(ponton, 5, -4.2);
  put(foyer, 0, -11);
  put(PLOT, -5, -11);
  for (const x of [-9, -13, 9, 13]) put(tente, x, -9);
  if (o.food) camp.built.find((s) => s.stash)?.stash!.add(poisson, o.food);
  const people = GUESTS.map((who) => body(who));
  const town = new Settlers(items, (x, z, r) => camp.closed(x, z, r), camp, async (who) => people.filter((p) => who.includes(p.who)) as unknown as Person<Guest>[], o.village, o.days ?? 10), words: Word[] = [];
  town.onWord = (w) => void words.push(w);
  const eye = new THREE.Vector3(OX, 0, OZ - 9), forward = new THREE.Vector3(0, 0, 1), clock = { days: o.days ?? 10, night: false, friend: true };
  const live = (seconds: number, day = 0) => {
    for (let t = 0; t < seconds; t += 0.05) {
      clock.days += (day * 0.05) / seconds;
      town.update(0.05, { eye, forward, running: false, night: clock.night }, clock.days, clock.friend);
    }
  };
  return { town, camp, people, words, eye, forward, live, clock, of: (who: Guest) => people.find((p) => p.who === who)! };
}
/** Une silhouette vide, aux vrais pas. */
function body<W extends Who | Guest>(who: W) {
  const at: Walker = { x: 0, z: 0, yaw: 0, speed: 0 }, route = new Route(), signs: string[] = [];
  const p = {
    who, at, route, signs, group: new THREE.Group(), pace: 1, face: null as number | null, busy: false, rod: false,
    stand: (x: number, z: number, yaw: number) => void Object.assign(at, { x, z, yaw }), hold: (r: unknown) => void (p.rod = !!r), carry: () => {}, squat: 0, garb: null, dress: () => {}, equip: () => {}, wield: () => {}, gaze: null as unknown,
    play: (s: string) => (signs.push(s), 1.5),
    update: (dt: number, _: unknown, blocked: (x: number, z: number) => boolean) => void route.update(at, dt, p.pace, blocked, p.face),
  };
  return p;
}
/** Des matières sans texture, pour que les ouvrages se bâtissent hors de la page. */
function fake() {
  const look = () => ({ geo: new THREE.BoxGeometry(0.1, 0.1, 0.1), mat: new THREE.MeshBasicMaterial() }), any = <T>(make: () => T) => new Proxy({} as Record<string, T>, { get: (o, k: string) => (o[k] ??= make()) });
  return { looks: any(look), works: any(() => new THREE.MeshBasicMaterial()) };
}
const FIRST = GUESTS.slice(0, HAMLET);
const settled = (...who: Guest[]): Village => ({ folk: who.map((w) => ({ who: w, since: 5 })), seen: 10, done: {}, owed: 0, turn: 0 });

it('pose un ponton au-dessus de l’eau, où l’on marche à pied sec', () => {
  expect(Math.abs(shoreZ(X) - SEA)).toBeLessThan(0.6);
  const { camp } = scene(), s = camp.built.find((o) => o.matter.plan === 'ponton')!, [x, z] = camp.from(s, 0, JETTY.long - 0.5);
  expect(heightAt(x, z)).toBeLessThan(-0.6);
  expect(camp.deckAt(x, z)).toBe(jettyLevel(s.x, s.z));
  expect(camp.deckAt(...camp.from(s, 1, 3))).toBeNull();
  expect(camp.deckAt(...camp.from(s, 0, JETTY.long + 0.3))).toBeNull();
  let told = -1;
  camp.onJetty = (all) => (told = all.length);
  camp.undo(s, -1);
  expect([told, camp.deckAt(x, z)]).toEqual([0, null]);
});

it('tient les ouvrages du village debout, et l’on s’y cogne', () => {
  const { camp } = scene();
  for (const plan of ['grenier', 'atelier', 'puits'] as const) {
    const s = camp.built.find((o) => o.matter.plan === plan)!, p = new THREE.Vector3(s.x + 0.1, 0, s.z + 0.1);
    expect([plan, camp.closed(s.x, s.z, 0.3)]).toEqual([plan, true]);
    for (let i = 0; i < 40; i++) camp.block(p);
    expect(camp.closed(p.x, p.z, 0.25), plan).toBe(false);
  }
});

it('laisse venir quelqu’un à pied, hors de vue, quand tout est réuni', async () => {
  const s = scene({ food: 12 });
  s.live(1.2);
  await Promise.resolve();
  s.live(4.2);
  expect(s.words).toContain('vient');
  const [first] = s.town.rules.folk, p = s.of(first.who);
  expect(first.who).toBe('passeur');
  expect(Math.hypot(p.at.x - s.eye.x, p.at.z - s.eye.z)).toBeGreaterThan(10);
  s.live(60);
  const heart = s.camp.built[0];
  expect(Math.hypot(p.at.x - heart.x, p.at.z - heart.z)).toBeLessThan(14);
  expect(s.words).toContain('voisin');
  expect(s.town.rules.folk).toHaveLength(1);
});

it('n’attire personne sans vivres ni grenier', async () => {
  for (const o of [{ food: 2 }, { food: 12, without: ['grenier'] }, { food: 12, without: ['abri'] }]) {
    const s = scene(o);
    s.live(1.2);
    await Promise.resolve();
    s.live(5, 1);
    expect(s.town.rules.folk).toHaveLength(0);
  }
});

it.each([7, 40, 47, 48, 57])('tient chacun à son métier le jour, et tous au feu la nuit (graine %i)', async (seed) => {
  dice.roll = rng(seed);
  const s = scene({ food: 20, village: settled(...FIRST) });
  s.eye.set(X - 1, 0, SEA - 30);
  s.forward.z = -1;
  s.live(1.2);
  await Promise.resolve();
  s.live(2);
  const jetty = s.camp.built.find((o) => o.matter.plan === 'ponton')!, end = s.camp.from(jetty, 0, JETTY.long - 0.5), p = s.of('passeur');
  let fishing = 0;
  // Une bonne journée : chacun va et vient sans jamais se retrouver dans l'eau ni dans un mur.
  for (let i = 0; i < 240; i++) {
    s.live(1);
    for (const q of FIRST.map(s.of)) {
      const dry = s.camp.deckAt(q.at.x, q.at.z) !== null || heightAt(q.at.x, q.at.z) > 0.2;
      expect([q.who, q.group.visible, dry, s.camp.closed(q.at.x, q.at.z, 0.2)]).toEqual([q.who, true, true, false]);
    }
    if (p.rod) {
      fishing++;
      expect(Math.hypot(p.at.x - end[0], p.at.z - end[1])).toBeLessThan(1.6);
    }
  }
  expect(fishing).toBeGreaterThan(20);
  expect(s.of('charpentier').signs).toContain('tranche');
  expect(s.of('semeuse').signs).toContain('ramasser');
  s.clock.night = true;
  s.live(110);
  const fire = s.camp.built.find((o) => o.matter.plan === 'foyer')!;
  for (const q of FIRST.map(s.of)) expect(Math.hypot(q.at.x - fire.x, q.at.z - fire.z), q.who).toBeLessThan(2.2);
  expect(s.words).toContain('feu');
  expect(s.words).toContain('village');
}, 20000);

it('prend ce qu’on lui tend, et boude un projectile sans partir', async () => {
  const s = scene({ food: 20, village: settled('charpentier'), without: ['abri'] });
  s.live(1.2);
  await Promise.resolve();
  s.live(1);
  const store = s.camp.built[0].stash!, bench = s.camp.built[1].stash!, had = store.count(igname.key);
  expect(s.town.give('charpentier', igname).taken).toBe(true);
  expect(store.count(igname.key)).toBe(had + 1);
  expect(s.town.give('charpentier', bois).taken).toBe(true);
  expect(bench.count(bois.key)).toBe(1);
  expect(s.town.give('charpentier', make(nacre, nacre, liane)).taken).toBe(true);
  expect(s.town.give('charpentier', make(make(pierre, pierre), bois, liane)).taken).toBe(false);
  const p = s.of('charpentier');
  expect(s.town.hitBy(new THREE.Vector3(p.at.x, 1, p.at.z))).toBe(true);
  expect(s.town.give('charpentier', igname).taken).toBe(false);
  expect(s.town.rules.folk).toHaveLength(1);
});

it('ferme les murs d’une cabane inachevée', () => {
  const s = scene({ food: 30, village: settled('charpentier') });
  s.camp.place({ matter: ossature, x: X + 14, z: SEA - 14, yaw: 0, parts: [{ matter: toit }] });
  const cabin = s.camp.built.at(-1)!;
  s.eye.set(X, 0, SEA - 200);
  for (let i = 0; i < 30; i++) s.live(1.1, 0.9);
  expect(s.camp.state(cabin).walls).toBe(3);
});

it('reçoit et rend des visites : on part, on arrive, on revient, sans jamais paraître sous les yeux', async () => {
  let far = 0, near = 0;
  for (const day of Array.from({ length: 14 }, (_, i) => i + 10)) {
    const visit = visitOf(day, settled(...FIRST).folk);
    if (!visit) continue;
    dice.roll = rng(day);
    const s = scene({ food: 20, village: { ...settled(...FIRST), seen: visit.from - 0.01 }, days: visit.from - 0.005 }), others = FOLK.map((w) => body(w));
    const folk = new Folk(others as unknown as Person<Who>[], { pickups: [], groundAt: heightAt, mesh: () => new THREE.Group() } as unknown as Items, () => false, { trust: 1, credit: {}, turn: {} });
    s.town.friends = folk;
    s.eye.set(X - 1, 0, SEA - 26);
    s.live(1.2);
    await Promise.resolve();
    const all = [...others, ...s.people], who = all.find((p) => p.who === visit.who)!, was = new Map(all.map((p) => [p, p.group.visible]));
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 5; i++) {
        folk.update(0.2, { eye: s.eye, forward: s.forward, running: false, night: false });
        s.live(0.2);
        for (const p of all) {
          const d = Math.hypot(p.at.x - s.eye.x, p.at.z - s.eye.z), ahead = (p.at.z - s.eye.z) * s.forward.z > d * 0.45;
          if (p.group.visible !== was.get(p) && d < 30 && i > 20) expect(ahead, `${p.who}, jour ${day}`).toBe(false);
          was.set(p, p.group.visible);
        }
      }
    };
    run(8);
    s.clock.days = visit.from + 0.01;
    run(130);
    const home = visit.to === 'village' ? s.town : folk;
    expect(home.here(visit.who), `jour ${day}`).not.toBeNull();
    if (visit.to === 'village') {
      expect([who.group.visible, Math.hypot(who.at.x - X, who.at.z - SEA) < 45]).toEqual([true, true]);
      near++;
    } else far++;
    s.clock.days = visit.until + 0.01;
    run(130);
    expect(home.here(visit.who), `jour ${day}`).toBeNull();
  }
  expect(near).toBeGreaterThan(2);
  expect(far).toBeGreaterThan(0);
  expect(HEARTH.x).toBeGreaterThan(0);
}, 30000);

it('une maison monte près du grenier, pièce après pièce, sur un sol libre', async () => {
  // En plaine, où la place ne manque pas.
  const s = scene({ at: [60, 12], food: 36, village: settled(...FIRST), without: ['abri', 'ponton'] });
  const of = (plan: string) => s.camp.built.find((o) => o.matter.plan === plan), bench = of('atelier')!.stash!, heart = of('grenier')!;
  bench.add(bois, 14), bench.add(liane, 8), bench.add(fougere, 4);
  s.live(4);
  await Promise.resolve();
  // On est au loin : la carcasse ne pousse pas sous les yeux.
  s.eye.set(60, 0, -40);
  s.forward.set(0, 0, -1);
  s.live(60, 24);
  const house = of('ossature')!;
  expect(house).toBeDefined();
  expect(Math.hypot(house.x - heart.x, house.z - heart.z)).toBeLessThan(24);
  for (const o of s.camp.built) if (o !== house) expect(Math.hypot(o.x - house.x, o.z - house.z), o.matter.plan).toBeGreaterThan(3.5);
  expect(shelterState(house.matter, house.parts ?? [])).toMatchObject({ roof: 0.55, walls: 3, bed: true, door: true, closed: 1 });
  expect(s.words.filter((w) => w === 'pose').length).toBeGreaterThan(3);
  expect(s.words).toContain('maison');
  // Une place par personne, une pour toi, une d'avance : pas une maison de plus.
  expect(s.camp.built.filter((o) => o.matter.plan === 'ossature').length).toBeLessThanOrEqual(3);
}, 20000);

it('une cabane finie suit les époques : toit, pierre, puis couleurs, et la partie s’en souvient', async () => {
  const { town, camp, live, eye } = scene({ food: 80, days: 10, without: ['tente'], village: { folk: GUESTS.slice(0, 3).map((who) => ({ who, since: 5 })), seen: 10, vogue: { era: 4, from: 2, since: 5 } } as never });
  camp.place({ matter: pieceOf('ossature'), x: X + 7, z: SEA - 11, yaw: 0 });
  const house = camp.built.at(-1)!;
  for (const p of ['toit', 'mur', 'mur', 'mur', 'litiere', 'porte', 'torchis', 'torchis', 'torchis'] as const) camp.fit(house, pieceOf(p));
  town.rules.era = 4;
  camp.built.find((s) => s.matter.plan === 'atelier')!.stash!.add(bois, 20);
  eye.set(X, 0, SEA - 40);
  await town.prepare();
  for (let i = 0; i < 40 && house.livery?.era !== 4; i++) {
    camp.built.find((s) => s.matter.plan === 'grenier')!.stash!.add(poisson, 6);
    live(6, 0.25);
  }
  expect(house.livery).toMatchObject({ era: 4 });
  expect(house.parts!.filter((p) => p.side !== undefined).map((p) => p.matter.plan)).toEqual(['moellon', 'moellon', 'moellon']);
  expect(shelterState(house.matter, house.parts!)).toMatchObject({ roof: 1, closed: 1 });
  const back = JSON.parse(JSON.stringify(house)) as Structure, other = scene().camp;
  other.place(back);
  expect(other.built.at(-1)!.livery).toEqual(house.livery);
});

it('à six, chacun trouve de quoi faire, et personne ne finit dans l’eau ni dans un mur', async () => {
  const s = scene({ at: [60, 12], food: 40, village: settled(...GUESTS), without: ['ponton'] });
  for (const [m, x, z] of [[four, 60, 18], [fumoir, 66, 16], [enclos, 52, 18]] as const) s.camp.place({ matter: m, x, z, yaw: 0 });
  s.eye.set(60, 0, -20);
  s.live(1.2);
  await Promise.resolve();
  s.live(1.2);
  await Promise.resolve();
  s.live(2);
  for (let i = 0; i < 150; i++) {
    s.live(1);
    for (const q of s.people) expect([q.who, q.group.visible, heightAt(q.at.x, q.at.z) > 0.2, s.camp.closed(q.at.x, q.at.z, 0.2)]).toEqual([q.who, true, true, false]);
  }
  expect(s.of('potiere').signs).toEqual(expect.arrayContaining([expect.stringMatching(/petrit|souffle/)]));
  expect(s.of('pisteur').signs).toContain('visiere');
  expect(s.of('tisseuse').signs).toEqual(expect.arrayContaining([expect.stringMatching(/noue|pince|tranche|tendre/)]));
  expect(s.words).toContain('foule');
}, 30000);

it('dresse de grands ouvrages sur un sol libre, et des proches viennent y vivre à tour de rôle', async () => {
  const s = scene({ at: [60, 12], food: 260, village: settled(...GUESTS), without: ['ponton'] }), said: string[] = [];
  for (const [m, x, z] of [[four, 60, 18], [fumoir, 66, 16], [enclos, 52, 18], [tente, 74, 6], [tente, 78, 6], [tente, 82, 6], [make(make(claie, BASES.toile, BASES.resine), bois), 60, 8]] as const) s.camp.place({ matter: m, x, z, yaw: 0 });
  const twins: string[] = [], { town, camp } = s, store = camp.built[0].stash!;
  store.add(igname, 120), store.add(BASES.baies, 120);
  expect(camp.built.some((o) => o.matter.plan === 'reverbere')).toBe(true);
  town.rules.seed = 7;
  town.onSee = (text) => void said.push(text);
  town.twin = (of, r) => {
    expect(of.who).toBe(r.like);
    twins.push(r.id);
    const p = body(r.id as unknown as Guest);
    s.people.push(p);
    return p as unknown as Person<Guest>;
  };
  s.eye.set(60, 0, -40);
  s.forward.set(0, 0, -1);
  for (let k = 0; k < 3; k++) {
    s.live(1.2);
    await Promise.resolve();
  }
  let most = 0;
  for (let i = 0; i < 45; i++) {
    s.live(2, 0.5);
    most = Math.max(most, s.people.filter((p) => isKin(p.who) && p.group.visible).length);
  }
  const { works, kin } = town.rules;
  expect(works.length).toBeGreaterThan(2);
  expect(said.some((t) => t.includes('Quelqu’un arrive'))).toBe(true);
  expect(s.words).toEqual(expect.arrayContaining(['ouvrage', 'famille']));
  // Ils vivent là plus nombreux qu'on n'en croise : l'image n'en montre jamais plus qu'elle ne peut.
  expect(kin.length).toBeGreaterThan(2);
  expect([most > 0, most <= 2, new Set(twins).size === twins.length]).toEqual([true, true, true]);
  for (const w of works.filter((o) => o.n !== PORT)) {
    const [half, long] = SPAN[kindAt(town.rules.seed, w.n)], c = Math.cos(w.yaw), n = Math.sin(w.yaw);
    for (const u of [-1, 1]) for (const t of [-1, 1]) expect(Math.abs(heightAt(w.x + u * half * c + t * long * n, w.z - u * half * n + t * long * c) - heightAt(w.x, w.z))).toBeLessThan(0.75);
    for (const o of camp.built) expect(Math.hypot(o.x - w.x, o.z - w.z), o.matter.plan).toBeGreaterThan(Math.min(half, long) + 0.9);
    for (const o of works) if (o !== w) expect(Math.hypot(o.x - w.x, o.z - w.z)).toBeGreaterThan(half + SPAN[kindAt(town.rules.seed, o.n)][0]);
  }
  const hall = works.find((w) => kindAt(7, w.n) === 'halle')!;
  expect(camp.roofOver(hall.x, hall.z, 2)).toMatchObject({ roof: 1, bed: false });
  expect(camp.roofOver(hall.x, hall.z + 30, 2)).toBeNull();
  // On traverse la halle, on ne traverse pas ses poteaux.
  const post = new THREE.Vector3(hall.x + 2.05 * Math.cos(hall.yaw) + 3.6 * Math.sin(hall.yaw), heightAt(hall.x, hall.z), hall.z - 2.05 * Math.sin(hall.yaw) + 3.6 * Math.cos(hall.yaw));
  expect(camp.closed(post.x + 0.06, post.z + 0.04, 0.2)).toBe(true);
}, 30000);

it('un chantier se regarde de près, et chacun de ses états se dessine', () => {
  const { town } = scene({ village: settled(...GUESTS) }), { marks } = town, count = () => {
    let n = 0;
    marks.group.traverse((o) => (n += (o as THREE.Mesh).geometry?.attributes.position.count ?? 0));
    return n;
  };
  for (let n = 0; n < 9; n++) {
    let was = 0;
    const all = coursesOf(7, n);
    for (let stage = 0; stage <= all.length; stage++) {
      const yard = { n, x: X, z: SEA - 30, yaw: 0.4, stage, got: (all[stage]?.needs ?? []).map(([, many]) => many), toil: 0 };
      marks.show([], yard, 7);
      const now = count();
      if (stage) expect([n, stage, now > 0 && now !== was]).toEqual([n, stage, true]);
      was = now;
      expect(marks.facing(new THREE.Vector3(X, 0, SEA - 27.5), new THREE.Vector3(0, 0, -1), yard, 7)).toBe(true);
      expect(marks.facing(new THREE.Vector3(X, 0, SEA - 10), new THREE.Vector3(0, 0, -1), yard, 7)).toBe(false);
    }
  }
  marks.show([], null, 7);
  expect(count()).toBe(0);
});

it('voit venir les voisins : une voile accoste, on descend, on montre un manque, on repart', async () => {
  const seed = 5, towns = [{ n: 1, since: 2, help: 0 }], first = Array.from({ length: 30 }, (_, i) => callOf(seed, i, towns)).find((c) => c?.lands)!;
  const s = scene({ food: 40, days: first.omen - 0.02, village: { ...settled(...FIRST), seen: first.omen - 0.02 } }), { town } = s, { ferry, rules } = town, seen: string[] = [], helped: number[] = [];
  Object.assign(rules, { seed, towns });
  town.twin = ((_: unknown, r: Relative) => body(r.id as unknown as Guest)) as never;
  town.onSee = (text) => void seen.push(text);
  town.onAid = (n) => void helped.push(n);
  s.live(1.2);
  await Promise.resolve();
  expect(ferry.out).toBe(false);
  s.live(20, first.omen + 0.002 - s.clock.days);
  expect(ferry.out).toBe(true);
  expect(seen.join()).toMatch(/Une voile/);
  const far = ferry.off;
  s.live(40, first.from - 0.03 - s.clock.days);
  expect(ferry.off).toBeLessThan(far);
  const guest = town.guests.find((p) => isKin(p.who) && isCaller(rankOf(p.who)))! as unknown as ReturnType<typeof body>;
  expect(Math.hypot(guest.at.x - ferry.group.position.x, guest.at.z - ferry.group.position.z)).toBeLessThan(1.5);
  s.live(40, first.from + 0.01 - s.clock.days);
  expect(ferry.beached).toBe(true);
  s.live(90, 0.05);
  const { x, z } = s.camp.built[0];
  expect(Math.hypot(guest.at.x - x, guest.at.z - z)).toBeLessThan(16);
  expect(s.words).toContain('visite');
  // Il montre ce qui manque chez lui, ne prend que cela, et rend quelque chose.
  const who = guest.who as unknown as KinId, lack = lackOf(seed, first, towns), good = [bois, liane, pierre, fougere, poisson, argile, make(BASES.silex, pierre), BASES.resine].find((m) => weighed(m, lack) === 'manque')!, bad = [bois, liane, pierre, fougere].find((m) => weighed(m, lack) === 'non')!;
  expect(town.greet(who)).toContain(lack.text);
  expect(town.give(who, bad).taken).toBe(false);
  const got = town.give(who, good);
  expect([got.taken, helped]).toEqual([true, [1]]);
  expect(colonyOf(seed, 1, 2)!.goods.map((g) => g.key)).toContain(got.back!.key);
  expect(town.give(who, good).taken).toBe(false);
  // Le soir venu, il remonte à bord ; au large, plus rien.
  s.live(20, first.until + 0.001 - s.clock.days);
  s.live(150, 0.12);
  expect(ferry.beached).toBe(false);
  s.live(100, 0.08);
  expect([ferry.out, guest.group.visible]).toEqual([false, false]);
  expect(rules.toJSON().aided).toBe(first.day);
  expect(rules.folk).toHaveLength(FIRST.length);
});

it('sans grenier, la voile passe et s’en va', async () => {
  const seed = 5, towns = [{ n: 1, since: 2, help: 0 }], first = Array.from({ length: 30 }, (_, i) => callOf(seed, i, towns)).find((c) => c?.lands)!;
  const s = scene({ days: first.omen - 0.02, without: ['grenier'] }), seen: string[] = [];
  Object.assign(s.town.rules, { seed, towns });
  s.town.onSee = (text) => void seen.push(text);
  s.live(25, 0.022);
  expect(s.town.ferry.out).toBe(true);
  s.live(60, SAIL * 1.6);
  expect(s.town.ferry.beached).toBe(false);
  expect(seen).toContain(SHUT);
  s.live(20, SAIL * 0.6);
  expect(s.town.ferry.out).toBe(false);
});

it('un port : on trouve sa place, on s’y rend à pied, et les voisins y accostent à la place de droite', async () => {
  const seed = 5, towns = [{ n: 1, since: 2, help: 0 }], first = Array.from({ length: 30 }, (_, i) => callOf(seed, i, towns)).find((c) => c?.lands)!, open = () => true;
  const s = scene({ food: 60, days: first.omen - 0.02, village: { ...settled(...GUESTS), seen: first.omen - 0.02 } }), { town, camp } = s, { ferry, rules } = town;
  Object.assign(rules, { seed, towns });
  // Il se cherche une plage tout seul, dès qu'il y a un ponton et assez de monde.
  s.eye.set(60, 0, -40);
  s.live(1.2);
  await Promise.resolve();
  s.live(6);
  const at = (town as unknown as { coast: { at: { x: number; z: number; yaw: number } | null } }).coast.at!;
  expect(at).not.toBeNull();
  expect(quayFits(at, open)).toBe(true);
  rules.works.push({ n: PORT, ...at });
  town.refresh();
  expect(camp.quays).toHaveLength(1);
  expect(camp.quays[0].boat).toBe(true);
  expect(town.marks.beacons).toHaveLength(1);
  const [mx, mz] = fromQuay(at, 0, 5);
  expect(camp.deckAt(mx, mz)).toBeCloseTo(quayLevel(at), 5);
  expect([camp.landing(...fromQuay(at, 0, -QUAY.ramp - 0.5)), camp.scrapes(...fromQuay(at, 1.6, 6), 1), camp.scrapes(...fromQuay(at, 5, 6), 1)]).toEqual([true, true, false]);
  expect(camp.alongside(...fromQuay(at, 2, 6), 2)).not.toBeNull();
  town.twin = ((_: unknown, r: Relative) => body(r.id as unknown as Guest)) as never;
  s.eye.set(...((p) => [p[0], 0, p[1]] as [number, number, number])(fromQuay(at, 0, -8)));
  s.live(20, first.omen + 0.002 - s.clock.days);
  expect(ferry.out).toBe(true);
  s.live(40, first.from - s.clock.days);
  const guest = town.guests.find((p) => isKin(p.who) && isCaller(rankOf(p.who)))! as unknown as ReturnType<typeof body>, trail: number[][] = [];
  // Un pas après l'autre : de la coque aux planches, puis jusqu'au sable.
  for (let i = 0; i < 60; i++) {
    s.live(0.5, 0.0003);
    if (camp.deckAt(guest.at.x, guest.at.z) !== null) trail.push(toQuay(at, guest.at.x, guest.at.z));
  }
  expect(ferry.beached).toBe(true);
  const [a, b] = toQuay(at, ferry.group.position.x, ferry.group.position.z);
  expect([a > QUAY.pier, a < 3.4, Math.abs(b - QUAY.berth) < 0.5]).toEqual([true, true, true]);
  expect([trail.length > 6, trail[0][1] > 5, trail.at(-1)![1] < 2.7]).toEqual([true, true, true]);
  s.live(110, 0.05);
  const { x, z } = camp.built[0];
  expect(Math.hypot(guest.at.x - x, guest.at.z - z)).toBeLessThan(18);
  // En mer, sa place est vide.
  rules.trip = { to: 2, from: s.clock.days, until: s.clock.days + 1.6 };
  town.refresh();
  expect(camp.quays[0].boat).toBe(false);
}, 30000);
