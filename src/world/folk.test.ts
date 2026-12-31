import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { BASES, type Matter } from '../craft/matter';
import { assemble } from '../craft/assemble';
import { FOLK, type Bond, type Who } from '../survival/meeting';
import { Folk, type News } from './folk';
import { HEARTH } from './grande';
import { isle, setIsle } from './isle';
import { rng } from '../core/noise';
import { dice } from './whims';
import type { Items, Pickup } from './items';
import type { Person } from './people';
import { Route, type Walker } from './steer';
import { heightAt } from './terrain';
import { SLAB } from './traces';

beforeAll(() => setIsle('grande'));
beforeEach(() => void (dice.roll = rng(7)));
afterAll(() => setIsle('epave'));

/** Une île sans arbre ni image : les vraies règles, les vrais pas, des silhouettes vides. */
function scene(bond?: Bond, solid: (x: number, z: number, r: number) => boolean = () => false) {
  expect(isle.id).toBe('grande');
  const pickups: Pickup[] = [];
  const items = {
    pickups, groundAt: heightAt, mesh: () => new THREE.Group(),
    drop: (matter: Matter, x: number, z: number) => {
      const p = { matter, home: new THREE.Vector3(x, heightAt(x, z), z), natural: false, fall: null } as unknown as Pickup;
      pickups.push(p);
      return p;
    },
    collect: (p: Pickup) => void pickups.splice(pickups.indexOf(p), 1),
  } as unknown as Items;
  const people = FOLK.map((who) => {
    const at: Walker = { x: 0, z: 0, yaw: 0, speed: 0 }, route = new Route(), signs: string[] = [];
    const p = {
      who, at, route, signs, group: new THREE.Group(), pace: 1, face: null as number | null, busy: false,
      stand: (x: number, z: number, yaw: number) => void Object.assign(at, { x, z, yaw }),
      play: (s: string) => (signs.push(s), 1.5), carry: () => {}, hold: () => {}, garb: null, dress: () => {}, equip: () => {}, wield: () => {}, squat: 0, gaze: null as unknown,
      update: (dt: number, _: unknown, blocked: (x: number, z: number) => boolean) => void route.update(at, dt, p.pace, blocked, p.face),
    };
    return p;
  });
  const folk = new Folk(people as unknown as Person<Who>[], items, solid, bond), news: News[] = [];
  folk.onNews = (n) => news.includes(n) || news.push(n);
  const eye = new THREE.Vector3(SLAB.x, 0, SLAB.z + 2), forward = new THREE.Vector3(0, 0, -1);
  const live = (seconds: number, running = false) => {
    for (let t = 0; t < seconds; t += 0.05) folk.update(0.05, { eye, forward, running, night: false });
  };
  const gap = (who: string) => people.filter((p) => p.who === who).map(({ at }) => Math.hypot(at.x - eye.x, at.z - eye.z))[0];
  const stand = (x: number, z: number) => void eye.set(x, 0, z);
  return { folk, people, pickups, news, eye, live, gap, stand };
}

it('observe de loin, seul, et recule si l’on vient trop près', () => {
  const s = scene();
  s.live(3);
  expect(s.people.filter((p) => p.group.visible).map((p) => p.who)).toEqual(['pecheur']);
  expect(s.gap('pecheur')).toBeGreaterThan(9);
  const p = s.people.find((q) => q.who === 'pecheur')!;
  s.stand(p.at.x + 3, p.at.z);
  s.live(12);
  expect(s.gap('pecheur')).toBeGreaterThan(7);
});

it('ne vient à la pierre que si l’on s’en écarte, puis laisse autre chose', () => {
  const s = scene();
  s.live(2);
  s.folk.offer(BASES.liane);
  s.live(30);
  expect(s.pickups.map((p) => p.matter.key)).toEqual([BASES.liane.key]);
  s.stand(SLAB.x, SLAB.z + 10);
  s.live(90);
  expect(s.pickups).toHaveLength(1);
  expect(s.pickups[0].matter.key).not.toBe(BASES.liane.key);
  expect(s.news).toContain('muet');
  // Ce qu'il a laissé n'est jamais repris, même après un rechargement.
  const trust = s.folk.meeting.trust, again = scene(s.folk.meeting.toJSON());
  again.pickups.push(...s.pickups);
  again.stand(SLAB.x, SLAB.z + 10);
  again.live(60);
  expect([again.folk.meeting.trust, again.pickups.length]).toEqual([+trust.toFixed(3), 1]);
});

it('laisse sur la pierre ce qui lui fait peur', () => {
  const s = scene(), odd = assemble([BASES.algue, BASES.algue]).item;
  s.folk.offer(odd);
  s.stand(SLAB.x, SLAB.z + 10);
  s.live(90);
  expect(s.pickups.map((p) => p.matter.key)).toEqual([odd.key]);
  expect(s.folk.meeting.trust).toBe(0);
});

it('accueille à trois autour du feu, salue, échange, et s’éloigne d’un coup', () => {
  const s = scene({ trust: 0.4, credit: {}, turn: {} });
  s.stand(HEARTH.x, HEARTH.z + 50);
  s.live(1);
  s.stand(HEARTH.x, HEARTH.z + 9);
  s.live(25);
  for (const p of s.people) {
    expect(p.group.visible, p.who).toBe(true);
    expect(Math.hypot(p.at.x - HEARTH.x, p.at.z - HEARTH.z), p.who).toBeLessThan(29);
  }
  const p = s.people.find((q) => q.who === 'ancienne')!, d = Math.hypot(p.at.x - HEARTH.x, p.at.z - HEARTH.z);
  s.stand(p.at.x + ((p.at.x - HEARTH.x) / d) * 1.8, p.at.z + ((p.at.z - HEARTH.z) / d) * 1.8);
  s.live(0.1);
  expect(s.news).toContain('rencontre');
  const look = new THREE.Vector3(p.at.x - s.eye.x, 0, p.at.z - s.eye.z);
  expect(s.folk.facing(s.eye, look)).toBe('ancienne');
  expect(s.folk.facing(s.eye, look.negate())).toBeNull();
  const before = s.folk.meeting.trust;
  expect(s.folk.hitBy(new THREE.Vector3(p.at.x, p.group.position.y + 1, p.at.z))).toBe(true);
  expect(s.folk.meeting.trust).toBeLessThan(before);
  // On ne traverse personne.
  const me = new THREE.Vector3(p.at.x + 0.1, 0, p.at.z);
  s.folk.block(me);
  expect(Math.hypot(me.x - p.at.x, me.z - p.at.z)).toBeCloseTo(0.55);
});

it('vaque à ses affaires quand on s’approche, et ne s’arrête que si on lui parle', () => {
  for (let seed = 1; seed <= 6; seed++) {
    dice.roll = rng(seed);
    const s = scene({ trust: 0.8, credit: {}, turn: {} }), p = s.people.find((q) => q.who === 'vanniere')!;
    s.stand(HEARTH.x, HEARTH.z + 50);
    s.live(1);
    s.stand(HEARTH.x + 9, HEARTH.z + 9);
    s.live(40 + seed * 9);
    // On la suit partout, tout près : elle travaille, marche, et ne nous salue pas.
    const spots = new Set<string>();
    for (let i = 0; i < 150; i++) {
      s.stand(p.at.x + Math.sin(p.at.yaw + 2) * 1.6, p.at.z + Math.cos(p.at.yaw + 2) * 1.6);
      s.live(1);
      spots.add(`${Math.round(p.at.x)},${Math.round(p.at.z)}`);
    }
    expect(p.signs, `graine ${seed}`).not.toContain('salut');
    expect(spots.size, `graine ${seed}`).toBeGreaterThan(3);
    // On lui parle : elle s'arrête, se tourne, écoute.
    p.signs.length = 0;
    s.folk.greet('vanniere', 3);
    s.stand(p.at.x + 1.6, p.at.z);
    s.live(4);
    const [x, z] = [p.at.x, p.at.z];
    expect([p.route.walking, p.squat]).toEqual([false, 0]);
    expect(Math.cos(p.at.yaw - Math.PI / 2), `graine ${seed}`).toBeGreaterThan(0.95);
    s.live(3);
    expect(Math.hypot(p.at.x - x, p.at.z - z)).toBeLessThan(0.1);
    // Elle répond, montre ce qui manque, ouvre les mains. On reste planté là : elle le remontre.
    s.live(3);
    const need = s.folk.meeting.need('vanniere').sign;
    expect(p.signs.slice(1, 3), `graine ${seed}`).toEqual([need, 'demande']);
    s.live(6);
    expect(p.signs.filter((g) => g === need), `graine ${seed}`).toHaveLength(2);
    // On s'en va : elle retourne à ce qu'elle faisait.
    s.stand(p.at.x + 12, p.at.z);
    for (let i = 0; i < 240 && !p.route.walking; i++) s.live(1);
    expect(p.route.walking, `graine ${seed}`).toBe(true);
  }
});

it('ne marche jamais dans un tronc, et se passe de ceux qui manquent', () => {
  const trunk = { x: SLAB.x + 3, z: SLAB.z + 3 }, s = scene(undefined, (x, z, r) => Math.hypot(x - trunk.x, z - trunk.z) < r + 0.3);
  s.folk.offer(BASES.bois);
  s.stand(SLAB.x + 7, SLAB.z + 8);
  for (let i = 0; i < 300; i++) {
    s.live(0.2);
    for (const p of s.people) if (p.group.visible) expect(Math.hypot(p.at.x - trunk.x, p.at.z - trunk.z)).toBeGreaterThan(0.45);
  }
  const none = new Folk([], { groundAt: heightAt } as unknown as Items, () => false);
  none.update(0.1, { eye: s.eye, forward: s.eye, running: false, night: false });
  expect([none.present, none.facing(s.eye, s.eye), none.slabAhead(s.eye, s.eye)]).toEqual([false, null, false]);
});

it('trouve son chemin jusqu’à la pierre d’où qu’il parte, même si l’on attend tout près', () => {
  for (let a = 0; a < 6.28; a += 0.4) {
    const s = scene(), p = s.people.find((q) => q.who === 'pecheur')!;
    s.stand(SLAB.x + Math.sin(a) * 7.2, SLAB.z + Math.cos(a) * 7.2);
    s.live(1);
    // Au plus mal : de l'autre côté du foyer, derrière les bûches.
    p.stand(HEARTH.x - Math.sin(a) * 15, HEARTH.z - Math.cos(a) * 15, 0);
    s.folk.offer(BASES.liane);
    for (let i = 0; i < 60 && !s.news.includes('muet'); i++) s.live(1);
    expect(s.news, `depuis ${a.toFixed(1)}`).toContain('muet');
  }
});

it('ne fait jamais deux fois la même journée, et reste chez lui', () => {
  const days = [1, 2, 3, 4].map((seed) => {
    dice.roll = rng(seed);
    const s = scene({ trust: 1, credit: {}, turn: {} }), all: string[] = [], spots = new Set<string>();
    s.stand(HEARTH.x, HEARTH.z + 50);
    s.live(1);
    s.stand(HEARTH.x + 10, HEARTH.z + 12);
    for (let i = 0; i < 300; i++) {
      s.live(1);
      for (const p of s.people) {
        spots.add(`${p.who}${Math.round(p.at.x / 2)},${Math.round(p.at.z / 2)}`);
        expect(Math.hypot(p.at.x - HEARTH.x, p.at.z - HEARTH.z), p.who).toBeLessThan(30);
        expect(heightAt(p.at.x, p.at.z)).toBeGreaterThan(0.2);
      }
    }
    for (const p of s.people) all.push(...p.signs);
    // On se croise, on cause, on s'étire : une heure auprès d'eux n'est pas vide.
    expect(new Set(all).size, `graine ${seed}`).toBeGreaterThan(6);
    expect(spots.size).toBeGreaterThan(15);
    return all.join();
  });
  expect(new Set(days).size).toBe(4);
}, 20000);

it('laisse un présent entre amis, seulement quand on a le dos tourné', () => {
  const s = scene({ trust: 1, credit: {}, turn: {} });
  s.stand(SLAB.x, SLAB.z + 8);
  s.live(1);
  expect(s.folk.leavePresent()).toBeNull();
  s.stand(SLAB.x, SLAB.z + 40);
  s.live(1);
  const m = s.folk.leavePresent()!;
  expect(s.pickups.map((p) => p.matter.key)).toEqual([m.key]);
  // Tant qu'il est là, pas d'autre ; et jamais d'un inconnu.
  expect(s.folk.leavePresent()).toBeNull();
  const shy = scene({ trust: 0.4, credit: {}, turn: {} });
  shy.stand(SLAB.x, SLAB.z + 40);
  shy.live(1);
  expect(shy.folk.leavePresent()).toBeNull();
});
