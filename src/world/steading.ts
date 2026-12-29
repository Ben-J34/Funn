import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId, Matter } from '../craft/matter';
import type { PlanId } from '../craft/plans';
import { lattice, type Items } from './items';
import { board, rod, type Solid } from './solids';
import { heightAt } from './terrain';

/**
 * Les ouvrages du village : grenier sur pilotis, établi, puits et ponton. Tout est calculé, dans les matières déjà là.
 * L'avant (z local) regarde celui qui bâtit ; un ponton, lui, regarde le large.
 */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Perche de `a` à `b`, plus fine au bout. */
export function pole(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const along = b.clone().sub(a), long = along.length();
  const g = new THREE.CylinderGeometry(r * 0.8, r, long, 7), t = g.attributes.uv;
  for (let i = 0; i < t.count; i++) t.setY(i, t.getY(i) * long);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), along.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** Tablier du ponton : demi-largeur, longueur, hauteur au-dessus de la mer, et rampe qui y monte depuis le sable. */
export const JETTY = { half: 0.68, long: 6.6, high: 0.5, ramp: 1.3 };
export const jettyLevel = (x: number, z: number): number => Math.max(JETTY.high, heightAt(x, z) + 0.06);

/** Grenier : demi-tailles de la caisse, son plancher, son sommet et son faîte. */
const LOFT = { w: 0.72, d: 0.56, floor: 0.98, wall: 1.62, ridge: 2.22 };
/** Établi : demi-tailles et hauteur du plateau. */
const BENCH = { w: 0.85, d: 0.34, high: 0.84 };
const WELL = { r: 0.6, high: 0.56 };

/** Ce que Camp prête : sa façon de poser une géométrie, et sa couverture de toit. */
export interface Kit {
  items: Items;
  own: (g: THREE.BufferGeometry, look: BaseId) => THREE.Mesh;
  pick: (m: Matter, ids: BaseId[]) => BaseId;
  cover: (g: THREE.Group, roof: Matter, a: THREE.Vector3, b: THREE.Vector3, wide: number) => void;
}

/** Nombre de réserves visibles dans le grenier ou sur l'établi. */
export const SHOWN = 6;

/** Pose quelques réserves en vue, à leur taille ou un peu moins. */
function display(group: THREE.Group, items: Items, goods: readonly Matter[], spots: [number, number, number][], fit: number): void {
  goods.slice(0, spots.length).forEach((m, i) => {
    const o = items.mesh(m), size = new THREE.Box3().setFromObject(o).getSize(v(0, 0, 0));
    o.scale.multiplyScalar(Math.min(1, fit / Math.max(size.x, size.y, size.z)));
    o.position.set(...spots[i]);
    o.rotation.y = i * 1.7 + 0.4;
    group.add(o);
  });
}

export function steading(kit: Kit, matter: Matter, at: { x: number; z: number; yaw: number }, goods: readonly Matter[]): THREE.Group {
  const g = new THREE.Group(), { items, own, pick } = kit, stone = pick(matter, ['pierre', 'silex', 'cuivre']), wood: THREE.BufferGeometry[] = [];
  const add = (a: THREE.Vector3, b: THREE.Vector3, r: number) => wood.push(pole(a, b, r));
  /** Le même caillou, tourné et grossi, autant de fois qu'il faut. */
  const stones = (list: [x: number, y: number, z: number, size: number][]) => own(mergeGeometries(list.map(([x, y, z, k], i) => items.looks[stone].geo.clone().scale(k, k * 0.95, k).rotateY(i * 2.3).translate(x, y, z))), stone);
  const cord = (list: THREE.BufferGeometry[]) => own(mergeGeometries(list), pick(matter, ['liane', 'peau', 'toile']));
  const knot = (x: number, y: number, z: number, r: number, flat = false) => {
    const k = new THREE.TorusGeometry(r, 0.012, 5, 12);
    return mergeGeometries([-1, 0, 1].map((i) => k.clone().translate(0, 0, i * 0.02))).rotateX(flat ? Math.PI / 2 : 0).translate(x, y, z);
  };

  if (matter.plan === 'grenier') {
    const { w, d, floor, wall, ridge } = LOFT, cords: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      add(v(x * (w - 0.06), -0.6, z * (d - 0.05)), v(x * (w - 0.06), wall + 0.04, z * (d - 0.05)), 0.052);
      cords.push(knot(x * (w - 0.06), floor - 0.07, z * (d - 0.05), 0.062, true));
    }
    // Pierres plates en travers des pieds : les rongeurs n'y montent pas.
    g.add(own(mergeGeometries([-1, 1].flatMap((x) => [-1, 1].map((z) => new THREE.CylinderGeometry(0.17, 0.19, 0.045, 11).rotateY(x + z).translate(x * (w - 0.06), 0.66, z * (d - 0.05))))), stone));
    for (const z of [-1, 1]) {
      add(v(-w - 0.12, floor - 0.05, z * (d - 0.02)), v(w + 0.12, floor - 0.05, z * (d - 0.02)), 0.045);
      add(v(-w - 0.1, wall, z * d), v(w + 0.1, wall, z * d), 0.038);
      for (const x of [-1, 1]) add(v(x * (w + 0.02), wall - 0.03, z * (d + 0.12)), v(x * (w + 0.02), ridge, 0), 0.03);
    }
    add(v(-w - 0.2, ridge, 0), v(w + 0.2, ridge, 0), 0.04);
    const tall = wall - floor, panels = [
      lattice(w * 2, d * 2, 9, 9, 0.016).rotateX(-Math.PI / 2).translate(0, floor, d),
      lattice(w * 2, tall, 9, 8, 0.014).translate(0, floor, -d),
      lattice(w * 2, tall * 0.42, 9, 4, 0.014).translate(0, floor, d),
      ...[-1, 1].map((x) => lattice(d * 2, tall, 7, 8, 0.014).rotateY(Math.PI / 2).translate(x * w, floor, 0)),
    ];
    // L'échelle, calée contre le plancher.
    const foot = d + 0.52, rung = (t: number) => v(0, floor * t, foot + (d + 0.03 - foot) * t);
    for (const x of [-0.17, 0.17]) add(rung(-0.2).setX(x), rung(1.16).setX(x), 0.024);
    for (let i = 1; i < 5; i++) add(rung(i / 5).setX(-0.23), rung(i / 5).setX(0.23), 0.018);
    g.add(own(mergeGeometries([...wood, ...panels]), 'bois'), cord(cords));
    // Garni de paille sur trois côtés ; l'avant reste ouvert à hauteur de main.
    const lining = [new THREE.BoxGeometry(w * 1.92, tall, 0.02).translate(0, floor + tall / 2, -d + 0.05), ...[-1, 1].map((x) => new THREE.BoxGeometry(0.02, tall, d * 1.9).translate(x * (w - 0.05), floor + tall / 2, 0)), new THREE.BoxGeometry(w * 1.92, 0.02, d * 1.92).translate(0, floor + 0.03, 0)];
    g.add(own(mergeGeometries(lining), pick(matter, ['toile', 'peau', 'fougere', 'plume'])));
    const thatch = { ...matter, plan: 'toitepais' as PlanId };
    for (const z of [-1, 1]) kit.cover(g, thatch, v(0, ridge + 0.04, 0), v(0, wall - 0.14, z * (d + 0.34)), w * 2 + 0.5);
    display(g, items, goods, [[-0.44, floor + 0.05, 0.12], [0, floor + 0.05, 0.16], [0.44, floor + 0.05, 0.1], [-0.24, floor + 0.05, -0.26], [0.24, floor + 0.05, -0.26], [0.02, floor + 0.16, -0.05]], 0.34);
  } else if (matter.plan === 'atelier') {
    const { w, d, high } = BENCH, cords: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) {
      // Pieds écartés, entretoisés.
      for (const z of [-1, 1]) add(v(x * (w - 0.02), -0.4, z * (d + 0.1)), v(x * (w - 0.14), high, z * (d - 0.05)), 0.045);
      add(v(x * (w - 0.08), 0.3, -d - 0.03), v(x * (w - 0.08), 0.3, d + 0.03), 0.028);
      // Deux montants et une traverse, au fond, pour suspendre les liens.
      add(v(x * (w + 0.06), -0.5, -d - 0.16), v(x * (w + 0.03), 1.72, -d - 0.14), 0.042);
      cords.push(knot(x * (w + 0.04), 1.6, -d - 0.14, 0.05, true));
    }
    add(v(-w - 0.2, 1.62, -d - 0.14), v(w + 0.2, 1.6, -d - 0.14), 0.034);
    add(v(-w + 0.06, 0.3, 0), v(w - 0.06, 0.3, 0), 0.028);
    // Le plateau : la claie, et deux planches fendues par-dessus.
    const top = [lattice(w * 2, d * 2, 9, 10, 0.02).rotateX(-Math.PI / 2).translate(0, high, d), ...[-0.13, 0.13].map((z) => new THREE.BoxGeometry(w * 1.94, 0.045, 0.22, 12, 1, 3).translate(0, high + 0.05, z))];
    // Du bois en attente, dessous.
    for (let i = 0; i < 5; i++) add(v(-0.72 + i * 0.02, 0.36 + (i > 2 ? 0.09 : 0), -0.16 + (i % 3) * 0.13 + (i > 2 ? 0.06 : 0)), v(0.7 - i * 0.05, 0.36 + (i > 2 ? 0.09 : 0), -0.16 + (i % 3) * 0.13 + (i > 2 ? 0.06 : 0)), 0.042);
    g.add(own(mergeGeometries([...wood, ...top]), 'bois'));
    for (const [x, long] of [[-0.45, 0.42], [-0.34, 0.5], [0.3, 0.36]]) cords.push(new THREE.TorusGeometry(long / 4, 0.011, 5, 20).scale(0.55, 2, 1).translate(x, 1.61 - long / 2, -d - 0.12));
    g.add(cord(cords), stones([[0.56, high + 0.07, 0.02, 1.15], [0.35, high + 0.07, -0.17, 0.5]]));
    display(g, items, goods, [[-0.55, high + 0.075, 0.1], [-0.16, high + 0.075, 0.12], [0.18, high + 0.075, 0.14], [-0.38, high + 0.075, -0.18], [0.02, high + 0.075, -0.18]], 0.4);
    // Copeaux au pied.
    g.add(own(mergeGeometries(Array.from({ length: 26 }, (_, i) => {
      const a = i * 2.4, r = 0.28 + 0.5 * Math.sqrt(i / 26), x = Math.cos(a) * r * 1.3, z = d + 0.24 + Math.sin(a) * r * 0.6, c = Math.cos(at.yaw), n = Math.sin(at.yaw);
      return new THREE.BoxGeometry(0.05 + (i % 4) * 0.014, 0.004, 0.018).rotateZ(0.3 * Math.sin(i * 5)).rotateY(a * 3).translate(x, heightAt(at.x + x * c + z * n, at.z - x * n + z * c) - heightAt(at.x, at.z) + 0.012, z);
    })), 'bois'));
  } else if (matter.plan === 'puits') {
    const { r, high } = WELL;
    g.add(stones([0, 1, 2, 3].flatMap((row) => Array.from({ length: 11 }, (_, i): [number, number, number, number] => {
      const a = ((i + row * 0.5) / 11) * Math.PI * 2;
      return [Math.cos(a) * r, -0.06 + row * 0.155, Math.sin(a) * r, 1.32 - row * 0.05 + (i % 3) * 0.07];
    }))));
    // Le fond ne se voit pas : une gaine sombre, et l'eau noire qui renvoie le ciel.
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.06, r - 0.06, high - 0.06, 22, 1, true).translate(0, high / 2 - 0.03, 0), items.works.suie);
    const water = new THREE.Mesh(new THREE.CircleGeometry(r - 0.06, 22).rotateX(-Math.PI / 2).translate(0, 0.2, 0), items.looks.obsidienne.mat);
    shaft.userData.own = water.userData.own = true;
    g.add(shaft, water);
    for (const x of [-1, 1]) {
      add(v(x * (r + 0.17), -0.6, 0), v(x * (r + 0.13), 1.5, 0), 0.05);
      add(v(x * (r + 0.13), 1.36, 0), v(x * (r + 0.2), 1.62, x * 0.1), 0.026);
    }
    add(v(-r - 0.34, 1.44, 0), v(r + 0.34, 1.44, 0), 0.042);
    // La manivelle.
    add(v(r + 0.33, 1.44, 0), v(r + 0.33, 1.2, 0.1), 0.02);
    add(v(r + 0.3, 1.2, 0.1), v(r + 0.5, 1.2, 0.1), 0.018);
    g.add(own(mergeGeometries(wood), 'bois'));
    const turns = Array.from({ length: 7 }, (_, i) => new THREE.TorusGeometry(0.052, 0.012, 5, 12).rotateY(Math.PI / 2 + 0.08).translate(-0.09 + i * 0.026, 1.44, 0));
    g.add(cord([...turns, new THREE.CylinderGeometry(0.011, 0.011, 1.22, 5).translate(0.09, 0.83, 0.05)]));
  } else {
    // Ponton : des rondins en travers de deux longerons, sur des pieux plantés dans le fond.
    const { half, long } = JETTY, up = jettyLevel(at.x, at.z) - heightAt(at.x, at.z), cords: THREE.BufferGeometry[] = [], c = Math.cos(at.yaw), n = Math.sin(at.yaw);
    for (const x of [-1, 1]) {
      add(v(x * (half - 0.14), up - 0.1, -0.25), v(x * (half - 0.14), up - 0.1, long + 0.05), 0.055);
      for (const [i, z] of [0.5, 2.5, 4.5, long - 0.12].entries()) {
        const X = x * (half + 0.045), bed = heightAt(at.x + X * c + z * n, at.z - X * n + z * c) - heightAt(at.x, at.z), tall = i % 2 ? 0.42 : 0.12;
        add(v(X, bed - 0.7, z), v(X + x * 0.02, up + tall, z), 0.06);
        cords.push(knot(X, up - 0.06, z, 0.072, true));
      }
    }
    // La rampe : les mêmes rondins, du sable au tablier.
    const foot = heightAt(at.x - n * JETTY.ramp, at.z - c * JETTY.ramp) - heightAt(at.x, at.z);
    for (const x of [-0.42, 0.42]) add(v(x, foot - 0.16, -JETTY.ramp - 0.1), v(x, up - 0.1, 0), 0.045);
    for (let i = 0; i < 13; i++) {
      const t = i / 13;
      wood.push(pole(v(-0.6 + 0.03 * Math.sin(i * 4), foot + (up - foot) * t - 0.035, -JETTY.ramp * (1 - t)), v(0.6 + 0.03 * Math.sin(i * 6), foot + (up - foot) * t - 0.035, -JETTY.ramp * (1 - t)), 0.04));
    }
    const count = Math.round((long + 0.2) / 0.098);
    for (let i = 0; i < count; i++) {
      const z = -0.16 + i * 0.098, r = 0.043 + 0.006 * Math.sin(i * 7.3), skew = 0.012 * Math.sin(i * 3.1), jut = 0.04 * Math.sin(i * 5.7);
      wood.push(pole(v(-half - 0.02 + jut, up - r, z + skew), v(half + 0.02 + jut, up - r, z - skew), r));
    }
    g.add(own(mergeGeometries(wood), 'bois'), cord(cords));
  }
  return g;
}

/** Ce qui arrête un corps, dans le repère de l'ouvrage ; un ponton ne barre rien. */
export function steadingSolids(plan: PlanId | undefined): Solid[] {
  if (plan === 'grenier') {
    const { w, d, floor, wall, ridge } = LOFT;
    return [
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => rod([x * (w - 0.06), -0.5, z * (d - 0.05)], [x * (w - 0.06), floor, z * (d - 0.05)], 0.06))),
      board([0, floor - 0.05, 0], [0, wall, 0], [1, 0, 0], w * 2 + 0.1, d * 2 + 0.06),
      ...[-1, 1].map((z) => board([0, ridge + 0.05, 0], [0, wall - 0.14, z * (d + 0.34)], [1, 0, 0], w * 2 + 0.5, 0.12)),
      board([0, 0, d + 0.52], [0, floor * 1.16, d], [1, 0, 0], 0.4, 0.05),
    ];
  }
  if (plan === 'atelier') return [board([0, 0, 0], [0, BENCH.high + 0.07, 0], [1, 0, 0], BENCH.w * 2 + 0.1, BENCH.d * 2 + 0.12), ...[-1, 1].map((x) => rod([x * (BENCH.w + 0.05), -0.5, -BENCH.d - 0.15], [x * (BENCH.w + 0.03), 1.7, -BENCH.d - 0.14], 0.045))];
  if (plan === 'puits') return [rod([0, -0.1, 0], [0, 0.02, 0], WELL.r + 0.1), ...[-1, 1].map((x) => rod([x * (WELL.r + 0.17), -0.5, 0], [x * (WELL.r + 0.14), 1.6, 0], 0.055))];
  return [];
}
/** Sol pris par chaque ouvrage : ni herbe, ni galets. */
export const STEADS: Partial<Record<PlanId, number>> = { grenier: 1.15, atelier: 1.2, puits: 1.05, ponton: 0.7 };

/** Pied de la rampe d'un ponton. */
const rampFoot = (s: { x: number; z: number; yaw: number }): number => heightAt(s.x - Math.sin(s.yaw) * JETTY.ramp, s.z - Math.cos(s.yaw) * JETTY.ramp);
/** Hauteur des planches à `b` mètres du bord, le long du ponton. */
export function plankAt(s: { x: number; z: number; yaw: number }, b: number): number {
  const top = jettyLevel(s.x, s.z);
  return b >= 0 ? top : top + ((rampFoot(s) - top) * -b) / JETTY.ramp;
}

/** Tablier et rampe pour le contrôleur du joueur : deux planches, jamais dessinées. */
export function jettyDeck(s: { x: number; z: number; yaw: number }): THREE.Mesh {
  const thick = 0.24, drop = rampFoot(s) - 0.05 - jettyLevel(s.x, s.z), slope = JETTY.ramp + 0.15;
  const ramp = new THREE.BoxGeometry(JETTY.half * 2, thick, slope).translate(0, -thick / 2, -slope / 2), p = ramp.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (drop * -p.getZ(i)) / slope);
  const m = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(JETTY.half * 2, thick, JETTY.long + 0.05).translate(0, -thick / 2, JETTY.long / 2), ramp]));
  m.position.set(s.x, jettyLevel(s.x, s.z), s.z);
  m.rotation.y = s.yaw;
  return m;
}
