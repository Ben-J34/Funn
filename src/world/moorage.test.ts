import { afterAll, expect, it } from 'vitest';
import { assemble } from '../craft/assemble';
import { BASES } from '../craft/matter';
import type { Craft } from '../craft/raft';
import { PORT } from '../survival/works';
import { harbour, type Port } from './ferry';
import { setIsle } from './isle';
import { beamOf, landingOf, moorages, planksOf, type Planks } from './moorage';
import { quayFits, quayOn, quayTaken, toQuay } from './quay';
import { JETTY } from './steading';
import { heightAt, shoreZ } from './terrain';

afterAll(() => setIsle('epave'));
const KINDS: Craft[] = ['radeau', 'pirogue', 'double', 'voilier', 'goelette'];
/** Un ponton posé comme le fait le jeu : du bord, vers le large. */
const jetty = (x: number): Planks => {
  let z = shoreZ(x) - 3;
  while (heightAt(x, z) > 0.22) z += 0.1;
  while (heightAt(x, z) > 0.06 && heightAt(x, z + JETTY.long) > -0.6) z += 0.1;
  return { x, z, yaw: 0, port: false };
};
const plan = (id: string) => ({ ...BASES.bois, plan: id }) as never;

it('range chaque coque le long d’un ponton, sans le toucher, à portée de pas', () => {
  for (const id of ['epave', 'grande'] as const) {
    setIsle(id);
    let some = 0;
    for (const x of [-12, -6, 0, 6, 12]) {
      const p = jetty(x);
      if (heightAt(x, p.z + JETTY.long) > -0.6) continue;
      some++;
      for (const kind of KINDS) {
        const [m] = moorages([p], kind), [half] = beamOf(kind);
        expect(m, `${id} ${x} ${kind}`).toBeTruthy();
        const [a, b] = toQuay(p, m.x, m.z);
        expect(Math.abs(a)).toBeGreaterThan(JETTY.half + half);
        expect(Math.hypot(Math.abs(a) - JETTY.half + 0.3, Math.max(0, b - JETTY.long + 0.35))).toBeLessThan(half + 1.1);
        expect(heightAt(m.x, m.z)).toBeLessThan(-0.5);
        expect(heightAt(...m.foot)).toBeGreaterThan(0.25);
      }
    }
    expect(some, id).toBeGreaterThan(1);
  }
});

it('préfère tes pontons, puis ceux des autres, puis le port, dont il laisse la place du passeur', () => {
  setIsle('grande');
  const search = harbour(-20, 57.8, () => true, 70);
  let s = search.next();
  while (!s.done) s = search.next();
  const q = (s.value as Port[]).flatMap((p) => quayOn(p, () => true) ?? [])[0];
  expect(quayFits(q, () => true)).toBe(true);
  const mine = { ...jetty(6), matter: plan('ponton') }, theirs = { ...jetty(-6), matter: plan('ponton'), theirs: true }, village = { works: [{ n: 3, x: 1, z: 1, yaw: 0 }, { n: PORT, ...q }] };
  const land = { camp: [theirs, { x: 0, z: 0, yaw: 0, matter: plan('feu') }, mine], village } as never;
  expect(planksOf(land).map((p) => [p.x, p.port])).toEqual([[6, false], [-6, false], [q.x, true]]);
  for (const kind of KINDS) {
    const m = moorages([{ ...q, port: true }], kind)[0];
    expect(quayTaken(q, m.x, m.z, beamOf(kind)[0]), kind).toBe(false);
  }
  const hull = [assemble([BASES.bois, BASES.bois, BASES.liane, BASES.liane]).item];
  expect(landingOf(land, hull)).not.toBeNull();
  expect(landingOf(undefined, hull)).toBeNull();
});
