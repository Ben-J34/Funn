import * as THREE from 'three/webgpu';
import { assemble } from '../craft/assemble';
import { Frame, type Form } from '../craft/frame';
import { BASES, type Matter } from '../craft/matter';
import { PLOT, sprouts } from '../survival/garden';
import { hoardOf, type Relic } from '../survival/isles';
import type { Camp, Structure } from './camp';
import { hull } from './hulls';
import { isle } from './isle';
import type { Items } from './items';
import { plan } from './large';
import { rod, type Solid } from './solids';
import { heightAt } from './terrain';
import { runeMaterial, runestone } from './traces';

/**
 * Ce que quelqu'un a laissé sur une île lointaine. À la première visite, tout est posé comme si le joueur l'avait bâti : on s'y abrite, on le
 * complète, on le démonte. Seules la coque et les pierres levées, trop lourdes, restent où elles sont.
 */
const make = (...m: Matter[]): Matter => assemble(m).item;
export function stock() {
  const B = BASES, claie = make(B.bois, B.bois, B.liane), nappe = make(B.fougere, B.bois, B.liane), torchis = make(B.argile, B.fougere);
  return { claie, toit: nappe, tente: make(nappe, B.bois), epais: make(nappe, B.fougere), litiere: make(B.fougere, B.fougere), moellon: make(B.pierre, B.pierre, torchis), foyer: make(B.pierre, B.pierre, B.argile), coffre: make(claie, claie, B.toile, B.liane) };
}
type Laid = [Form, 'claie' | 'moellon', number, number, number, number?];
const M = 'moellon', C = 'claie';
/** Une tour à laquelle il manque le haut : deux étages de pierre, un escalier, un plancher qui s'arrête. */
export const TOWER: Laid[] = [
  ['sol', C, 0, 0, 0], ['sol', C, 1, 0, 0], ['sol', C, 0, 1, 0], ['sol', C, 1, 1, 0],
  ['mur', M, 0, 1, 0, 0], ['mur', M, 0, -1, 0, 0], ['mur', M, 1, -1, 0, 0], ['mur', M, 1, 0, 0, 1], ['mur', M, 1, 1, 0, 1], ['mur', M, -1, 0, 0, 1], ['mur', M, -1, 1, 0, 1],
  ['escalier', C, 0, 0, 0, 0], ['sol', C, 1, 0, 1], ['sol', C, 1, 1, 1], ['sol', C, 0, 1, 1],
  ['mur', M, 0, -1, 1, 0], ['mur', M, 1, -1, 1, 0], ['mur', M, 1, 0, 1, 1], ['mur', M, -1, 0, 1, 1], ['mur', M, 1, -1, 2, 0],
];
/** La clôture du verger, ouverte d'un côté. */
export const FENCE: Laid[] = [-1, 0, 1].flatMap((i): Laid[] => [...(i ? [['barriere', C, i, 1, 0, 0] as Laid] : []), ['barriere', C, i, -2, 0, 0], ['barriere', C, 1, i, 0, 1], ['barriere', C, -2, i, 0, 1]]);
/** Dresse ces pièces dans l'ordre ; ce que le terrain refuse manque, comme au reste. */
export function raise(laid: readonly Laid[], x: number, z: number, yaw: number, lift: number, ground: (x: number, z: number) => number, put: (f: Frame, piece: { form: Form; matter: Matter; i: number; j: number; k: number; d: number }) => void): number {
  const all = stock(), f = new Frame(x, z, yaw, 0, ground), site = { ground, taken: () => null };
  const base = laid.filter((p) => p[3] === 0 || p[4] === 0).map(([form, , i, j, , d = 0]) => f.lay({ form, i, j, d }));
  f.y = lift ? Math.max(...base.map((b) => b[1])) + lift : base.reduce((s, [low, high]) => s + (low + high) / 2, 0) / base.length;
  let n = 0;
  for (const [form, what, i, j, k, d = 0] of laid) {
    if (f.refuse({ form, i, j, k, d }, all[what], site)) continue;
    put(f, { form, matter: all[what], i, j, k, d });
    n++;
  }
  return n;
}

const HULL_LEAN = 0.42;

/** À la première visite seulement : ensuite, tout est dans la sauvegarde. */
export function layRelic(camp: Camp, days: number): void {
  const { relic, n, kin } = isle.far!, { x, z, yaw } = plan().relic, all = stock(), c = Math.cos(yaw), s = Math.sin(yaw), at = (a: number, b: number) => ({ x: x + a * c + b * s, z: z - a * s + b * c });
  const chest = (a: number, b: number, turn = 0) => camp.place({ matter: all.coffre, ...at(a, b), yaw: yaw + turn, stash: hoardOf(isle.seed, n) as unknown as Structure['stash'] });
  if (relic === 'camp') {
    camp.place({ matter: all.tente, x, z, yaw, parts: [{ matter: all.epais }, { matter: all.litiere }] });
    camp.place({ matter: all.foyer, ...at(0.4, 2.9), yaw });
    chest(-2.4, 0.6, 0.5);
  } else if (relic === 'tour') {
    raise(TOWER, ...Object.values(at(-1, -1)) as [number, number], yaw, 0.1, heightAt, (f, p) => camp.join(f, p));
    chest(2.7, 1.2, 1.4);
  } else if (relic === 'verger') {
    raise(FENCE, x, z, yaw, 0, heightAt, (f, p) => camp.join(f, p));
    const sown = [...kin.filter(sprouts), BASES.igname, BASES.baies];
    [[-1.8, -1.7], [0, -1.7], [-1.8, 0], [0.4, 0.2]].forEach(([a, b], i) => camp.place({ matter: PLOT, ...at(a, b), yaw, crop: { matter: sown[i % sown.length], since: days - 12, water: [days - 11, days - 9, days - 7, days - 5, days - 3] } }));
    chest(-3.9, 0.4, 1.57);
  } else if (relic === 'coque') chest(-1.9, 0.3, 0.3);
  else chest(0, 0.2, 0.4);
}

/** Ce qui ne se démonte pas, et ce qu'on y heurte. */
export function createRelic(items: Items): { group: THREE.Group; collider: THREE.Mesh[]; solids: Solid[]; at: { x: number; z: number } } | null {
  const kind: Relic | undefined = isle.far?.relic;
  if (kind !== 'coque' && kind !== 'steles') return null;
  const { x, z, yaw } = plan().relic, group = new THREE.Group(), collider: THREE.Mesh[] = [], solids: Solid[] = [];
  if (kind === 'coque') {
    const boat = hull('pirogue', (g, look) => new THREE.Mesh(g, items.looks[look].mat), 'bois', 'bois');
    boat.position.set(x, heightAt(x, z) + 0.2, z);
    boat.rotation.set(0.03, yaw, HULL_LEAN, 'YXZ');
    group.add(boat);
    const e = 2, c = Math.cos(yaw), s = Math.sin(yaw), y = heightAt(x, z) + 0.15;
    solids.push(rod([x + s * e, y, z + c * e], [x - s * e, y, z - c * e], 0.45));
  } else {
    const stones = [0, 1, 2].map((i) => {
      const a = yaw + (i - 1) * 0.85 + Math.PI, px = x + Math.sin(a) * 2.7, pz = z + Math.cos(a) * 2.7;
      solids.push(rod([px, heightAt(px, pz), pz], [px, heightAt(px, pz) + 2, pz], 0.42));
      return runestone(px, pz, 0.66, 1.5 + (i === 1 ? 0.45 : 0.1 * i), 260 + i, i, new THREE.Euler(0.05 * (i - 1), 0, 0.06 * (1 - i)), a + Math.PI, 0.28);
    });
    for (const g of stones) group.add(new THREE.Mesh(g, runeMaterial(items.tex)));
    const one = (group.children[0] as THREE.Mesh).material;
    for (const m of group.children as THREE.Mesh[]) m.material = one;
  }
  group.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return { group, collider, solids, at: { x, z } };
}
