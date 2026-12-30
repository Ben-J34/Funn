import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bladeOf, METAL, NAMED } from '../survival/customs';
import { lustre } from './finery';
import type { Items } from './items';

/**
 * Ce qu'un village accroche à ses maisons d'une époque à l'autre : planches de rive sculptées, fanions teints, tenture au pignon, disque de métal.
 * Dans les matières déjà là, teintées pièce par pièce.
 */
export interface Livery { era: number; dye: string; thread: string }

/** Teinte lue sur une matière partagée ; la toile est claire, elle prend la couleur telle quelle. */
const tint = (hex: string, k = 1.5) => {
  const c = new THREE.Color(/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#c8743a');
  return { tint: new THREE.Vector3(c.r, c.g, c.b).multiplyScalar(k), glow: new THREE.Vector3() };
};
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Planche de rive le long d'un versant, sa tranche basse découpée en dents, croisée avec l'autre au-dessus du faîte. */
function rake(from: THREE.Vector3, to: THREE.Vector3, teeth: number): THREE.BufferGeometry {
  const long = from.distanceTo(to), s = new THREE.Shape([new THREE.Vector2(0, 0.075), new THREE.Vector2(0, -0.045)]);
  for (let i = 0; i < teeth; i++) {
    const a = 0.3 + ((long - 0.36) * i) / teeth, b = 0.3 + ((long - 0.36) * (i + 1)) / teeth;
    s.lineTo(a, -0.05);
    s.quadraticCurveTo((a + b) / 2, -0.15, b, -0.05);
  }
  s.lineTo(long, -0.02);
  s.lineTo(long - 0.04, 0.075);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 4 }), left = to.x < from.x;
  // Le dessin garde son dessus en haut, des deux côtés.
  if (left) g.rotateY(Math.PI).translate(0, 0, 0.03);
  return g.rotateZ(left ? -Math.atan2(to.y - from.y, from.x - to.x) : Math.atan2(to.y - from.y, to.x - from.x)).translate(from.x, from.y, from.z);
}

/** Fanions pendus à une corde lâche, un sur deux. */
function pennants(a: THREE.Vector3, b: THREE.Vector3, n: number, odd: number): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], at = (t: number) => a.clone().lerp(b, t).add(v(0, -0.16 * Math.sin(t * Math.PI), 0));
  for (let i = odd; i < n; i += 2) {
    const p = at((i + 0.12) / n), q = at((i + 0.88) / n), tip = at((i + 0.5) / n).add(v(0, -0.17, 0.02 + 0.03 * Math.sin(i * 2.3)));
    for (const [c, x, y] of [[p, 0, 0], [tip, 0.5, 1], [q, 1, 0], [q, 1, 0], [tip, 0.5, 1], [p, 0, 0]] as const) {
      pos.push(c.x, c.y, c.z);
      uvs.push(i * 0.3 + x * 0.15, y * 0.2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
const rope = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(v(0, -0.32, 0)), b), 14, 0.008, 5);

/** Tenture au pignon : un fond teint, et son motif par-dessus, posé d'un cheveu devant. */
function hanging(era: number, z: number, top: number): { cloth: THREE.BufferGeometry; threads: THREE.BufferGeometry } {
  const w = 0.34, h = 0.5, flat = (points: [number, number][], off: number) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
    return g.translate(0, top, z + off);
  };
  const cloth = flat([[-w / 2, 0], [-w / 2, -h], [0, -h - 0.09], [w / 2, -h], [w / 2, 0]], 0), marks: THREE.BufferGeometry[] = [], bar = (y: number, t = 0.022) => marks.push(flat([[-w / 2, y], [-w / 2, y - t], [w / 2, y - t], [w / 2, y]], 0.006));
  const gem = (x: number, y: number, r: number) => marks.push(flat([[x - r, y], [x, y - r * 1.25], [x + r, y], [x, y + r * 1.25]], 0.006));
  bar(-0.035);
  bar(-h + 0.03);
  const kind = era % 5;
  if (kind === 2) for (const y of [-0.13, -0.2, -0.27, -0.34]) bar(y, 0.028);
  else if (kind === 3) for (const y of [-0.12, -0.22, -0.32]) for (const x of [-1, 0, 1]) marks.push(flat([[x * 0.11 - 0.055, y - 0.06], [x * 0.11, y], [x * 0.11 + 0.055, y - 0.06], [x * 0.11 + 0.055, y - 0.085], [x * 0.11, y - 0.027], [x * 0.11 - 0.055, y - 0.085]], 0.006));
  else if (kind === 4) for (const y of [-0.16, -0.32]) for (const x of [-0.085, 0.085]) gem(x, y, 0.055);
  else if (kind === 0) for (const x of [-0.09, 0, 0.09]) marks.push(flat([[x - 0.011, -0.06], [x - 0.011, -h + 0.03], [x + 0.011, -h + 0.03], [x + 0.011, -0.06]], 0.006)), bar(-0.16 - (x + 0.09), 0.02);
  else for (let i = 0; i < 9; i++) gem(((i % 3) - 1) * 0.105, -0.13 - Math.floor(i / 3) * 0.12, 0.02 + 0.012 * ((i * 7) % 3));
  return { cloth, threads: mergeGeometries(marks) };
}

/** Tout ce que porte la façade d'une cabane, z vers la porte. */
export function finery(l: Livery, w: number, d: number, h: number, ridge: number, items: Items): THREE.Group {
  const g = new THREE.Group(), era = Math.max(2, Math.floor(+l.era) || 2), z = d + 0.29;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, kin?: unknown) => {
    const m = new THREE.Mesh(geometry, material);
    m.userData.own = true;
    if (kin) m.userData.kin = kin;
    g.add(m);
  };
  const { bois, toile, liane } = items.looks, slope = v(w + 0.4, h - 0.16, 0).sub(v(0, ridge + 0.07, 0)), rakes: THREE.BufferGeometry[] = [];
  for (const [face, k] of [[z, 1], [-z - 0.03, -1]] as const) for (const x of [-1, 1]) {
    const up = v(slope.x * x, slope.y, 0), top = v(0, ridge + 0.07, face + (x > 0 ? 0.031 * k : 0)).addScaledVector(up, -0.17);
    rakes.push(rake(top, v(0, ridge + 0.07, top.z).add(up), 5 + Math.min(4, era)));
  }
  add(mergeGeometries(rakes), bois.mat, tint('#ffffff', 1.12));
  const dye = tint(l.dye), thread = tint(l.thread), a = v(-w - 0.14, h - 0.02, d + 0.16), b = v(w + 0.14, h - 0.02, d + 0.16);
  add(pennants(a, b, 12, 0), toile.mat, dye);
  add(pennants(a, b, 12, 1), toile.mat, thread);
  add(rope(a, b), liane.mat);
  if (era < METAL) return g;
  const { cloth, threads } = hanging(era, d + 0.075, ridge - 0.12);
  add(cloth, toile.mat, dye);
  add(threads, toile.mat, thread);
  // Un disque qui prend le soleil ; passé le ciel, il a des rayons.
  const metal = lustre(items, bladeOf(era)), disc = [new THREE.CylinderGeometry(0.1, 0.1, 0.016, 26).rotateX(Math.PI / 2), new THREE.TorusGeometry(0.1, 0.012, 6, 26), new THREE.SphereGeometry(0.035, 10, 8).scale(1, 1, 0.5).translate(0, 0, 0.01)];
  if (era >= NAMED) for (let i = 0; i < 8; i++) disc.push(new THREE.ConeGeometry(0.02, 0.09, 5).translate(0, 0.155, 0).rotateZ((i * Math.PI) / 4));
  add(mergeGeometries(disc.map((o) => o.toNonIndexed())).translate(0, ridge + 0.02, z + 0.085), metal.material, metal.kin);
  return g;
}
