import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import { BENCH, CELL, DIRS, Frame, HIGH, LAYER, PITCH, TABLE, slot, type Form, type Piece } from '../craft/frame';
import type { BaseId, Matter } from '../craft/matter';
import type { Items } from './items';
import { board, moved, rod, touch, type Solid, type Vec } from './solids';
import { pole } from './steading';

/**
 * L'image et les corps durs d'une construction libre. Les pièces d'un même quartier et d'une même matière ne font qu'un
 * maillage : une grande maison coûte quelques ordres de dessin. Seul le quartier touché est refait.
 */
type G = THREE.BufferGeometry;
type Part = [look: BaseId, geometry: G];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Cases d'un quartier, de côté. */
const BLOCK = 4;
/** Demi-passage d'une porte, hauteur du battant ; appui et linteau d'une fenêtre ; hauteur d'une clôture. */
const GAP = 0.52, LEAF = 1.98, SILL = 0.92, LINTEL = 1.72, FENCE = 0.98;
/** Débord d'un toit, vers le bas et sur les côtés. */
const EAVE = 0.3, VERGE = 0.16;
const TURN = Math.PI / 2;

const box = (w: number, h: number, d: number, x: number, y: number, z: number, n = 1): G => new THREE.BoxGeometry(w, h, d, n, 1, 1).translate(x, y, z);
/** Perche légère : cinq faces suffisent, il y en a des centaines. */
const stick = (a: THREE.Vector3, b: THREE.Vector3, r: number, faces = 5): G => {
  const along = b.clone().sub(a), long = along.length(), g = new THREE.CylinderGeometry(r * 0.85, r, long, faces), t = g.attributes.uv;
  for (let i = 0; i < t.count; i++) t.setY(i, t.getY(i) * long);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), along.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
};
/** Panneau tressé, bien plus léger que celui qu'on tient en main. */
function weave(x0: number, x1: number, y0: number, y1: number): G {
  const w = x1 - x0, h = y1 - y0, stakes = Math.max(2, Math.round(w / 0.29) + 1), rows = Math.max(2, Math.round(h / 0.115)), parts: G[] = [];
  for (let i = 0; i < stakes; i++) parts.push(stick(v(x0 + 0.03 + (i / (stakes - 1)) * (w - 0.06), y0, 0), v(x0 + 0.03 + (i / (stakes - 1)) * (w - 0.06), y1, 0), 0.021, 4));
  for (let j = 0; j < rows; j++) {
    const y = y0 + ((j + 0.5) / rows) * h, steps = (stakes - 1) * 2, thick = 0.045 + 0.01 * Math.sin(j * 3.3), g = new THREE.PlaneGeometry(w, thick * 1.5, steps, 2), p = g.attributes.position, s = j % 2 ? 1 : -1;
    // Un brin est une bande bombée, qui passe devant puis derrière chaque piquet.
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), t = x / w + 0.5, e = p.getY(i) / (thick * 0.75);
      p.setXYZ(i, x + (x0 + x1) / 2, y + e * thick * 0.75 + 0.01 * Math.sin(t * 7 + j * 1.7), s * 0.03 * Math.cos(t * (stakes - 1) * Math.PI) + 0.018 * (1 - e * e));
    }
    const back = g.clone(), q = back.attributes.position, index = back.index!;
    for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) - 0.036 * (1 - ((q.getY(i) - y) / (thick * 0.75)) ** 2 * 0.6));
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
    g.computeVertexNormals();
    back.computeVertexNormals();
    parts.push(g, back);
  }
  return mergeGeometries(parts);
}
/** Terre lissée à la main : inégale, un peu plus mince en haut. */
function plaster(x0: number, x1: number, y0: number, y1: number, thick = 0.12): G {
  const w = x1 - x0, h = y1 - y0, g = new THREE.BoxGeometry(w, h, thick, Math.max(1, Math.round(w * 6)), Math.max(1, Math.round(h * 5)), 1).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setZ(i, z + Math.sign(z) * (0.012 * Math.sin(x * 9 + y * 5) + 0.008 * Math.sin(x * 21 - y * 17)));
  }
  g.computeVertexNormals();
  return g;
}
/** Rangs de pierres, taillées à peu près, et le mortier entre elles. */
function masonry(x0: number, x1: number, y0: number, y1: number, thick = 0.26): [stones: G, joints: G] {
  const rand = rng(Math.round((x0 * 7 + x1 * 13 + y0 * 29 + y1 * 31) * 10) + 400), rows = Math.max(1, Math.round((y1 - y0) / 0.29)), tall = (y1 - y0) / rows, stones: G[] = [];
  for (let r = 0; r < rows; r++) {
    for (let x = x0, n = 0; x < x1 - 0.02; n++) {
      let w = 0.26 + rand() * 0.26;
      if (n === 0 && r % 2) w *= 0.6;
      if (x + w > x1 - 0.16) w = x1 - x;
      const g = new THREE.SphereGeometry(1, 8, 6), p = g.attributes.position, bulge = 0.86 + rand() * 0.2, lean = (rand() - 0.5) * 0.12;
      for (let i = 0; i < p.count; i++) {
        // Une boule que l'on équarrit : assez pour faire un parement, pas un damier.
        const q = [p.getX(i), p.getY(i), p.getZ(i)].map((c) => Math.sign(c) * Math.abs(c) ** 0.42);
        p.setXYZ(i, x + w / 2 + q[0] * (w / 2 - 0.004), y0 + (r + 0.5) * tall + q[1] * (tall / 2 - 0.004) + q[0] * lean * tall * 0.2, q[2] * (thick / 2) * bulge);
      }
      g.computeVertexNormals();
      stones.push(g);
      x += w;
    }
  }
  return [mergeGeometries(stones), box(x1 - x0, y1 - y0, thick * 0.8, (x0 + x1) / 2, (y0 + y1) / 2, 0)];
}
/** Planches posées bord à bord, à plat contre un cadre. */
function planks(x0: number, x1: number, y0: number, y1: number, thick = 0.045): G {
  const rows = Math.max(1, Math.round((y1 - y0) / 0.21)), tall = (y1 - y0) / rows;
  return mergeGeometries(Array.from({ length: rows }, (_, r) => box(x1 - x0, tall - 0.012, thick, (x0 + x1) / 2, y0 + (r + 0.5) * tall, 0.006 * Math.sin(r * 5.1), 3)));
}

type Looks = { wood: BaseId; cloth: BaseId; stone: BaseId; earth: BaseId; cord: BaseId };
const first = (m: Matter, ids: BaseId[]): BaseId => ids.find((id) => m.content[id]) ?? ids[0];
export const looksOf = (m: Matter): Looks => ({
  wood: first(m, ['bois', 'bambou', 'os']), cloth: first(m, ['toile', 'peau', 'fougere', 'plume']), stone: first(m, ['pierre', 'silex', 'cuivre']), earth: 'argile', cord: first(m, ['liane', 'peau', 'toile']),
});

/** Remplit un rectangle debout, dans la manière de la pièce. */
export function fill(m: Matter, l: Looks, x0: number, x1: number, y0: number, y1: number): Part[] {
  if (m.plan === 'moellon') {
    const [stones, joints] = masonry(x0, x1, y0, y1);
    return [[l.stone, stones], [l.earth, joints]];
  }
  if (m.plan === 'mur') return [[l.earth, plaster(x0, x1, y0, y1)]];
  if (m.plan === 'bordage') return [[l.wood, planks(x0, x1, y0, y1)]];
  return [[l.wood, weave(x0, x1, y0, y1)]];
}

/** Une forme dans son repère : une case autour de son cœur, un bord le long de x. `foot` : ce qui descend sous un mur jusqu'à la terre. */
function draw(form: Form, m: Matter, foot: number, sides: string): Part[] {
  const l = looksOf(m), wood: G[] = [], solid = m.plan === 'moellon', out: Part[] = [], add = (a: THREE.Vector3, b: THREE.Vector3, r: number) => wood.push(stick(a, b, r));
  const half = CELL / 2, flush = solid ? half : half - 0.02;
  switch (form) {
    case 'sol':
      if (solid) {
        const [stones, joints] = masonry(-half, half, -half, half, 0.14);
        for (const g of [stones, joints]) g.rotateX(-TURN).translate(0, -0.08, 0);
        out.push([l.stone, stones], [l.earth, joints]);
        for (const x of [-0.94, 0, 0.94]) add(v(x, -0.18, -half), v(x, -0.18, half), 0.055);
      } else if (m.plan === 'bordage') {
        for (let i = 0; i < 9; i++) wood.push(box(CELL, 0.045, CELL / 9 - 0.012, 0, -0.024 + 0.003 * Math.sin(i * 4), -half + ((i + 0.5) * CELL) / 9, 3));
      } else for (let i = 0; i < 17; i++) {
        const z = -half + ((i + 0.5) * CELL) / 17, r = 0.056 + 0.005 * Math.sin(i * 7.3);
        add(v(-half, -r + 0.006, z), v(half, -r + 0.006, z + 0.01 * Math.sin(i * 3.1)), r);
      }
      if (!solid) for (const x of [-0.72, 0.72]) add(v(x, -0.15, -half), v(x, -0.15, half), 0.05);
      break;
    case 'mur':
      out.push(...fill(m, l, -flush, flush, -foot, HIGH));
      if (!solid) for (const y of [0.06, HIGH - 0.05]) add(v(-half, y, 0), v(half, y, 0), 0.045);
      break;
    case 'fenetre':
      out.push(...fill(m, l, -flush, flush, -foot, SILL), ...fill(m, l, -flush, flush, LINTEL, HIGH));
      for (const s of [-1, 1]) out.push(...fill(m, l, s < 0 ? -flush : 0.46, s < 0 ? -0.46 : flush, SILL, LINTEL));
      for (const y of [SILL, LINTEL]) add(v(-0.56, y, 0), v(0.56, y, 0), 0.05);
      for (const x of [-0.46, 0.46]) add(v(x, SILL - 0.06, 0), v(x, LINTEL + 0.06, 0), 0.04);
      // Deux barreaux en croix, pour que l'ouverture se lise de loin.
      add(v(0, SILL, 0), v(0, LINTEL, 0), 0.02);
      add(v(-0.46, (SILL + LINTEL) / 2, 0), v(0.46, (SILL + LINTEL) / 2, 0), 0.02);
      break;
    case 'barriere':
      if (m.plan === 'claie') {
        for (let i = 0; i < 9; i++) add(v(-0.89 + i * 0.2225, -foot, 0.02 * (i % 2 ? 1 : -1)), v(-0.89 + i * 0.2225 + 0.02 * Math.sin(i * 4.1), FENCE + 0.05 * Math.sin(i * 2.3), 0), 0.026);
        for (const y of [0.3, 0.78]) add(v(-half, y, 0.035), v(half, y, 0.035), 0.032);
      } else if (m.plan === 'bordage') {
        for (const y of [0.2, 0.52, 0.84]) wood.push(box(CELL, 0.17, 0.04, 0, y, 0, 3));
        if (foot > 0.1) wood.push(box(CELL, 0.17, 0.04, 0, -0.1, 0, 3));
      } else {
        out.push(...fill(m, l, -half, half, -foot, FENCE - 0.05));
        if (!solid) add(v(-half, FENCE - 0.03, 0), v(half, FENCE - 0.03, 0), 0.05);
      }
      break;
    case 'porte':
      for (const s of [-1, 1]) {
        out.push([l.wood, weave(s < 0 ? -flush : GAP + 0.03, s < 0 ? -GAP - 0.03 : flush, -foot, HIGH)], [l.cloth, box(half - GAP - 0.05, HIGH + foot - 0.04, 0.014, s * ((half + GAP) / 2), (HIGH - foot) / 2, -0.04)]);
        add(v(s * (GAP + 0.03), -foot, 0), v(s * (GAP + 0.03), HIGH, 0), 0.045);
      }
      out.push([l.wood, weave(-GAP, GAP, LEAF + 0.04, HIGH)]);
      for (const y of [LEAF + 0.04, HIGH - 0.05]) add(v(-half, y, 0), v(half, y, 0), 0.042);
      break;
    case 'escalier': {
      const steps = 9;
      for (const x of [-0.78, 0.78]) {
        if (m.plan === 'bordage') {
          const g = box(0.05, 0.24, Math.hypot(CELL, HIGH), 0, 0, 0).rotateX(-Math.atan2(HIGH, CELL)).translate(x, HIGH / 2 - 0.12, 0);
          wood.push(g);
        } else add(v(x, -0.12, -half), v(x, HIGH - 0.12, half), 0.07);
      }
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps, y = HIGH * ((i + 1) / steps) - 0.06, z = -half + CELL * t;
        if (m.plan === 'bordage') wood.push(box(1.62, 0.045, 0.27, 0, y, z, 2));
        else for (const o of [-0.075, 0.02]) add(v(-0.84, y - 0.03, z + o), v(0.84, y - 0.03, z + o + 0.01 * Math.sin(i * 5)), 0.05);
      }
      break;
    }
    case 'table':
    case 'banc': {
      const top = form === 'table' ? TABLE : BENCH, w = form === 'table' ? 0.38 : 0.17, rows = form === 'table' ? 7 : 3;
      for (let i = 0; i < rows; i++) {
        const x = -w + ((i + 0.5) * w * 2) / rows;
        if (m.plan === 'bordage') wood.push(box((w * 2) / rows - 0.008, 0.04, 1.5, x, top - 0.02, 0));
        else add(v(x, top - w / rows, -0.76 + 0.02 * Math.sin(i * 5)), v(x, top - w / rows, 0.76), w / rows);
      }
      for (const z of [-0.6, 0.6]) {
        for (const x of [-1, 1]) add(v(x * w * 0.95, -foot, z * 1.05), v(x * w * 0.72, top - 0.07, z), 0.036);
        add(v(-w, top - 0.13, z), v(w, top - 0.13, z), 0.032);
      }
      add(v(0, top * 0.4, -0.6), v(0, top * 0.4, 0.6), 0.026);
      break;
    }
    case 'couche': {
      const pad = new THREE.SphereGeometry(1, 20, 8).scale(0.5, 0.17, 0.98).translate(0, 0.03, 0), roll = new THREE.SphereGeometry(1, 12, 6).scale(0.36, 0.09, 0.15).translate(0, 0.17, 0.74);
      out.push([l.cloth, pad], [l.cloth, roll]);
      for (const x of [-0.52, 0.52]) add(v(x, 0.05, -1), v(x, 0.05, 0.98), 0.045);
      break;
    }
    case 'pan':
      out.push(...slope(m, l, v(0, 0.04, -half), v(0, PITCH + 0.04, half), !sides.includes('b'), false, sides));
      break;
    case 'faite':
      for (const s of [-1, 1]) out.push(...slope(m, l, v(0, 0.04, s * half), v(0, PITCH / 2 + 0.04, 0), true, true, sides));
      add(v(sides.includes('g') ? -half : -half - VERGE, PITCH / 2 - 0.02, 0), v(sides.includes('d') ? half : half + VERGE, PITCH / 2 - 0.02, 0), 0.05);
  }
  if (wood.length) out.push([l.wood, mergeGeometries(wood)]);
  return out;
}

/** Un versant, de la rive `low` au faîte `high`. `sides` : 'g' et 'd' quand le toit continue de ce côté. */
function slope(m: Matter, l: Looks, low: THREE.Vector3, high: THREE.Vector3, eave: boolean, short: boolean, sides: string): Part[] {
  const down = low.clone().sub(high), long = down.length(), dir = down.clone().normalize(), end = eave ? low.clone().addScaledVector(dir, EAVE) : low.clone(), full = long + (eave ? EAVE : 0);
  const x0 = -CELL / 2 - (sides.includes('g') ? 0.015 : VERGE), x1 = CELL / 2 + (sides.includes('d') ? 0.015 : VERGE), up = v(1, 0, 0).cross(dir);
  if (up.y < 0) up.negate();
  const thick = m.plan === 'toit' ? 0.03 : 0.12, straw = l.cloth === 'fougere', out: Part[] = [], sag = (t: number, u: number) => -0.035 * Math.sin(Math.min(1, t) * Math.PI) * (0.6 + 0.4 * Math.sin(u * 5 + 1));
  const sheet = (from: number, to: number, lift: number, look: BaseId) => {
    const g = new THREE.PlaneGeometry(1, 1, 9, Math.max(1, Math.round((to - from) * 7))), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = x0 + (p.getX(i) + 0.5) * (x1 - x0), t = from + (0.5 - p.getY(i)) * (to - from), ragged = t > 0.985 && look !== 'resine' ? 0.03 * Math.sin(u * 23) : 0;
      const at = high.clone().addScaledVector(dir, (t + ragged) * full).addScaledVector(up, lift + sag(t, u) + 0.012 * Math.sin(u * 13 + t * 9));
      p.setXYZ(i, u, at.y, at.z);
    }
    g.computeVertexNormals();
    out.push([look, g]);
  };
  sheet(0, 1, 0.02, l.cloth);
  if (m.plan !== 'toit') {
    sheet(0.4, 1.02, thick * 0.55, l.cloth);
    sheet(0, 0.52, thick, l.cloth);
  }
  if (m.plan === 'toitetanche') for (const t of [0.015, 0.5, 0.95]) sheet(t, t + 0.035, thick + 0.02, 'resine');
  if (straw) {
    // Chaume : des brins par rangs, qui débordent du rang du dessous.
    const rand = rng(short ? 77 : 41), rows = short ? 4 : 7, across = 30, pos: number[] = [], uvs: number[] = [], index: number[] = [];
    for (let r = 0; r < rows; r++) for (let i = 0; i < across; i++) {
      const t0 = Math.max(0, (r + rand() * 0.7) / rows - 0.06), t1 = Math.min(1.05, t0 + (1.5 + rand() * 0.7) / rows), u = x0 + ((i + rand()) / across) * (x1 - x0), slant = (rand() - 0.5) * 0.14, w = 0.02 + rand() * 0.022, base = pos.length / 3, tone = [rand() * 4, rand() * 4];
      for (const [t, k, lift] of [[t0, 0.6, 0.012], [t1, 0.45, 0.02 + rand() * 0.05]]) for (const e of [-1, 1]) {
        const at = high.clone().addScaledVector(dir, t * full).addScaledVector(up, thick + lift + sag(t, u));
        pos.push(u + slant * (t - t0) * 3 + e * w * k, at.y, at.z);
        uvs.push(...tone);
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : up.toArray())), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    out.push([l.cloth, g]);
  }
  // Chevrons dessous, lattes dessus.
  const wood = [-0.72, 0, 0.72].map((x) => stick(high.clone().addScaledVector(up, -0.05).setX(x), end.clone().addScaledVector(up, -0.05).setX(x), 0.036));
  for (const t of short ? [0.6] : [0.25, 0.72]) {
    const c = high.clone().addScaledVector(dir, t * full).addScaledVector(up, thick + 0.03 + sag(t, 0));
    wood.push(stick(v(x0 + 0.02, c.y, c.z), v(x1 - 0.02, c.y, c.z), 0.018, 4));
  }
  out.push([l.wood, mergeGeometries(wood)]);
  return out;
}

/** Ce que l'on n'a dessiné qu'une fois : la même pièce, dans la même matière, sert partout. */
const drawn = new Map<string, Part[]>();
function sketch(form: Form, m: Matter, foot = 0, sides = ''): { key: string; parts: Part[] } {
  const l = looksOf(m), key = [form, m.plan, l.wood, l.cloth, l.stone, l.cord, foot.toFixed(1), sides].join();
  let parts = drawn.get(key);
  if (!parts) drawn.set(key, (parts = draw(form, m, foot, sides)));
  return { key, parts };
}
/** Silhouette d'une pièce, d'un seul tenant : l'aperçu avant de poser. */
export const shapeOf = (form: Form, m: Matter): G => mergeGeometries(sketch(form, m).parts.map(([, g]) => bare(g)).concat(form === 'porte' ? [box(GAP * 2, LEAF, 0.05, 0, LEAF / 2, 0)] : []));
/** Seules places et normales comptent pour une ombre de pièce. */
const bare = (g: G): G => {
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', g.attributes.position);
  c.setAttribute('normal', g.attributes.normal);
  c.setAttribute('uv', g.attributes.uv);
  c.setIndex(g.index);
  return c;
};
/** Place d'une pièce dans le repère de la construction. */
export function stance(p: { form: Form; i: number; j: number; k: number; d: number }, to = new THREE.Matrix4()): THREE.Matrix4 {
  const bord = LAYER[p.form] === 'bord', x = p.i * CELL + (bord && p.d ? 1 : 0), z = p.j * CELL + (bord && !p.d ? 1 : 0);
  return to.makeRotationY(p.d * TURN).setPosition(x, p.k * HIGH, z);
}

/** Corps dur d'une pièce. `for` : qui s'y heurte ; ce qu'on ne fait que viser n'arrête personne. */
interface Body { solid: Solid; piece: Piece | null; for: 'tous' | 'marcheurs' | 'regard' }
const FULL: Form[] = ['mur', 'fenetre', 'porte'];

export class Building {
  readonly group = new THREE.Group();
  /** Ce que foulent les pieds du joueur : planchers, escaliers, toits, et l'invisible marche qui mène au premier plancher. */
  readonly deck = new THREE.Mesh();
  private readonly blocks = new Map<string, { sign: string; meshes: THREE.Mesh[] }>();
  private readonly leaves = new Map<string, { leaf: THREE.Object3D; piece: Piece }>();
  private readonly bodies = new Map<string, Body[]>();

  constructor(readonly frame: Frame, private readonly items: Items) {
    this.group.position.set(frame.x, frame.y, frame.z);
    this.group.rotation.y = frame.yaw;
    this.refresh();
  }

  dispose(): void {
    for (const { meshes } of this.blocks.values()) for (const m of meshes) m.geometry.dispose();
    this.deck.geometry.dispose();
  }

  /** Sommets où il faut un poteau, avec sa hauteur et ce qui le fait : bois, bambou, ou pile de pierres. */
  private posts(): Map<string, { x: number; z: number; from: number; to: number; look: BaseId; stone: boolean }> {
    const f = this.frame, out = new Map<string, { x: number; z: number; from: number; to: number; look: BaseId; stone: boolean }>();
    const post = (vi: number, vj: number, k: number, m: Matter, to: number, stone = false) => {
      const key = `${vi},${vj},${k}`, had = out.get(key), x = vi * CELL + 1, z = vj * CELL + 1;
      if (had && (had.to > to || (had.to === to && (had.stone || !stone)))) return;
      const [a, b] = f.out(x, z), soil = this.soil(a, b) - f.y, bottom = k <= 0 ? Math.min(0, soil) - 0.35 : k * HIGH - 0.1;
      out.set(key, { x, z, from: bottom, to, look: stone ? looksOf(m).stone : looksOf(m).wood, stone });
    };
    for (const p of f.all) {
      const { i, j, k } = p;
      if (LAYER[p.form] === 'bord') {
        const ends = p.d ? [[i, j - 1], [i, j]] : [[i - 1, j], [i, j]], top = p.form === 'barriere' ? k * HIGH + FENCE + 0.09 : (k + 1) * HIGH, stone = p.matter.plan === 'moellon';
        for (const [a, b] of ends) post(a, b, k, p.matter, stone && p.form === 'barriere' ? top - 0.06 : top, stone);
      } else if (p.form === 'sol' || LAYER[p.form] === 'haut') {
        const corners = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]], over = (a: number, b: number) => !!(f.at('bas', a, b, k) ?? f.at('haut', a, b, k));
        if (k === 0) {
          for (const [a, b] of corners) post(a, b, 0, p.matter, -0.1);
          continue;
        }
        const walled = (a: number, b: number) => DIRS.some((_, d) => FULL.includes(f.side(a, b, k - 1, d)?.form as Form));
        if (walled(i, j) || !(f.at('bas', i, j, k - 1) || (k === 1 && f.y - f.lay(p)[0] < 2.4))) continue;
        for (const [a, b] of corners) {
          const round = [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]], edge = !round.every(([c, d]) => over(c, d));
          // Au milieu d'une grande salle, un poteau sur deux ; jamais là où passe un escalier.
          if (edge || ((a + b) % 2 === 0 && !round.some(([c, d]) => walled(c, d)))) post(a, b, k - 1, p.matter, k * HIGH - 0.08);
        }
      }
    }
    return out;
  }
  private soil(x: number, z: number): number {
    return this.soils.get(`${x.toFixed(2)},${z.toFixed(2)}`) ?? this.sound(x, z);
  }
  private readonly soils = new Map<string, number>();
  private sound(x: number, z: number): number {
    const h = this.frame.under(x, z);
    this.soils.set(`${x.toFixed(2)},${z.toFixed(2)}`, h);
    return h;
  }

  /** Redessine ce qui a changé. */
  refresh(): void {
    const f = this.frame, plan = new Map<string, { key: string; parts: Part[]; at: THREE.Matrix4 }[]>(), at = new THREE.Matrix4();
    const lay = (i: number, j: number, key: string, parts: Part[], m: THREE.Matrix4) => {
      const id = `${Math.floor(i / BLOCK)},${Math.floor(j / BLOCK)}`;
      plan.set(id, [...(plan.get(id) ?? []), { key, parts, at: m.clone() }]);
    };
    this.bodies.clear();
    const floors: G[] = [], ramp = (g: G, m: THREE.Matrix4) => floors.push(bare(g.applyMatrix4(m)));
    const doors = new Set<string>();
    for (const p of f.all) {
      const { i, j, k, d, form, matter } = p, bord = LAYER[form] === 'bord', [low] = f.lay(p);
      const floored = bord ? !!f.at('bas', i, j, k) || !!f.at('bas', i + DIRS[d][0], j + DIRS[d][1], k) : !!f.at('bas', i, j, k);
      const foot = k === 0 && !floored ? Math.min(2, Math.max(0, Math.ceil((f.y - low + 0.12) * 5) / 5)) : 0;
      let sides = '';
      if (LAYER[form] === 'haut') {
        // Vu depuis la rive basse : la gauche est vers -x, la droite vers +x.
        const same = (e: number) => {
          const q = f.at('haut', i + DIRS[e][0], j + DIRS[e][1], k);
          return q?.form === form && (q.d === d || (form === 'faite' && q.d % 2 === d % 2));
        };
        const under = f.at('haut', i + DIRS[(d + 2) % 4][0], j + DIRS[(d + 2) % 4][1], k);
        sides = `${same((d + 3) % 4) ? 'g' : ''}${same((d + 1) % 4) ? 'd' : ''}${form === 'pan' && under ? 'b' : ''}`;
      }
      const { key, parts } = sketch(form, matter, foot, sides);
      stance(p, at);
      lay(i, j, `${key}@${i},${j},${k},${d}`, parts, at);
      if (LAYER[form] === 'haut') this.gables(p, lay);
      if (form === 'porte') doors.add(this.hang(p, at));
      if (form === 'sol') {
        ramp(new THREE.BoxGeometry(CELL, 0.2, CELL).translate(0, -0.1, 0), at);
        if (k === 0) DIRS.forEach(([di, dj], e) => {
          if (f.at('bas', i + di, j + dj, 0)) return;
          const gap = f.y - f.under(...f.out(i * CELL + di * 1.25, j * CELL + dj * 1.25)), long = 0.12 + gap * 1.3;
          if (gap > 0.03 && gap < 0.75) ramp(new THREE.BoxGeometry(CELL, 0.12, Math.hypot(long, gap)).translate(0, -0.06, 0).rotateX(Math.atan2(gap, long)).translate(0, -gap / 2, 1 + long / 2), new THREE.Matrix4().makeRotationY(e * TURN).setPosition(i * CELL, 0, j * CELL));
        });
      } else if (form === 'escalier') ramp(new THREE.BoxGeometry(1.7, 0.16, Math.hypot(CELL, HIGH) + 0.02).translate(0, -0.08, 0).rotateX(-Math.atan2(HIGH, CELL)).translate(0, HIGH / 2, 0), at);
      else if (form === 'pan') ramp(new THREE.BoxGeometry(CELL, 0.12, Math.hypot(CELL, PITCH)).rotateX(-Math.atan2(PITCH, CELL)).translate(0, PITCH / 2, 0), at);
      else if (form === 'faite') for (const s of [-1, 1]) ramp(new THREE.BoxGeometry(CELL, 0.12, Math.hypot(1, PITCH / 2)).rotateX(s * Math.atan2(PITCH / 2, 1)).translate(0, PITCH / 4, s * 0.5), at);
      this.harden(p, foot);
    }
    for (const [key, p] of this.posts()) {
      const [vi, vj] = key.split(',').map(Number), long = Math.max(0.1, Math.ceil((p.to - p.from) * 10) / 10), id = `poteau ${p.look} ${p.stone} ${long}`;
      let parts = drawn.get(id);
      if (!parts) {
        parts = [[p.look, p.stone ? masonry(-0.17, 0.17, 0, long, 0.34)[0] : pole(v(0, 0, 0), v(0, long, 0), 0.062)]];
        if (p.stone) parts.push(['argile', box(0.27, long, 0.27, 0, long / 2, 0)]);
        drawn.set(id, parts);
      }
      lay(vi, vj, `${id}@${key},${p.from.toFixed(2)}`, parts, at.makeTranslation(p.x, p.to - long, p.z));
      this.body([[vi, vj], [vi + 1, vj], [vi, vj + 1], [vi + 1, vj + 1]], { solid: rod([p.x, p.from, p.z], [p.x, p.to, p.z], p.stone ? 0.19 : 0.065), piece: null, for: 'tous' });
    }
    for (const [key, { leaf }] of this.leaves) if (!doors.has(key)) {
      this.group.remove(leaf);
      this.leaves.delete(key);
    }

    for (const [id, block] of this.blocks) if (!plan.has(id)) this.wipe(id, block);
    for (const [id, list] of plan) {
      const sign = list.map((p) => p.key).sort().join('|'), had = this.blocks.get(id);
      if (had?.sign === sign) continue;
      if (had) this.wipe(id, had);
      const heaps = new Map<BaseId, G[]>();
      for (const { parts, at: m } of list) for (const [look, g] of parts) heaps.set(look, [...(heaps.get(look) ?? []), bare(g.clone().applyMatrix4(m))]);
      const meshes = [...heaps].map(([look, all]) => {
        const mesh = new THREE.Mesh(mergeGeometries(all), this.items.looks[look].mat);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      });
      this.blocks.set(id, { sign, meshes });
    }
    this.deck.geometry.dispose();
    this.deck.geometry = floors.length ? mergeGeometries(floors) : new THREE.BufferGeometry();
    this.deck.position.copy(this.group.position);
    this.deck.rotation.copy(this.group.rotation);
  }
  /** Rien où poser le pied : le contrôleur n'accepte pas un maillage vide. */
  get walkable(): boolean {
    return !!this.deck.geometry.attributes.position;
  }
  private wipe(id: string, block: { meshes: THREE.Mesh[] }): void {
    for (const m of block.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.blocks.delete(id);
  }

  /** Pignons : ce qui reste ouvert entre un mur et le toit penché qu'il porte. */
  private gables(p: Piece, lay: (i: number, j: number, key: string, parts: Part[], m: THREE.Matrix4) => void): void {
    const f = this.frame, m = stance(p);
    for (const s of [-1, 1, 0]) {
      // Les deux flancs, puis le haut d'un pan que rien ne ferme.
      const e = (p.d + (s === 0 ? 0 : s > 0 ? 1 : 3)) % 4, wall = f.side(p.i, p.j, p.k - 1, e), next = f.at('haut', p.i + DIRS[e][0], p.j + DIRS[e][1], p.k);
      if (!wall || !FULL.includes(wall.form) || (s === 0 ? p.form !== 'pan' || next : next && next.form === p.form && next.d === p.d)) continue;
      const earth = wall.matter.plan === 'mur' || wall.matter.plan === 'moellon', look: BaseId = earth ? 'argile' : wall.matter.plan === 'bordage' ? looksOf(wall.matter).wood : looksOf(p.matter).cloth, key = `pignon ${p.form} ${s} ${look}`;
      let parts = drawn.get(key);
      if (!parts) {
        const tall = p.form === 'pan' ? PITCH : PITCH / 2, thick = 0.07, line: [number, number][] = s === 0 ? [[-1, 0], [1, 0], [1, tall], [-1, tall]] : p.form === 'pan' ? [[-1, 0], [1, 0], [1, tall]] : [[-1, 0], [1, 0], [0, tall]];
        const shape = new THREE.Shape(line.map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
        // L'extrusion n'a pas d'index ; les autres pièces en ont un.
        g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
        if (s === 0) g.translate(0, 0, 0.94);
        else g.rotateY(-TURN).translate(s * 0.96, 0, 0);
        drawn.set(key, (parts = [[look, g]]));
      }
      lay(p.i, p.j, `${key}@${p.i},${p.j},${p.k},${p.d}`, parts, m);
    }
  }

  /** Pend un battant ; il pivote seul, hors des maillages fondus. */
  private hang(p: Piece, at: THREE.Matrix4): string {
    const key = `${slot(p)} ${looksOf(p.matter).wood} ${looksOf(p.matter).cloth}`;
    const had = this.leaves.get(key);
    if (had) {
      had.piece = p;
      return key;
    }
    const l = looksOf(p.matter), wide = GAP * 2 - 0.03, leaf = new THREE.Group(), hinge = new THREE.Group(), id = `battant ${l.wood}`;
    let parts = drawn.get(id);
    if (!parts) drawn.set(id, (parts = [['bois', mergeGeometries([
      weave(0.02, wide - 0.02, 0.05, LEAF).translate(0, 0, 0), ...[0.03, wide - 0.03].map((x) => stick(v(x, 0.03, 0), v(x, LEAF, 0), 0.03)), ...[0.12, 0.5, 0.88].map((t) => stick(v(0, LEAF * t, 0.045), v(wide, LEAF * t, 0.045), 0.022)),
    ])]]));
    for (const [g, look] of [[parts[0][1], l.wood], [LINING, l.cloth]] as const) {
      const mesh = new THREE.Mesh(g, this.items.looks[look].mat);
      mesh.castShadow = mesh.receiveShadow = true;
      leaf.add(mesh);
    }
    leaf.position.x = -GAP + 0.015;
    leaf.rotation.y = p.ajar ? SWING : 0;
    hinge.add(leaf);
    hinge.applyMatrix4(at);
    this.group.add(hinge);
    // Le battant se retire avec son support.
    this.leaves.set(key, { leaf: hinge, piece: p });
    return key;
  }
  /** Les battants suivent, doucement. */
  update(dt: number): void {
    for (const { leaf, piece } of this.leaves.values()) {
      const door = leaf.children[0], to = piece.ajar ? SWING : 0;
      if (Math.abs(door.rotation.y - to) > 1e-3) door.rotation.y = to + (door.rotation.y - to) * Math.exp(-dt * 6);
    }
  }

  private body(cells: number[][], b: Body): void {
    const f = this.frame, placed = { ...b, solid: moved(b.solid, f.x, f.y, f.z, f.yaw) };
    for (const [i, j] of cells) {
      const key = `${i},${j}`, list = this.bodies.get(key);
      if (list) list.push(placed);
      else this.bodies.set(key, [placed]);
    }
  }
  /** Ce qui, dans une pièce, arrête un corps ou un regard. */
  private harden(p: Piece, foot: number): void {
    const { i, j, k, d, form } = p, f = this.frame, y = k * HIGH, x = i * CELL, z = j * CELL, [di, dj] = DIRS[d], here = [[i, j]], put = (solid: Solid, who: Body['for'] = 'tous', cells = here) => this.body(cells, { solid, piece: p, for: who });
    if (LAYER[form] === 'bord') {
      const cx = x + di, cz = z + dj, along: Vec = [dj, 0, -di], both = [[i, j], [i + di, j + dj]], thick = p.matter.plan === 'moellon' ? 0.28 : 0.11, tall = form === 'barriere' ? FENCE : HIGH;
      const pan = (from: number, to: number, y0: number, y1: number, who: Body['for'] = 'tous') => {
        const c = (from + to) / 2;
        put(board([cx + along[0] * c, y0, cz + along[2] * c], [cx + along[0] * c, y1, cz + along[2] * c], along, to - from, thick), who, both);
      };
      if (form !== 'porte') return pan(-1, 1, y - foot, y + tall);
      pan(-1, -GAP, y - foot, y + HIGH);
      pan(GAP, 1, y - foot, y + HIGH);
      pan(-GAP, GAP, y + LEAF, y + HIGH, 'regard');
      if (!p.ajar) return pan(-GAP, GAP, y, y + LEAF);
      // Ouvert, le battant tourne autour de son montant : on ne le traverse pas non plus.
      const a = d * TURN + SWING, hx = cx - along[0] * GAP, hz = cz - along[2] * GAP, reach = GAP * 1.9;
      return put(board([hx + Math.cos(a) * reach * 0.5, y, hz - Math.sin(a) * reach * 0.5], [hx + Math.cos(a) * reach * 0.5, y + LEAF, hz - Math.sin(a) * reach * 0.5], [Math.cos(a), 0, -Math.sin(a)], reach, 0.08), 'tous', both);
    }
    if (form === 'sol') {
      put(board([x, y - 0.08, z - 1], [x, y - 0.08, z + 1], [1, 0, 0], CELL, 0.16), 'regard');
      const gap = k === 0 ? f.y - f.lay(p)[0] : 9;
      // Trop haut pour qu'on y monte, trop bas pour qu'on passe dessous : ceux qui marchent au sol le contournent.
      if (gap > 0.45 && gap < 1.7) put(board([x, -gap, z], [x, 0, z], [1, 0, 0], CELL, CELL), 'marcheurs');
    } else if (form === 'escalier') {
      put(board([x - di, y, z - dj], [x + di, y + HIGH, z + dj], [dj, 0, -di], 1.7, 0.2), 'regard');
      put(board([x, y, z], [x, y + HIGH, z], [1, 0, 0], 1.8, 1.8), 'marcheurs');
    } else if (form === 'pan') put(board([x - di, y, z - dj], [x + di, y + PITCH, z + dj], [dj, 0, -di], CELL, 0.14));
    else if (form === 'faite') for (const s of [-1, 1]) put(board([x + s * di, y, z + s * dj], [x, y + PITCH / 2, z], [dj, 0, -di], CELL, 0.14));
    else if (form === 'couche') put(board([x - di, y + 0.1, z - dj], [x + di, y + 0.1, z + dj], [dj, 0, -di], 1, 0.2), 'regard');
    else {
      const top = form === 'table' ? TABLE : BENCH;
      put(board([x, y, z], [x, y + top, z], [dj, 0, -di], form === 'table' ? 0.78 : 0.36, 1.52));
    }
  }

  private *hit(x: number, z: number, reach: number): Generator<Body> {
    const [a, b] = this.frame.into(x, z), i = (t: number) => Math.round(t / CELL);
    for (let p = i(a - reach); p <= i(a + reach); p++) for (let q = i(b - reach); q <= i(b + reach); q++) yield* this.bodies.get(`${p},${q}`) ?? [];
  }
  /** Corps durs à portée d'un point. `walker` : pour qui marche au sol, sans savoir monter. */
  near(x: number, z: number, reach: number, walker = false): Solid[] {
    const out: Solid[] = [];
    for (const b of this.hit(x, z, reach)) if (b.for === 'tous' || (walker && b.for === 'marcheurs')) out.push(b.solid);
    return out;
  }
  /** La pièce que touche le regard, et à quelle distance. */
  aimed(eye: THREE.Vector3, forward: THREE.Vector3, reach: number): { piece: Piece; far: number } | null {
    for (let t = 0.25; t < reach; t += 0.07) {
      const p: Vec = [eye.x + forward.x * t, eye.y + forward.y * t, eye.z + forward.z * t];
      for (const b of this.hit(p[0], p[2], 0.05)) if (b.piece && b.for !== 'marcheurs' && touch(p, b.solid).gap < 0.045) return { piece: b.piece, far: t };
    }
    return null;
  }
}
/** Angle d'une porte grande ouverte. */
const SWING = -1.75;
const LINING = box(GAP * 2 - 0.09, LEAF - 0.08, 0.014, GAP - 0.015, LEAF / 2, -0.04);
