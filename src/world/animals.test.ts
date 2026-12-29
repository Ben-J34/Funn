import * as THREE from 'three/webgpu';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { GAME } from '../survival/hunt';
import * as fauna from './fauna';
import * as shapes from './beasts';
import { setIsle } from './isle';
import type { Forest } from './forest';
import type { Items } from './items';

beforeAll(() => setIsle('grande'));
afterAll(() => setIsle('epave'));

/** Une île sans image : quelques arbres, aucun rocher. */
async function wild(seed = 1) {
  const { Animals } = await import('./animals');
  const { heightAt, jungle } = await import('./terrain');
  const trunks: object[] = [];
  for (let i = 0; i < 4000 && trunks.length < 160; i++) {
    const x = ((i * 37 * seed) % 260) - 130, z = ((i * 91) % 260) - 130, y = heightAt(x, z);
    if (jungle(x, z, y) > 0.4) trunks.push({ species: 'geant', x, z, y, high: 1, radius: 0.3 });
  }
  const forest = { trunks, near: () => false } as unknown as Forest, items = { groundAt: heightAt } as unknown as Items;
  const a = new Animals(items, forest, 9, 60), eye = new THREE.Vector3(0, 60, -200);
  let now = 0;
  const live = (seconds: number, running = false, days = 0.3) => {
    for (let t = 0; t < seconds; t += 0.05) a.update(0.05, (now += 0.05), eye, running, true, days);
  };
  return { a, eye, live, heightAt };
}

it('les corps sont fermés, regardent dehors et posent leurs pieds au sol', () => {
  for (const make of [shapes.boar, shapes.goat, shapes.turtle, shapes.dolphin, shapes.teal, shapes.heron, fauna.deer, fauna.fox, fauna.pheasant, fauna.macaw, fauna.iguana, fauna.seal, fauna.hermit, fauna.whale]) {
    const g = make(), p = g.attributes.position, n = g.attributes.normal, box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
    expect(p.count, make.name).toBeLessThan(9000);
    for (let i = 0; i < p.count; i++) expect(Number.isFinite(p.getX(i) + n.getX(i)), make.name).toBe(true);
    if ([shapes.boar, shapes.goat, fauna.deer, fauna.fox].includes(make as never)) expect(Math.abs(box.min.y)).toBeLessThan(0.02);
    // Les faces du dos regardent en l'air.
    let up = 0, all = 0;
    const idx = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, idx.getX(i + k)));
      const nz = new THREE.Vector3().fromBufferAttribute(n, idx.getX(i)), f = b.sub(a).cross(c.sub(a));
      if (f.length() < 1e-7) continue;
      all++;
      if (f.dot(nz) > 0) up++;
    }
    expect(up / all, make.name).toBeGreaterThan(0.97);
  }
});

it('peuple la grande île de toutes ses bêtes, chacune dans son milieu', async () => {
  const { a, live } = await wild();
  for (const s of GAME) expect(a.list.filter((x) => x.species === s).length, s).toBeGreaterThan(0);
  live(20);
  for (const x of a.list) if (!x.gone && !x.fly) expect(x.kind.lives(x.object.position.x, x.object.position.z), x.species).toBe(true);
}, 20000);

it('la sarcelle s’envole avec les siennes et se repose sur l’eau', async () => {
  const { a, eye, live } = await wild(), flock = a.list.filter((x) => x.species === 'sarcelle'), [one] = flock, p = one.object.position;
  eye.set(p.x + 3, p.y + 1.6, p.z);
  live(0.4);
  expect(flock.filter((x) => x.fly).length).toBeGreaterThan(1);
  live(1.5);
  expect(p.y).toBeGreaterThan(1.5);
  eye.set(0, 60, -200);
  live(30);
  expect(one.fly).toBeNull();
  expect(one.kind.lives(p.x, p.z)).toBe(true);
}, 20000);

it('le sanglier blessé fonce, bouscule une fois, puis s’en va ; la tortue ne craint rien', async () => {
  const { a, eye, live, heightAt } = await wild(), boar = a.list.find((x) => x.species === 'sanglier')!, p = boar.object.position, calls: string[] = [];
  a.onCall = (_, what) => void calls.push(what);
  boar.nerve = 1.2;
  eye.set(p.x + 4, heightAt(p.x + 4, p.z) + 1.6, p.z);
  expect(a.hurt(boar, 1)).toBe(false);
  boar.mood = 0;
  for (let i = 0; i < 60 && !calls.includes('bouscule'); i++) {
    live(0.1);
    // Un joueur qui ne bouge pas : le sol peut l'arrêter, jamais le mur.
    eye.y = heightAt(eye.x, eye.z) + 1.6;
  }
  expect(calls.filter((c) => c === 'bouscule').length).toBe(1);
  live(3);
  expect(boar.state).toBe('fuite');
  const slow = a.list.find((x) => x.species === 'tortue')!;
  for (let i = 0; i < 5; i++) expect(a.hurt(slow, 9)).toBe(false);
  expect(a.within(slow.object.position.clone().add(new THREE.Vector3(1, 0, 0)), new THREE.Vector3(-1, 0, 0), 2.6)?.species).not.toBe('tortue');
}, 20000);

it('le renard poursuit les lapins sans jamais les prendre', async () => {
  const { a, eye, live } = await wild(), fox = a.list.find((x) => x.species === 'renard')!, hare = a.list.find((x) => x.species === 'lapin')!, p = fox.object.position;
  p.copy(hare.object.position).x += 9;
  fox.home.set(p.x, p.z);
  fox.tired = 0;
  // Le joueur regarde de loin : trop près, le renard aurait mieux à faire.
  eye.set(p.x + 30, 20, p.z + 30);
  let ran = 0, closest = 99;
  for (let i = 0; i < 400; i++) {
    live(0.05);
    if (fox.pace > 3) ran++;
    for (const h of a.list) if (h.species === 'lapin') closest = Math.min(closest, h.object.position.distanceTo(p));
  }
  expect(ran).toBeGreaterThan(5);
  expect(closest).toBeGreaterThan(0.6);
  expect(hare.hp).toBe(hare.kind.hp);
}, 20000);

it('le phoque dérangé descend à la mer et y disparaît', async () => {
  const { a, eye, live } = await wild(), seal = a.list.find((x) => x.species === 'phoque')!, p = seal.object.position, heard: string[] = [];
  a.onCall = (_, what) => void heard.push(what);
  eye.set(p.x, p.y + 1.6, p.z - 2.5);
  for (let i = 0; i < 300 && seal.gone <= 0; i++) live(0.1);
  expect(seal.gone).toBeGreaterThan(0);
  expect(heard).toContain('plonge');
}, 20000);

it('une baleine passe parfois au grand large, souffle, et se voit du rivage', async () => {
  const { shoreZ } = await import('./terrain');
  for (const id of ['grande', 'epave'] as const) {
    setIsle(id);
    const { a, eye, live } = await wild(), w = a as unknown as { roam: { wait: number }; giant: THREE.Mesh };
    eye.set(0, 2, shoreZ(0) - 1);
    w.roam.wait = 0;
    const blows: boolean[] = [];
    let near = Infinity;
    a.onBlow = (_, dive) => blows.push(dive);
    for (let i = 0; i < 420; i++) {
      live(0.1);
      if (w.giant.visible) near = Math.min(near, w.giant.position.distanceTo(eye));
    }
    expect(blows, id).toEqual([false, false, false, true]);
    expect(near, id).toBeLessThan(id === 'grande' ? 130 : 75);
  }
  setIsle('grande');
}, 20000);

it('par beau temps, les dauphins longent la côte assez près pour qu’on les voie sauter', async () => {
  const { shoreZ } = await import('./terrain'), { seaAt } = await import('./tide');
  for (const id of ['grande', 'epave'] as const) {
    setIsle(id);
    const { a, eye, live } = await wild(), pod = (a as unknown as { pod: THREE.Mesh[] }).pod;
    eye.set(0, 2, shoreZ(0) - 1);
    (a as unknown as { pass: { wait: number } }).pass.wait = 0;
    let near = Infinity, high = 0, splashes = 0;
    a.onSplash = () => splashes++;
    for (let i = 0; i < 360; i++) {
      live(0.1);
      for (const d of pod) if (d.visible) {
        const up = d.position.y - seaAt(d.position.x, d.position.z);
        high = Math.max(high, up);
        if (up > 0.5) near = Math.min(near, d.position.distanceTo(eye));
      }
    }
    expect(near, id).toBeLessThan(48);
    expect(high, id).toBeGreaterThan(1);
    expect(splashes, id).toBeGreaterThan(6);
  }
  setIsle('grande');
}, 20000);

it('une bande sortie de son enclos suit, puis rentre dans un autre', async () => {
  const { a, eye, live, heightAt } = await wild(), { PLAIN } = await import('./grande'), { PEN } = await import('./homestead');
  const herd = { species: 'chevre' as const, n: 3, fed: 9, since: 0, grow: 0 }, pen = { x: PLAIN.x, z: PLAIN.z, herd }, road: import('./animals').Pen = { x: PLAIN.x, z: PLAIN.z, herd, loose: true };
  const all: import('./animals').Pen[] = [pen];
  a.pens = () => all;
  eye.set(PLAIN.x, heightAt(PLAIN.x, PLAIN.z) + 1.7, PLAIN.z);
  live(1);
  const mine = (p: object) => a.list.filter((b) => b.pen === p), far = (p: { x: number; z: number }) => Math.max(...mine(p).map((b) => Math.hypot(b.object.position.x - p.x, b.object.position.z - p.z)));
  expect(mine(pen)).toHaveLength(3);
  expect(far(pen)).toBeLessThan(PEN.r);
  const bodies = mine(pen).map((b) => b.object);
  all[0] = road;
  a.shift(pen, road);
  // On les mène à quelques pas, tranquillement.
  for (let i = 0; i < 20; i++) {
    road.x -= 0.8;
    eye.x -= 0.8;
    live(0.3);
  }
  live(2);
  expect(mine(road).map((b) => b.object)).toEqual(bodies);
  expect(far(road)).toBeLessThan(5);
  const next = { x: road.x - 4, z: road.z, herd };
  all[0] = next;
  a.shift(road, next);
  live(6);
  expect(mine(next).map((b) => b.object)).toEqual(bodies);
  expect(far(next)).toBeLessThan(PEN.r);
});
