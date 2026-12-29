import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId } from '../craft/matter';
import type { Boat } from '../survival/neighbours';
import { CAGE, LANTERN, SHADE } from './finds';
import type { Port } from './ferry';
import { HULLS, hull, lid, rig } from './hulls';
import { lattice } from './items';
import { board, rod, type Solid } from './solids';
import type { Kit } from './steading';
import { heightAt } from './terrain';
import { seaAt } from './tide';

/**
 * Le port du village : un quai large au bord de l'eau, une jetée qui s'avance, deux places le long d'elle.
 * À droite en regardant le large, le bateau du passeur ; à gauche, qui vient. Repère : l'origine au bord de l'eau, z vers le large.
 * Ce qu'il demande et ce qu'il change : `survival/works.ts` et `village.ts`.
 */
export interface Quay { x: number; z: number; yaw: number }
type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Demi-largeur du quai et sa profondeur, demi-largeur de la jetée et son bout, hauteur du tablier, rampe. */
export const QUAY = { half: 2.7, deep: 2.6, pier: 0.85, long: 11.4, high: 0.55, ramp: 2.4, slip: 1.5, berth: 7.2 };
/** Places où une coque se range : de part et d'autre de la jetée. */
const BERTH = { from: 3.2, wide: 3.1 };

export const quayLevel = (q: Quay): number => Math.max(QUAY.high, heightAt(q.x, q.z) + 0.06);
/** Un point du monde dans le repère du quai, et retour. */
export function toQuay(q: Quay, x: number, z: number): [number, number] {
  const dx = x - q.x, dz = z - q.z, c = Math.cos(q.yaw), n = Math.sin(q.yaw);
  return [dx * c - dz * n, dx * n + dz * c];
}
export function fromQuay(q: Quay, a: number, b: number): [number, number] {
  const c = Math.cos(q.yaw), n = Math.sin(q.yaw);
  return [q.x + a * c + b * n, q.z - a * n + b * c];
}
const footOf = (q: Quay): number => heightAt(...fromQuay(q, 0, -QUAY.ramp));

/** Hauteur des planches, ou null à côté. `margin` : combien il faut en être dedans (négatif : dehors). */
export function quayAt(q: Quay, x: number, z: number, margin = 0): number | null {
  if (Math.abs(x - q.x) > 16 || Math.abs(z - q.z) > 16) return null;
  const [a, b] = toQuay(q, x, z), side = Math.abs(a), top = quayLevel(q);
  if (b < 0) return b > -QUAY.ramp && side < QUAY.slip - margin ? top + ((footOf(q) - top) * -b) / QUAY.ramp : null;
  return (side < QUAY.half - margin && b < QUAY.deep - margin) || (side < QUAY.pier - margin && b < QUAY.long - margin) ? top : null;
}
/** Juste devant la rampe : le sable y est parfois mouillé, on y passe quand même. */
export function quayFoot(q: Quay, x: number, z: number): boolean {
  const [a, b] = toQuay(q, x, z);
  return Math.abs(a) < QUAY.slip - 0.1 && b <= -QUAY.ramp && b > -QUAY.ramp - 1.7;
}
/** Où poser le pied depuis une coque rangée là, et où elle se tient ; null si elle est trop loin. */
export function quaySide(q: Quay, x: number, z: number, reach: number): [number, number] | null {
  const [a, b] = toQuay(q, x, z), pb = Math.max(0.4, Math.min(QUAY.long - 0.35, b)), wide = (pb < QUAY.deep ? QUAY.half : QUAY.pier) - 0.35, pa = Math.max(-wide, Math.min(wide, a));
  return Math.hypot(a - pa, b - pb) < reach ? fromQuay(q, pa, pb) : null;
}
/** La place du passeur, prise ou non. */
export function quayTaken(q: Quay, x: number, z: number, margin = 0): boolean {
  const [a, b] = toQuay(q, x, z);
  return a < -QUAY.pier && a > -QUAY.pier - BERTH.wide - margin && b > BERTH.from - margin && b < QUAY.long + margin;
}
/** La place libre, pour une voile qui vient : elle longe la jetée et l'on descend sur les planches. */
export function quayPort(q: Quay): Port {
  const [x, z] = fromQuay(q, QUAY.pier + 0.22, QUAY.berth), [ax, az] = fromQuay(q, 0.3, QUAY.berth - 0.9), c = Math.cos(q.yaw), n = Math.sin(q.yaw);
  return { x, z, dx: n, dz: c, ax, az, berth: [c, -n] };
}

/** Un quai tiendrait-il là : un bord sans marche, assez d'eau le long de la jetée, rien dessous ? */
export function quayFits(q: Quay, free: (x: number, z: number) => boolean): boolean {
  const top = quayLevel(q), h = (a: number, b: number) => heightAt(...fromQuay(q, a, b));
  if (h(0, 0) > 0.5 || h(0, -QUAY.ramp) > top + 0.35 || h(0, -QUAY.ramp - 1.5) < 0.37 || h(0, -QUAY.ramp - 1.5) > 1.7) return false;
  for (let b = 0; b <= QUAY.deep; b += QUAY.deep / 3) for (const a of [-1, -0.5, 0, 0.5, 1]) if (h(a * QUAY.half, b) > top - 0.05 || !free(...fromQuay(q, a * QUAY.half, b))) return false;
  for (let b = -QUAY.ramp - 1.5; b < 0; b += 0.6) for (const a of [-1, 0, 1]) if (!free(...fromQuay(q, a * QUAY.slip, b))) return false;
  for (let b = 3.6; b < QUAY.long + 4; b += 1.3) for (const a of [-3.4, -1.7, 0, 1.7, 3.4]) if (h(a, b) > -0.3 || !free(...fromQuay(q, a, b))) return false;
  return true;
}
/** Le quai qui irait à un bord d'eau trouvé par `harbour()`, ou null. Il avance ou recule un peu pour bien tomber. */
export function quayOn(p: Pick<Port, 'x' | 'z' | 'dx' | 'dz'>, free: (x: number, z: number) => boolean): Quay | null {
  for (const back of [0.8, 1.4, 0.2, 2, 2.8, -0.5]) {
    const q = { x: p.x - p.dx * back, z: p.z - p.dz * back, yaw: Math.atan2(p.dx, p.dz) };
    if (quayFits(q, free)) return q;
  }
  return null;
}

/** Planches pour le contrôleur du joueur, jamais dessinées. */
export function quayDeck(q: Quay): THREE.Mesh {
  const thick = 0.24, { half, deep, pier, long, slip } = QUAY, slope = QUAY.ramp + 0.2, top = quayLevel(q), drop = footOf(q) - 0.05 - top;
  const ramp = new THREE.BoxGeometry(slip * 2, thick, slope).translate(0, -thick / 2, -slope / 2), p = ramp.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (drop * -p.getZ(i)) / slope);
  const m = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(half * 2, thick, deep).translate(0, -thick / 2, deep / 2), new THREE.BoxGeometry(pier * 2, thick, long - deep + 0.1).translate(0, -thick / 2, (long + deep) / 2 - 0.05), ramp]));
  m.position.set(q.x, top, q.z);
  m.rotation.y = q.yaw;
  return m;
}

/** Ce que prête le dessin des grands ouvrages. */
export interface Hand {
  soil: (x: number, z: number) => number;
  add: (look: BaseId, ...g: G[]) => void;
  pole: (a: THREE.Vector3, b: THREE.Vector3, r: number) => void;
  rock: (x: number, y: number, z: number, size: number) => void;
  knot: (x: number, y: number, z: number, r: number) => void;
}
const CRANE = { x: -2.1, z: 1.75, high: 2.9 }, POST = { x: 0.62, z: QUAY.long - 0.35, high: 2.35 };
/** Bouts d'amarrage : le long de la jetée, des deux côtés. */
const BITTS: [number, number][] = [[-0.7, 4.9], [0.7, 4.9], [-0.7, 9.4], [0.7, 9.4], [2.35, 2.25]];
const CRATES: [number, number, number][] = [[1.75, 0.55, 0.62], [2.2, 1.25, 0.5], [1.8, 0.5, 0.42]];

/** Une assise du port. `up` : hauteur du tablier au-dessus du sol de l'origine. */
export function quayStage(d: Hand, stage: number, up: number): void {
  const { half, deep, pier, long, ramp, slip } = QUAY, piles: [number, number][] = [...[-half + 0.12, -0.95, 0.95, half - 0.12].flatMap((x): [number, number][] => [[x, 0.15], [x, deep - 0.12]]), ...[4.6, 6.7, 8.8, long - 0.15].flatMap((z): [number, number][] => [[-pier - 0.05, z], [pier + 0.05, z]])];
  if (stage === 0) {
    piles.forEach(([x, z], i) => {
      const tall = z > deep ? up + (i % 4 < 2 ? 0.5 : 0.2) : up - 0.1;
      d.pole(v(x, d.soil(x, z) - 0.8, z), v(x + 0.015 * Math.sin(i * 5), tall, z), 0.088);
    });
    // Des pierres au pied du quai : la vague s'y use au lieu d'user le bois.
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1, z = -0.2 + (Math.floor(i / 2) / 12) * (deep + 0.2), x = side * (half + 0.1 + 0.16 * Math.sin(i * 2.7));
      d.rock(x, d.soil(x, z) + 0.06, z, 2.7 - (i % 3) * 0.4);
    }
  }
  const plank = (x: number, z: number, wide: number, deepness: number, i: number) => {
    const g = new THREE.BoxGeometry(wide, 0.055, deepness, 6, 1, 1);
    // Aucune n'est tout à fait droite ni tout à fait à plat.
    d.add('bois', g.rotateY(0.008 * Math.sin(i * 3.1)).rotateZ(0.004 * Math.sin(i * 7.3)).translate(x, up - 0.03 + 0.006 * Math.sin(i * 5.9), z));
  };
  if (stage === 1) {
    for (const x of [-half + 0.12, -0.95, 0.95, half - 0.12]) d.pole(v(x, up - 0.13, -0.1), v(x, up - 0.13, deep + 0.05), 0.07);
    for (const x of [-pier + 0.1, pier - 0.1]) d.pole(v(x, up - 0.13, deep - 0.3), v(x, up - 0.13, long + 0.05), 0.07);
    piles.forEach(([x, z]) => d.knot(x, up - 0.14, z, 0.098));
    const n = Math.round(deep / 0.215);
    for (let i = 0; i < n; i++) {
      const z = (i + 0.5) * (deep / n), cut = i % 2 ? 0.7 : -0.5;
      plank((cut - half) / 2, z, cut + half - 0.012, 0.2, i);
      plank((cut + half) / 2, z, half - cut - 0.012, 0.2, i + 40);
    }
    const m = Math.round((long - deep) / 0.215);
    for (let i = 0; i < m; i++) plank(0.02 * Math.sin(i * 4.7), deep + (i + 0.5) * ((long - deep) / m), pier * 2 + 0.05, 0.2, i + 90);
    const foot = d.soil(0, -ramp), tilt = Math.atan2(up - foot, ramp), r = Math.round(ramp / 0.23);
    for (const x of [-slip + 0.2, 0, slip - 0.2]) d.pole(v(x, foot - 0.2, -ramp - 0.15), v(x, up - 0.13, 0.05), 0.06);
    for (let i = 0; i < r; i++) {
      const t = (i + 0.5) / r;
      d.add('bois', new THREE.BoxGeometry(slip * 2 + 0.05 * Math.sin(i * 3), 0.055, 0.21).rotateX(-tilt).translate(0, foot + (up - foot) * t - 0.03, -ramp * (1 - t)));
    }
  }
  if (stage === 2) {
    for (const [x, z] of BITTS) {
      d.add('bois', new THREE.CylinderGeometry(0.085, 0.105, 0.42, 12).translate(x, up + 0.2, z), new THREE.CylinderGeometry(0.13, 0.13, 0.07, 12).translate(x, up + 0.42, z));
      for (const k of [0, 1, 2]) d.add('liane', new THREE.TorusGeometry(0.105, 0.017, 5, 14).rotateX(Math.PI / 2 + 0.06 * (k - 1)).translate(x, up + 0.12 + k * 0.032, z));
    }
    // Des tresses pendues au flanc : les coques s'y frottent sans se blesser.
    for (const s of [-1, 1]) for (const z of [5.7, 7.7]) d.add('liane', new THREE.TorusGeometry(0.17, 0.062, 8, 18).rotateY(Math.PI / 2).translate(s * (pier + 0.09), up - 0.2, z), new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5).translate(s * (pier + 0.07), up + 0.02, z));
    // Un cordage lové, et l'échelle au bout pour qui tombe à l'eau.
    for (let i = 0; i < 9; i++) d.add('liane', new THREE.TorusGeometry(0.3 - (i % 5) * 0.045, 0.02, 5, 20).rotateX(Math.PI / 2).translate(-0.35, up + 0.02 + Math.floor(i / 5) * 0.035, 10.4));
    for (const x of [-0.45, -0.08]) d.pole(v(x, up - 1.5, long + 0.09), v(x, up + 0.35, long + 0.07), 0.03);
    for (let i = 0; i < 5; i++) d.pole(v(-0.5, up - 1.3 + i * 0.3, long + 0.09), v(-0.03, up - 1.3 + i * 0.3, long + 0.09), 0.022);
  }
  if (stage === 3) {
    // La grue : un mât, un bras, et le filet qui attend sa charge.
    const { x, z, high } = CRANE, tip = v(x - 0.25, up + high + 0.25, z + 1.75);
    d.pole(v(x, up - 0.1, z), v(x, up + high, z), 0.085);
    d.pole(v(x, up + 1.1, z + 0.03), tip, 0.055);
    for (const s of [-1, 1]) d.pole(v(x + s * 0.55, up, z - 0.35), v(x, up + 0.95, z), 0.045);
    d.knot(x, up + 1.12, z, 0.1);
    d.add('liane', new THREE.TubeGeometry(new THREE.LineCurve3(v(x, up + high - 0.05, z), tip), 4, 0.013, 5), new THREE.TubeGeometry(new THREE.LineCurve3(tip, tip.clone().setY(up + 1.25)), 4, 0.011, 5), new THREE.TubeGeometry(new THREE.LineCurve3(v(x, up + high - 0.05, z), v(x - 0.35, up, z - 0.8)), 4, 0.011, 5));
    // Un ballot dans son filet, pendu au bout.
    d.add('toile', new THREE.SphereGeometry(0.29, 16, 11).scale(1, 0.86, 1).translate(tip.x, up + 0.95, tip.z));
    for (let k = 0; k < 4; k++) d.add('liane', new THREE.TorusGeometry(0.296, 0.011, 5, 26).scale(1, 0.88, 1).rotateY((k * Math.PI) / 4).translate(tip.x, up + 0.95, tip.z));
    d.add('liane', new THREE.TorusGeometry(0.3, 0.011, 5, 26).rotateX(Math.PI / 2).translate(tip.x, up + 0.95, tip.z));
    // Caisses, ballots et nasses en attente.
    for (const [i, [cx, cz, s]] of CRATES.entries()) {
      const y = up + (i === 2 ? CRATES[0][2] : 0) + s / 2;
      d.add('bois', new THREE.BoxGeometry(s, s, s).rotateY(0.2 * i - 0.1).translate(cx, y, cz));
      for (const k of [-1, 1]) d.add('bois', new THREE.BoxGeometry(s + 0.05, 0.06, s + 0.05).rotateY(0.2 * i - 0.1).translate(cx, y + k * s * 0.34, cz));
    }
    for (const [i, k] of [0, 1, 2].entries()) d.add('toile', new THREE.SphereGeometry(0.24, 14, 9).scale(1.25, 0.72, 0.95).rotateY(k * 1.3).translate(-0.9 + (i % 2) * 0.5, up + 0.16 + (i === 2 ? 0.26 : 0), 0.4 + i * 0.07));
    // Un filet mis à sécher entre deux perches.
    for (const px of [0.35, half - 0.1]) d.pole(v(px, up - 0.1, deep - 0.1), v(px, up + 1.55, deep - 0.1), 0.035);
    d.pole(v(0.25, up + 1.5, deep - 0.1), v(half, up + 1.5, deep - 0.1), 0.026);
    d.add('liane', lattice(half - 0.6, 1.05, 11, 7, 0.007).translate((half + 0.25) / 2, up + 0.44, deep - 0.08));
    // La lampe du bout.
    d.pole(v(POST.x, up - 0.3, POST.z), v(POST.x, up + POST.high, POST.z), 0.06);
    d.pole(v(POST.x, up + POST.high - 0.12, POST.z), v(POST.x - 0.62, up + POST.high - 0.04, POST.z), 0.032);
    d.pole(v(POST.x, up + POST.high - 0.55, POST.z), v(POST.x - 0.36, up + POST.high - 0.08, POST.z), 0.024);
    const cage = LANTERN.clone().translate(-CAGE.from, -0.03, 0).rotateZ(-Math.PI / 2).scale(1.35, 1.1, 1.35).translate(POST.x - 0.55, up + POST.high - 0.28, POST.z);
    d.add('bois', cage);
  }
}
/** Le verre de la lampe, qui luit la nuit : une matière à lui. */
export function quayGlass(kit: Kit, up: number): THREE.Mesh {
  const m = new THREE.Mesh(SHADE.clone().translate(-CAGE.from, -0.03, 0).rotateZ(-Math.PI / 2).scale(1.35, 1.1, 1.35).translate(POST.x - 0.55, up + POST.high - 0.28, POST.z), kit.items.works.veille);
  m.userData.own = true;
  return m;
}
export const quayLamp = (q: Quay): THREE.Vector3 => {
  const [x, z] = fromQuay(q, POST.x - 0.55, POST.z);
  return v(x, quayLevel(q) + POST.high - 0.45, z);
};

/** Ce qui arrête un corps sur les planches ; `up` comme ci-dessus. Les gens du village savent passer. */
export function quayHard(stages: number, up: number): Solid[] {
  const out: Solid[] = [], post = (x: number, z: number, low: number, high: number, r: number) => out.push(rod([x, low, z], [x, high, z], r));
  if (stages > 2) for (const [x, z] of BITTS) post(x, z, up, up + 0.45, 0.12);
  if (stages > 3) {
    post(CRANE.x, CRANE.z, up, up + CRANE.high, 0.1);
    post(POST.x, POST.z, up, up + POST.high, 0.08);
    for (const [i, [x, z, s]] of CRATES.entries()) if (i < 2) out.push(board([x, up, z], [x, up + s, z], [1, 0, 0], s, s));
    out.push(board([(QUAY.half + 0.25) / 2, up, QUAY.deep - 0.1], [(QUAY.half + 0.25) / 2, up + 1.5, QUAY.deep - 0.1], [1, 0, 0], QUAY.half - 0.4, 0.05));
  }
  return out;
}

/** La coque du passeur, toile ferlée, à sa place le long de la jetée. */
export class Mooring {
  readonly group = new THREE.Group();
  private clock = 0;
  constructor(kit: Kit, private readonly q: Quay, readonly boat: Boat) {
    const own = (g: G, look: BaseId) => kit.own(g, look), { group: g } = this, l = HULLS[boat], r = rig(boat, 0, own, 'toile');
    // La toile roulée sur son espar : ici, personne ne part.
    const box = new THREE.Box3().setFromObject(r.cloth), low = boat === 'voilier' ? 2.12 : 1.1;
    r.cloth.geometry.dispose();
    r.group.remove(r.cloth);
    const roll = boat === 'voilier' ? new THREE.CapsuleGeometry(0.085, box.max.z - box.min.z - 0.5, 5, 10).rotateX(Math.PI / 2).translate(0, low + 0.06, (box.max.z + box.min.z) / 2 - 0.1) : null;
    g.add(hull(boat, own, 'bois', 'bois'), lid(boat), r.group);
    if (roll) g.add(own(roll, 'toile'));
    const [x, z] = fromQuay(q, -(QUAY.pier + 0.3 + l.twin + l.half), QUAY.berth - 0.2);
    g.position.set(x, 0, z);
    g.rotation.y = q.yaw + Math.PI;
    // Deux amarres, molles, jusqu'aux bouts de la jetée.
    const up = quayLevel(q), far = l.twin + l.half + 0.3 + QUAY.pier - 0.7;
    for (const [end, b] of [[-1, 9.4], [1, 4.9]]) {
      const a = v(-l.half * 0.4 - l.twin, l.rim + 0.12, end * l.long * 0.72), c = v(-far, up - seaAt(x, z) - 0.05, -(b - QUAY.berth + 0.2));
      g.add(own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().lerp(c, 0.5).add(v(0, -0.22, 0)), c]), 12, 0.017, 5), 'liane'));
    }
    const dry = g.children[1];
    g.traverse((o) => {
      if (!(o as THREE.Mesh).geometry) return;
      o.userData.own = true;
      if (o !== dry) o.castShadow = o.receiveShadow = true;
    });
    this.update(0);
  }
  update(dt: number): void {
    const { group: g } = this, t = (this.clock += dt);
    g.position.y = seaAt(g.position.x, g.position.z) + 0.16 + 0.045 * Math.sin(t * 0.8);
    g.rotation.set(0.018 * Math.sin(t * 0.62 + 1), this.q.yaw + Math.PI, 0.035 * Math.sin(t * 0.71));
  }
  /** Son flanc, pour qu'on ne marche pas dedans ; repère du quai. */
  hard(up: number): Solid {
    const l = HULLS[this.boat], w = l.twin + l.half, x = -(QUAY.pier + 0.3 + w);
    return board([x, up - 0.5, QUAY.berth - 0.2], [x, up + 0.7, QUAY.berth - 0.2], [1, 0, 0], w * 2, l.long * 1.8);
  }
}
