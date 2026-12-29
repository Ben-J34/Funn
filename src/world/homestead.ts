import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Matter } from '../craft/matter';
import type { PlanId } from '../craft/plans';
import { HEAD, PIPE } from '../survival/water';
import { CAGE, LANTERN, SHADE } from './finds';
import { board, rod, type Solid } from './solids';
import { pole, type Kit } from './steading';
import { runnel } from './spring';
import { heightAt } from './terrain';
import { seaAt } from './tide';
import { lattice } from './items';

/**
 * Les ouvrages qui font vivre : citerne, roue à eau, conduites, enclos, lampe de chemin. Tout est calculé, dans les matières déjà là.
 * L'avant (z local) regarde celui qui bâtit ; une conduite, elle, coule vers son avant.
 */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Citerne : demi-côté du cadre, hauteur du bord et du fond. */
const TANK = { w: 0.72, rim: 1.24, floor: 0.5 };
/** Roue : rayon, écart des deux flasques, et place de son moyeu devant les appuis. */
const WHEEL = { r: 1.55, half: 0.24, spokes: 8 };
/** Enclos : rayon de la clôture, hauteur, et place de l'auge. */
export const PEN = { r: 2.35, high: 0.86, panels: 11, trough: [0, 1.35] as [number, number] };
const LAMP = { high: 2.25, out: 0.42 };

const channel = (() => {
  const s = new THREE.Shape(), out = 0.095, inn = 0.074;
  s.absarc(0, 0, out, Math.PI, Math.PI * 2, false);
  s.lineTo(inn, 0);
  s.absarc(0, 0, inn, Math.PI * 2, Math.PI, true);
  s.closePath();
  return s;
})();
/** Une gouttière : une canne fendue, de `a` à `b`. */
function gutter(a: THREE.Vector3, b: THREE.Vector3): THREE.BufferGeometry {
  const along = b.clone().sub(a), long = along.length();
  const g = new THREE.ExtrudeGeometry(channel, { depth: long, bevelEnabled: false, curveSegments: 7, steps: 4 });
  return g.applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(b, a, v(0, 1, 0)))).translate(a.x, a.y, a.z);
}
/** Le filet d'eau qui y court. */
const stream = (a: THREE.Vector3, b: THREE.Vector3): THREE.BufferGeometry => runnel([a, a.clone().lerp(b, 0.5), b], () => 0.124, -0.036);
const knot = (x: number, y: number, z: number, r: number, flat = true) => mergeGeometries([-1, 0, 1].map((i) => new THREE.TorusGeometry(r, 0.011, 5, 12).translate(0, 0, i * 0.019))).rotateX(flat ? Math.PI / 2 : 0).translate(x, y, z);

/** Dessine un ouvrage. `full` : de l'eau dans la citerne ou la conduite, de quoi manger dans l'auge. `turning` reçoit ce qui tourne. */
export function homestead(kit: Kit, matter: Matter, at: { x: number; z: number; yaw: number; flow?: [number, number] }, full: boolean, turning: (o: THREE.Object3D) => void): THREE.Group {
  const g = new THREE.Group(), { items, own, pick } = kit, wood: THREE.BufferGeometry[] = [], cords: THREE.BufferGeometry[] = [];
  const add = (a: THREE.Vector3, b: THREE.Vector3, r: number) => wood.push(pole(a, b, r));
  const base = heightAt(at.x, at.z), c = Math.cos(at.yaw), n = Math.sin(at.yaw);
  /** Sol sous un point local, dans le repère de l'ouvrage. */
  const soil = (x: number, z: number) => heightAt(at.x + x * c + z * n, at.z - x * n + z * c) - base;
  const bark = pick(matter, ['bois', 'bambou', 'os']), cord = pick(matter, ['liane', 'peau', 'toile']);
  const raw = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.userData.own = true;
    return m;
  };
  const wet = items.works.onde;

  if (matter.plan === 'citerne') {
    const { w, rim, floor } = TANK;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      add(v(x * (w + 0.1), soil(x * w, z * w) - 0.5, z * (w + 0.1)), v(x * w, rim + 0.16, z * w), 0.05);
      cords.push(knot(x * (w + 0.005), rim - 0.02, z * (w + 0.005), 0.062));
    }
    for (const s of [-1, 1]) {
      add(v(-w - 0.16, rim, s * w), v(w + 0.16, rim, s * w), 0.04);
      add(v(s * w, rim + 0.02, -w - 0.16), v(s * w, rim + 0.02, w + 0.16), 0.04);
      add(v(s * (w + 0.06), 0.2, -w), v(s * (w + 0.03), rim - 0.12, w), 0.026);
    }
    // La nappe pend entre les perches, ses bords rabattus.
    const cloth = new THREE.PlaneGeometry(w * 2 + 0.24, w * 2 + 0.24, 26, 26).rotateX(-Math.PI / 2), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)) / w, deep = Math.max(0, 1 - (x / w) ** 2) ** 0.62 * Math.max(0, 1 - (z / w) ** 2) ** 0.62;
      p.setY(i, e > 1 ? rim + 0.045 - (e - 1) * 1.5 : rim + 0.045 - (rim - floor) * deep + 0.012 * Math.sin(x * 21 + z * 13) * (1 - deep));
    }
    cloth.computeVertexNormals();
    g.add(own(cloth, pick(matter, ['toile', 'peau', 'fougere', 'plume'])));
    // De la poix sur les coutures.
    g.add(own(mergeGeometries([-0.25, 0.27].map((x) => {
      const s = new THREE.PlaneGeometry(0.045, w * 1.8, 1, 18).rotateX(-Math.PI / 2), q = s.attributes.position;
      for (let i = 0; i < q.count; i++) q.setY(i, rim + 0.053 - (rim - floor) * Math.max(0, 1 - ((q.getX(i) + x) / w) ** 2) ** 0.62 * Math.max(0, 1 - (q.getZ(i) / w) ** 2) ** 0.62);
      s.computeVertexNormals();
      return s.translate(x, 0, 0);
    })), pick(matter, ['resine', 'graisse'])));
    if (full) {
      const y = HEAD.citerne, k = 1 - ((y - rim) / (floor - rim)) ** 1.6, s = w * Math.sqrt(k) * 0.99;
      g.add(raw(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(s, 1, s).translate(0, y, 0), wet));
    }
  } else if (matter.plan === 'roue') {
    const level = seaAt(at.x, at.z) - base, axle = level + WHEEL.r - 0.22, { r, half, spokes } = WHEEL, top = level + HEAD.roue;
    // Deux chevalets portent l'axe, un autre la rigole du haut.
    for (const z of [-half - 0.2, half + 0.2]) {
      for (const x of [-1, 1]) add(v(x * 0.62, Math.min(soil(x * 0.62, z), level) - 0.5, z), v(-x * 0.05, axle + 0.1, z), 0.055);
      add(v(-0.4, axle - 0.75, z), v(0.4, axle - 0.75, z), 0.034);
      cords.push(knot(0, axle + 0.02, z, 0.09, false));
    }
    for (const x of [-0.95, 0.95]) add(v(x, Math.min(soil(x, half + 0.36), level) - 0.5, half + 0.36), v(x * 0.9, top - 0.06, half + 0.32), 0.045);
    add(v(-1, top - 0.14, half + 0.33), v(1, top - 0.14, half + 0.33), 0.036);
    g.add(own(gutter(v(0.75, top + 0.03, half + 0.2), v(-0.75, top - 0.01, half + 0.2)), pick(matter, ['bambou', 'bois'])));
    g.add(own(gutter(v(0, top, half + 0.16), v(0, top - 0.03, half + 1)), pick(matter, ['bambou', 'bois'])));
    g.add(raw(stream(v(0, top, half + 0.16), v(0, top - 0.03, half + 1)), wet));
    const wheel = new THREE.Group(), parts: THREE.BufferGeometry[] = [], ties: THREE.BufferGeometry[] = [];
    for (const z of [-half, half]) {
      for (const [k, thick] of [[1, 0.034], [0.6, 0.022]]) parts.push(new THREE.TorusGeometry(r * k, thick, 6, 44).translate(0, 0, z));
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2;
        parts.push(pole(v(Math.cos(a) * 0.04, Math.sin(a) * 0.04, z), v(Math.cos(a) * r, Math.sin(a) * r, z), 0.026));
        ties.push(knot(0, 0, 0, 0.04, false).rotateZ(a).translate(Math.cos(a) * r, Math.sin(a) * r, z));
      }
    }
    // Les godets : des pans de claie, un sur deux portant l'eau.
    for (let i = 0; i < spokes * 2; i++) {
      const a = (i / (spokes * 2)) * Math.PI * 2;
      parts.push(lattice(half * 2 + 0.08, 0.34, 4, 5, 0.012).rotateX(0).translate(0, -0.17, 0).rotateY(Math.PI / 2).rotateZ(a + 0.35 - Math.PI / 2).translate(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    parts.push(new THREE.CylinderGeometry(0.06, 0.066, half * 2 + 0.72, 10).rotateX(Math.PI / 2));
    wheel.add(own(mergeGeometries(parts.map((q) => q.index ? q.toNonIndexed() : q)), 'bois'), own(mergeGeometries(ties), cord));
    wheel.position.y = axle;
    turning(wheel);
    g.add(wheel);
  } else if (matter.plan === 'conduite') {
    const [from, to] = at.flow ?? [base + 1, base + 0.9], h = PIPE.long / 2, a = v(0, from - base, -h - 0.05), b = v(0, to - base, h + 0.09), mid = a.clone().lerp(b, 0.5);
    g.add(own(mergeGeometries([gutter(a, mid.clone().setZ(mid.z + 0.07)), gutter(mid.clone().setY(mid.y - 0.012), b)]), pick(matter, ['bambou', 'bois'])));
    if (full) g.add(raw(stream(a, b), wet));
    for (const k of [0.12, 0.5, 0.88]) {
      const q = a.clone().lerp(b, k), foot = soil(0, q.z);
      if (q.y - foot < 0.16) continue;
      // Une fourche : le fût, et deux branches où la canne se loge.
      add(v(0.02, foot - 0.4, q.z), v(0, q.y - 0.16, q.z), 0.03);
      for (const x of [-1, 1]) add(v(0, q.y - 0.18, q.z), v(x * 0.13, q.y + 0.06, q.z), 0.02);
      cords.push(knot(0, q.y - 0.17, q.z, 0.038));
    }
  } else if (matter.plan === 'enclos') {
    const { r, high, panels, trough: [tx, tz] } = PEN, wide = 2 * r * Math.sin(Math.PI / panels), fence: THREE.BufferGeometry[] = [];
    for (let i = 0; i < panels; i++) {
      const a = ((i + 0.5) / panels) * Math.PI * 2, b = (i / panels) * Math.PI * 2, x = Math.sin(a) * r * Math.cos(Math.PI / panels), z = Math.cos(a) * r * Math.cos(Math.PI / panels), px = Math.sin(b) * r, pz = Math.cos(b) * r;
      const y0 = soil(px, pz), y1 = soil(Math.sin(b + (2 * Math.PI) / panels) * r, Math.cos(b + (2 * Math.PI) / panels) * r), slope = (y1 - y0) / wide;
      const q = lattice(wide - 0.05, high, 5, 6, 0.014), s = q.attributes.position;
      for (let k = 0; k < s.count; k++) s.setY(k, s.getY(k) - 0.02 + slope * s.getX(k));
      fence.push(q.rotateY(a).translate(x, (y0 + y1) / 2, z));
      add(v(px, y0 - 0.45, pz), v(px * 1.01, y0 + high + 0.16 + 0.05 * Math.sin(i * 3), pz * 1.01), 0.042);
      cords.push(knot(px, y0 + high - 0.08, pz, 0.052), knot(px, y0 + 0.28, pz, 0.052));
    }
    wood.push(...fence);
    // L'auge : un demi-tronc sur deux cales.
    const y = soil(tx, tz) + 0.3, bed = new THREE.CylinderGeometry(0.2, 0.2, 1.05, 14, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), inner = bed.clone().scale(1, 0.84, 0.84);
    const ends = [-1, 1].map((x) => new THREE.CircleGeometry(0.2, 14, Math.PI, Math.PI).rotateY(Math.PI / 2).translate(x * 0.5, 0, 0));
    wood.push(...[bed, inner, ...ends].map((q) => q.translate(tx, y, tz)));
    for (const x of [-0.36, 0.36]) add(v(tx + x, y - 0.17, tz - 0.24), v(tx + x, y - 0.17, tz + 0.24), 0.04);
    if (full) {
      const look = items.looks.fougere;
      const heap = mergeGeometries([-0.3, 0, 0.3].map((x, i) => look.geo.clone().scale(0.62, 0.5, 0.42).rotateY(i * 2.6).translate(tx + x, y - 0.1, tz)));
      g.add(raw(heap, look.mat));
    }
  } else {
    // Lampe de chemin : une perche, une traverse, la lanterne qui pend.
    const { high, out } = LAMP;
    add(v(0, soil(0, 0) - 0.5, 0), v(0.02, high + 0.12, 0), 0.05);
    add(v(0, high - 0.02, -0.12), v(0, high + 0.02, out + 0.1), 0.028);
    add(v(0, high - 0.4, 0.02), v(0, high - 0.02, out * 0.62), 0.02);
    cords.push(knot(0.015, high - 0.01, 0, 0.056), new THREE.CylinderGeometry(0.007, 0.007, 0.14, 5).translate(0, high - 0.06, out));
    // Couchée sur x dans la main, elle pend ici la poignée en haut.
    const hang = (q: THREE.BufferGeometry) => q.clone().translate(-CAGE.from, -0.03, 0).rotateZ(-Math.PI / 2).scale(1.25, 1, 1.25).translate(0, high - 0.24, out);
    g.add(own(hang(LANTERN), bark), raw(hang(SHADE), items.works.veille));
  }
  if (wood.length) g.add(own(mergeGeometries(wood.map((q) => (q.index ? q.toNonIndexed() : q))), 'bois'));
  if (cords.length) g.add(own(mergeGeometries(cords), cord));
  return g;
}

/** Ce qui arrête un corps, dans le repère de l'ouvrage. Une conduite s'enjambe : rien. */
export function homesteadSolids(plan: PlanId | undefined, base: number, level: number): Solid[] {
  if (plan === 'citerne') return [board([0, 0, 0], [0, TANK.rim + 0.05, 0], [1, 0, 0], TANK.w * 2 + 0.12, TANK.w * 2 + 0.12)];
  if (plan === 'roue') return [board([0, level - base - 0.4, 0], [0, level - base + WHEEL.r * 2, 0], [1, 0, 0], WHEEL.r * 1.5, WHEEL.half * 2 + 0.5)];
  if (plan === 'enclos') {
    const { r, high, panels, trough: [tx, tz] } = PEN, wide = 2 * r * Math.sin(Math.PI / panels);
    return [rod([tx - 0.5, 0.2, tz], [tx + 0.5, 0.2, tz], 0.22), ...Array.from({ length: panels }, (_, i) => {
      const a = ((i + 0.5) / panels) * Math.PI * 2, k = r * Math.cos(Math.PI / panels), x = Math.sin(a) * k, z = Math.cos(a) * k;
      return board([x, -0.5, z], [x, high, z], [Math.cos(a), 0, -Math.sin(a)], wide + 0.04, 0.07);
    })];
  }
  if (plan === 'reverbere') return [rod([0, -0.4, 0], [0, LAMP.high, 0], 0.055)];
  return [];
}
/** Sol pris par chacun : ni herbe, ni galets. Et jusqu'où l'on s'y cogne. */
export const HOMES: Partial<Record<PlanId, { bare: number; reach: number }>> = { citerne: { bare: 1.05, reach: 1.5 }, roue: { bare: 1, reach: 1.9 }, conduite: { bare: 0, reach: 0 }, enclos: { bare: 2.45, reach: 3 }, reverbere: { bare: 0.4, reach: 0.5 } };
/** La lanterne d'une lampe de chemin, dans le monde. */
export const lampAt = (s: { x: number; z: number; yaw: number }): THREE.Vector3 => v(s.x + Math.sin(s.yaw) * LAMP.out, heightAt(s.x, s.z) + LAMP.high - 0.4, s.z + Math.cos(s.yaw) * LAMP.out);
