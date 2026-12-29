import * as THREE from 'three/webgpu';
import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { rng } from '../core/noise';
import type { Matter } from '../craft/matter';
import { colonyOf, townSeed } from '../survival/neighbours';
import { isKin } from '../survival/kin';
import type { Guest, Village } from '../survival/village';
import { Camp } from './camp';
import { hearthland } from './colony';
import { Settlers, type Word } from './hamlet';
import { setIsle } from './isle';
import type { Items } from './items';
import { layRelic } from './relics';
import { heightAt, slopeAt } from './terrain';
import { dice } from './whims';

beforeEach(() => void (dice.roll = rng(7)));
afterEach(() => setIsle('epave'));
afterAll(() => setIsle('epave'));

/** Des matières sans texture, pour que les ouvrages se bâtissent hors de la page. */
function scene(n: number, seed: number, days: number, village?: Village) {
  setIsle(`ile-${n}`, seed);
  const look = () => ({ geo: new THREE.BoxGeometry(0.1, 0.1, 0.1), mat: new THREE.MeshBasicMaterial() }), any = <T>(make: () => T) => new Proxy({} as Record<string, T>, { get: (o, k: string) => (o[k] ??= make()) });
  const items = { pickups: [], groundAt: heightAt, looks: any(look), works: any(() => new THREE.MeshBasicMaterial()), mesh: () => new THREE.Group() } as unknown as Items;
  const camp = new Camp(items, () => {}), words: Word[] = [], asked: Guest[] = [];
  layRelic(camp, 0);
  const town = new Settlers(items, (x, z, r) => camp.closed(x, z, r), camp, async (who) => (asked.push(...who), []), village, days, 3);
  town.onWord = (w) => void words.push(w);
  const colony = colonyOf(seed, n, 10)!;
  Object.assign(town.rules, { seed: townSeed(seed, `ile-${n}`), colony });
  return { town, camp, words, asked, colony };
}
const theirs = (camp: Camp) => camp.built.filter((s) => s.theirs);

it('trouve où s’installer sur toutes les îles, à l’écart du rivage et du vestige', () => {
  for (const seed of [5, 42]) for (let n = 1; n <= 6; n++) {
    setIsle(`ile-${n}`, seed);
    const at = hearthland(() => false);
    expect(at, `île ${n}, graine ${seed}`).not.toBeNull();
    expect(heightAt(at!.x, at!.z)).toBeGreaterThan(1.3);
    expect(slopeAt(at!.x, at!.z)).toBeLessThan(0.33);
  }
}, 20000);

it('n’est qu’une île vide avant leur venue, un camp ensuite, un village plus tard', () => {
  const plans = (days: number) => {
    const { town, camp } = scene(1, 5, days);
    town.found(days, true);
    return { town, camp, plans: theirs(camp).map((s) => s.matter.plan) };
  };
  const { from, stages } = colonyOf(5, 1, 10)!;
  expect(plans(from - 0.01).plans).toEqual([]);
  expect(plans(from).plans.slice(0, 2)).toEqual(['grenier', 'foyer']);
  const late = plans(stages.at(-1)!.day + 0.1);
  for (const p of ['grenier', 'foyer', 'puits', 'atelier', 'enclos', 'four', 'fumoir', 'reverbere', 'parcelle', 'ossature']) expect(late.plans, p).toContain(p);
  expect(late.town.rules.kin.length).toBeGreaterThanOrEqual(8);
  expect(late.town.rules.kin.every((k) => isKin(k.id))).toBe(true);
  // Rien ne se chevauche.
  const all = late.camp.built;
  for (const a of all) for (const b of all) if (a !== b && a.theirs) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.5);
}, 20000);

it('reprend où l’on en était, sans rien poser deux fois', () => {
  const { stages } = colonyOf(5, 1, 10)!, mid = stages[5].day + 0.01, end = stages.at(-1)!.day + 0.1;
  const a = scene(1, 5, mid);
  a.town.found(mid, true);
  const n = theirs(a.camp).length, kept = JSON.parse(JSON.stringify(a.town.rules.toJSON())) as Village;
  a.town.found(mid, true);
  expect(theirs(a.camp)).toHaveLength(n);
  const b = scene(1, 5, end, kept);
  expect(b.town.rules.laid).toBe(a.town.rules.laid);
  for (const s of theirs(a.camp)) b.camp.place(JSON.parse(JSON.stringify(s)));
  b.town.found(end, true);
  expect(b.camp.built.filter((s) => s.theirs && s.matter.plan === 'grenier')).toHaveLength(1);
  expect(b.town.rules.kin).toSatisfy((k: unknown[]) => k.length >= 8);
}, 20000);

it('vit ensuite de lui-même, sans manquer de rien ni faire la vie du joueur', async () => {
  const { stages } = colonyOf(5, 1, 10)!, start = stages.at(-1)!.day + 0.1;
  const { town, camp, asked, words } = scene(1, 5, start);
  town.found(start, true);
  await town.prepare();
  expect(asked.length).toBeGreaterThan(0);
  const eye = new THREE.Vector3(500, 0, 500), v = { eye, forward: new THREE.Vector3(0, 0, 1), running: false, night: false };
  for (let i = 0, d = start; i < 1600; i++) town.update(0.05, v, (d += 20 / 1600), false);
  const store = camp.built.find((s) => s.theirs && s.matter.plan === 'grenier')!.stash!;
  expect(store.list().length).toBeGreaterThan(0);
  expect(town.rules.kin.length).toBeGreaterThanOrEqual(8);
  expect(words).not.toContain('voisin');
}, 20000);

it('ne laisse ni ouvrir leurs coffres, ni cueillir leurs champs ; on boit au puits', () => {
  const { stages } = colonyOf(5, 1, 10)!, end = stages.at(-1)!.day + 0.1, { town, camp } = scene(1, 5, end);
  town.found(end, true);
  const of = (plan: Matter['plan']) => camp.built.find((s) => s.theirs && s.matter.plan === plan)!, stand = (plan: Matter['plan']) => {
    const s = of(plan);
    return camp.near(plan, new THREE.Vector3(s.x, 0, s.z), 2);
  };
  const { x, z } = of('grenier');
  expect(camp.chestNear(new THREE.Vector3(x, 0, z), 2)).toBeNull();
  expect([stand('parcelle'), stand('four'), stand('fumoir')]).toEqual([null, null, null]);
  expect(stand('puits')).toBe(of('puits'));
}, 20000);
