import * as THREE from 'three/webgpu';
import { Plots } from './plots';
import { Fn, attribute, cos, float, mix, positionGeometry, select, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { rng } from '../core/noise';
import { CAST, DETAIL, leafShade } from '../core/renderer';
import { Sculpt, barkMaterial, foliageMaterial } from './foliage';
import { evergreen } from './year';
import { blown, gustAt, windForce } from './gusts';
import { TREES, shakeTree } from './plants';
import { MANGROVE, river } from './grande';
import { isle } from './isle';
import { hiddenByRelief } from './sight';
import type { Face } from '../survival/isles';
import { beachMask, calm, heightAt, jungle, shoreZ, slopeAt } from './terrain';
import type { Textures } from './textures';
import type { Casting } from './sunshade';
import type { N } from './tsl';

/**
 * La jungle. Chaque arbre est trié un par un à chaque image : hors du champ, trop loin pour son niveau de finesse
 * ou caché par une colline, il n'est pas envoyé à la carte graphique. Une espèce et une finesse font un seul appel de dessin.
 */
export type Species = 'geant' | 'arborescente' | 'palmier' | 'bambou' | 'paletuvier';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

interface Clump { at: THREE.Vector3; wide: number; high: number }

/**
 * Les trois finesses d'un arbre sont le même arbre : les lames d'une finesse sont prises parmi celles de la précédente. Avant qu'il en change,
 * celles qui vont manquer rétrécissent et les autres grossissent (`root`, voir `Forest`) : au moment de l'échange, rien ne bouge.
 * Rang de la lame `k` sur `of`, quand il en reste `some` puis `few`, réparties d'un bout à l'autre.
 */
export function rankOf(k: number, of: number, some: number, few: number): number {
  for (let j = 0; j < some; j++) {
    if (Math.floor(((j + 0.5) * of) / some) !== k) continue;
    for (let m = 0; m < few; m++) if (Math.floor(((m + 0.5) * some) / few) === j) return 2;
    return 1;
  }
  return 0;
}

/**
 * Cime faite de plusieurs masses de feuillage, chacune éclairée pour elle-même. Les lames qui restent au loin sont couvertes de pans entiers
 * de petites feuilles : agrandies, elles gardent leur vraie taille. `per` : lames par masse, à chaque finesse.
 */
function crown(s: Sculpt, level: number, rand: () => number, clumps: Clump[], per: [number, number, number], size: number, grow: number): void {
  for (let i = 0; i < per[0] * clumps.length; i++) {
    const c = clumps[i % clumps.length], k = Math.floor(i / clumps.length), rank = rankOf(k, ...per);
    // Répartis sur un dôme : du sommet vers le bord, qui retombe un peu.
    const t = (k + 0.5) / per[0], a = k * 2.39996 + i * 1.7, up = 1 - t * 1.3, flat = Math.sqrt(Math.max(0, 1 - up * up)), deep = !rank && k % 4 === 3 ? 0.55 : 1;
    const p = c.at.clone().add(v(Math.cos(a) * flat * c.wide * deep, up * c.high * deep, Math.sin(a) * flat * c.wide * deep));
    const dir = v(Math.cos(a) * flat, 0.4 + up * 0.7, Math.sin(a) * flat).add(v(rand() - 0.5, rand() * 0.4 - 0.2, rand() - 0.5).multiplyScalar(0.8)), roll = (rand() - 0.5) * 1.6;
    if (rank < level) continue;
    const light = 0.5 + 0.5 * Math.max(0, Math.min(1, up * 0.8 + 0.45));
    s.frond({ at: p.addScaledVector(dir.clone().normalize(), -size * 0.45), dir, long: size, wide: size * 1.05, cell: rank ? (i % 3 === 1 ? 'cime' : 'houppe') : 'bouquet', steps: level === 0 ? 2 : 1, droop: 0.7, roll, shade: [light * 0.5 * deep, light * (0.45 + 0.55 * deep)], flex: [0.2, 1], heart: c.at.clone().add(v(0, -c.high * 1.1, 0)), rank, grow });
  }
}

/** Grand arbre à cime étalée : contreforts, lianes, fougères perchées. `level` : 0 de près, 2 de loin. */
function giant(level: number): Sculpt {
  const rand = rng(31), s = new Sculpt(v(0, 5.6, 0)), sides = [18, 10, 6][level], rings = [13, 8, 5][level];
  const lean = (t: number) => v(0.5 * t * t, 5.4 * t, -0.35 * t * t);
  // Des côtes partent des racines et s'effacent en montant ; plus haut, le fût garde des méplats et des bosses.
  const ribs = (t: number, a: number) => 1 + (0.34 * Math.exp(-t * 13) + 0.045) * Math.cos(a * 5 + t * 2.2 + 0.7) + 0.05 * Math.sin(a * 3 - t * 9) + 0.035 * Math.sin(a * 2 + t * 21);
  // Des anneaux serrés au pied, où tout se joue.
  s.tube(Array.from({ length: rings }, (_, i) => lean((i / (rings - 1)) ** 1.7)), (t, a) => {
    const up = t ** 1.7;
    return (0.2 + 0.1 * (1 - up) + 0.3 * Math.exp(-up * 11)) * (level === 2 ? 1 : ribs(up, a));
  }, sides, 0.35, () => 0, 0.85);
  const fork = lean(1);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + 0.4, out = v(Math.cos(a), 0, Math.sin(a)), long = 2.1 + rand() * 1.1;
    s.tube([0, 0.4, 1].map((t) => fork.clone().add(v(0, -0.5 + 1.75 * t ** 0.8, 0)).addScaledVector(out, long * t)), (t) => 0.13 - 0.09 * t, [7, 4, 3][level], 0.35, (t) => t * 0.1, 0.62);
  }
  crown(s, level, rand, [
    { at: fork.clone().add(v(0.1, 1.75, -0.1)), wide: 1.65, high: 1.05 },
    // Une masse au bout de chaque maîtresse branche, à des hauteurs inégales : le ciel passe entre elles.
    ...Array.from({ length: 6 }, (_, i) => {
      const a = i * 2.4 + 0.4, out = 1.95 + 0.75 * ((i * 0.618) % 1);
      return { at: fork.clone().add(v(Math.cos(a) * out, 0.55 + 0.95 * ((i * 0.382 + 0.2) % 1), Math.sin(a) * out)), wide: 1.2 + 0.45 * ((i * 0.755) % 1), high: 0.72 };
    }),
  ], [14, 6, 3], 1.35, 0.99);
  for (let i = 0; i < [7, 3, 0][level]; i++) {
    const a = i * 2.1 + 1, r = 0.9 + rand() * 1.6, top = fork.clone().add(v(Math.cos(a) * r, 0.7, Math.sin(a) * r)), long = 2 + rand() * 3.1, side = (rand() - 0.5) * 0.7;
    s.tube([0, 0.3, 0.65, 1].map((t) => top.clone().add(v(side * Math.sin(t * 3), -long * t, side * t * t))), () => 0.017, 3, 0.15, (t) => t * 1.4, 0.5, i < 3 ? 1 : 0);
    if (!level) for (let k = 0; k < 3; k++) s.frond({ at: top.clone().add(v(side * Math.sin((0.4 + k * 0.25) * 3), -long * (0.4 + k * 0.25), side * (0.4 + k * 0.25) ** 2)), dir: v(Math.cos(k * 2 + i), -0.5, Math.sin(k * 2 + i)), long: 0.34, wide: 0.24, cell: 'feuille', steps: 1, flex: [0.8, 1.3], shade: [0.5, 0.8], rank: 0 });
  }
  if (!level) {
    for (let i = 0; i < 9; i++) {
      const t = 0.42 + (i % 3) * 0.2, a = i * 1.9, out = v(Math.cos(a), 0.9, Math.sin(a));
      s.frond({ at: lean(t).add(v(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17)), dir: out, long: 0.85, wide: 0.42, cell: 'fronde', steps: 3, droop: 1.9, shade: [0.4, 0.85], flex: [0, 0.5], rank: 0 });
    }
  }
  return s;
}

/** Fougère arborescente : un stipe sombre et velu, une couronne de frondes, une jupe de frondes mortes. */
function treeFern(level: number): Sculpt {
  const s = new Sculpt(v(0, 2.2, 0)), top = v(0.22, 3.05, 0.1), rand = rng(8), rings = [6, 5, 3][level];
  const path = (t: number) => v(top.x * t * t, top.y * t, top.z * t * t);
  s.tube(Array.from({ length: rings }, (_, i) => path(i / (rings - 1))), (t) => 0.1 + 0.07 * Math.exp(-t * 7) + 0.035 * t * t, [8, 5, 4][level], 0, () => 0, 0.75);
  for (let i = 0; i < [17, 12, 8][level]; i++) {
    const a = i * 2.39996, rise = 0.25 + 0.95 * ((i * 0.618) % 1), long = 2.25 + rand() * 0.5;
    s.frond({ at: top.clone().add(v(Math.cos(a) * 0.06, -0.05, Math.sin(a) * 0.06)), dir: v(Math.cos(a), rise, Math.sin(a)), long, wide: 0.98, cell: 'fronde', steps: [6, 3, 3][level], droop: 1.25 + rise * 0.55, fold: level === 2 ? 0 : 0.35, shade: [0.4, 1], flex: [0, 0.9], roll: (rand() - 0.5) * 0.3, rank: i < 8 ? 2 : i < 12 ? 1 : 0 });
  }
  for (let i = 0; i < [8, 4, 0][level]; i++) {
    const a = i * 2.2 + 0.7;
    s.frond({ at: top.clone().add(v(Math.cos(a) * 0.1, -0.12, Math.sin(a) * 0.1)), dir: v(Math.cos(a), -0.1, Math.sin(a)), long: 1.35, wide: 0.5, cell: 'fronde', steps: 3, droop: 2.3, shade: [0.35, 0.7], flex: [0, 0.4], dry: 1, rank: i < 4 ? 1 : 0 });
  }
  return s;
}

/** Palmier penché vers la mer. */
function palm(level: number): Sculpt {
  const top = v(1.25, 6.1, 0), s = new Sculpt(v(1.2, 4.9, 0)), rand = rng(17), rings = [9, 7, 5][level];
  const path = (t: number) => v(top.x * t ** 1.8, top.y * t, 0);
  s.tube(Array.from({ length: rings }, (_, i) => path(i / (rings - 1))), (t) => 0.105 + 0.03 * (1 - t) + 0.12 * Math.exp(-t * 14), [8, 6, 4][level], 0.85, () => 0, 0.85);
  for (let i = 0; i < [19, 13, 8][level]; i++) {
    // De la plus dressée à la plus pendante, dans le désordre : à toute finesse, la couronne reste ronde.
    const a = i * 2.39996, low = (i * 0.618 + 0.13) % 1, long = 3.3 + rand() * 0.5;
    s.frond({ at: top.clone(), dir: v(Math.cos(a), 1.25 - 1.5 * low, Math.sin(a)), long, wide: 1.05, cell: 'palme', steps: [6, 3, 3][level], droop: 1.75, fold: 0.55, shade: [0.42, 1], flex: [0, 1], dry: low > 0.88 ? 0.9 : 0, rank: i < 8 ? 2 : i < 13 ? 1 : 0 });
  }
  return s;
}

/** Touffe de bambous : des cannes qui s'écartent et ploient sous leur feuillage. */
function bamboo(level: number): Sculpt {
  const s = new Sculpt(v(0, 3.4, 0)), rand = rng(23), canes = 10, steps = [6, 4, 3][level];
  for (let i = 0; i < canes; i++) {
    const a = i * 2.39996, r = 0.1 + 0.34 * Math.sqrt(i / canes), tall = 5.2 + rand() * 2.2, bow = 0.9 + rand() * 1.3, out = v(Math.cos(a), 0, Math.sin(a));
    const path = (t: number) => out.clone().multiplyScalar(r + bow * t ** 2.4).setY(tall * Math.sin(t * 1.36) / 0.978);
    s.tube(Array.from({ length: steps }, (_, k) => path(k / (steps - 1))), (t) => 0.043 * (1 - 0.72 * t), level ? 3 : 6, 2, (t) => t * t * 0.4, 0.85);
    for (let k = 0; k < 11; k++) {
      const t = 0.34 + (0.66 * (k + rand() * 0.6)) / 11, turn = k * 2.4 + i, long = 0.95 * (1.15 - 0.4 * t), rise = 0.35 + rand() * 0.3, roll = (rand() - 0.5) * 1.2, rank = rankOf(k, 11, 6, 3);
      if (rank < level) continue;
      s.frond({ at: path(t), dir: v(Math.cos(turn), rise, Math.sin(turn)).addScaledVector(out, 0.5), long, wide: long * 0.5, cell: 'palme', steps: level === 2 ? 1 : 2, droop: 1.5, shade: [0.45 + 0.25 * t, 0.7 + 0.3 * t], flex: [0.3 * t, 1.1], roll, rank, grow: 0.8 });
    }
  }
  return s;
}

/** Palétuvier : perché sur ses racines, les pieds dans la vase, une cime basse et étalée. */
function mangrove(level: number): Sculpt {
  const s = new Sculpt(v(0, 3, 0)), rand = rng(29), fork = v(0.2, 2.5, 0.1), sides = [6, 4, 3][level];
  s.tube([v(0, 0.95, 0), v(0.05, 1.7, 0.03), fork], (t) => 0.16 - 0.04 * t, sides + 1, 0.5, () => 0, 0.75);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996 + rand() * 0.4, reach = 0.75 + rand() * 0.95, from = 0.85 + rand() * 0.75, rank = i < 7 ? 2 : i < 9 ? 1 : 0;
    if (rank < level) continue;
    s.tube([[0, 0.25, 0.45, 0.65, 0.82, 1], [0, 0.3, 0.55, 0.78, 1], [0, 0.4, 0.7, 1]][level].map((t) => v(Math.cos(a) * reach * Math.sin(t * 1.57), from * (1 - t ** 2.2) - 0.75 * t ** 3, Math.sin(a) * reach * Math.sin(t * 1.57))), (t) => 0.055 - 0.022 * t, level ? 3 : 5, 0.7, () => 0, 0.7, rank);
  }
  // De loin aussi, il faut des branches : sans elles, la cime flotte au-dessus du tronc.
  for (let i = 0; i < 5; i++) {
    const a = i * 2.2 + 0.6, out = v(Math.cos(a), 0, Math.sin(a)), long = 1.1 + rand() * 0.6;
    s.tube([0, 0.5, 1].map((t) => fork.clone().add(v(0, 0.9 * t ** 0.8, 0)).addScaledVector(out, long * t)), (t) => 0.075 - 0.05 * t, level === 2 ? 3 : 4, 0.5, (t) => t * 0.1, 0.6);
  }
  crown(s, level, rand, Array.from({ length: 5 }, (_, i) => {
    const a = i * 2.2 + 0.6, out = i ? 0.95 + 0.4 * ((i * 0.618) % 1) : 0.1;
    return { at: fork.clone().add(v(Math.cos(a) * out, 0.75 + (i ? 0.45 * ((i * 0.382) % 1) : 0.65), Math.sin(a) * out)), wide: 0.95, high: 0.55 };
  }), [10, 5, 3], 1, 0.9);
  return s;
}

export const SHAPES: Record<Species, { build(level: number): Sculpt; tall: number; wide: number; trunk: number }> = {
  geant: { build: giant, tall: 9.2, wide: 4.6, trunk: 0.34 },
  arborescente: { build: treeFern, tall: 4.4, wide: 2.6, trunk: 0.16 },
  palmier: { build: palm, tall: 7.6, wide: 3.9, trunk: 0.17 },
  bambou: { build: bamboo, tall: 7.4, wide: 2.9, trunk: 0.42 },
  paletuvier: { build: mangrove, tall: 4.6, wide: 2.7, trunk: 0.34 },
};

/** Arbre debout, qu'on peut entailler : pin de la plage ou arbre de la jungle. */
export interface Trunk {
  species: Species | 'pin';
  x: number; y: number; z: number;
  radius: number;
  size: number; high: number; yaw: number;
  /** Caché par le relief, au dernier examen. */
  hidden: boolean;
}

/** Passage à la troisième finesse, en portées `treeRange`. */
const FAR = 2.3;

interface Batch { /** Le bois, puis les feuilles : mêmes points, mêmes arbres. */ meshes: THREE.Mesh[]; geometries: THREE.InstancedBufferGeometry[]; spot: THREE.InstancedBufferAttribute; form: THREE.InstancedBufferAttribute; n: number; stamp: number }

/** Arbre frappé (son numéro) et force de la secousse. */
const struck: N = uniform(new THREE.Vector2(-1, 0));

/** Où poussent les arbres : toujours les mêmes, sauf là où le joueur a bâti. */
/** Ce qui pousse sur une île lointaine, selon son visage. */
const GROVES: Record<Face, Record<'geant' | 'arborescente' | 'palmier' | 'bambou' | 'paletuvier', number>> = {
  foret: { geant: 150, arborescente: 190, palmier: 16, bambou: 12, paletuvier: 0 }, dent: { geant: 74, arborescente: 110, palmier: 12, bambou: 0, paletuvier: 0 },
  croissant: { geant: 24, arborescente: 50, palmier: 16, bambou: 0, paletuvier: 0 }, table: { geant: 26, arborescente: 40, palmier: 18, bambou: 16, paletuvier: 0 },
  atoll: { geant: 0, arborescente: 0, palmier: 96, bambou: 0, paletuvier: 16 }, marais: { geant: 44, arborescente: 60, palmier: 10, bambou: 56, paletuvier: 80 },
};

export function plantJungle(rocks: readonly { x: number; z: number; radius: number }[], built: readonly { x: number; z: number }[], clear: readonly { x: number; z: number; radius: number }[] = []): Trunk[] {
  const out: Trunk[] = TREES.map((t) => ({ species: 'pin', x: t.x, y: heightAt(t.x, t.z), z: t.z, radius: 0.3, size: 1, high: 1, yaw: 0, hidden: false }));
  const fill = (species: Species, n: number, apart: number, seed: number, spot: (rand: () => number) => [number, number], fits: (x: number, z: number, h: number, r: number) => boolean) => {
    const rand = rng(seed), { trunk } = SHAPES[species];
    for (let i = 0, tries = 0; i < n && tries < n * 60; tries++) {
      const [x, z] = spot(rand), h = heightAt(x, z), chance = rand(), size = 0.78 + rand() * 0.5, yaw = rand() * 6.283, high = size * (0.88 + rand() * 0.3);
      if (!fits(x, z, h, chance) || slopeAt(x, z) > 0.62) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < (t.species === species ? apart : apart * 0.55))) continue;
      if (rocks.some((r) => Math.hypot(r.x - x, r.z - z) < r.radius + 0.4)) continue;
      out.push({ species, x, y: h, z, radius: trunk * size, size, high, yaw, hidden: false });
      i++;
    }
  };
  const anywhere = (rand: () => number): [number, number] => [(rand() - 0.5) * 2 * isle.reach, (rand() - 0.5) * 2 * isle.reach];
  if (isle.id === 'grande') {
    const mud = (rand: () => number): [number, number] => { const a = rand() * 6.283, r = Math.sqrt(rand()) * (MANGROVE.radius + 4); return [MANGROVE.x + Math.sin(a) * r, MANGROVE.z + Math.cos(a) * r]; };
    // Les bambous suivent la rivière et ferment la mangrove ; ils passent d'abord, la jungle prend le reste.
    fill('bambou', 46, 3.4, 421, (rand) => [rand() * 56 - 4, rand() * 86 - 10], (x, z, h) => { const [away] = river(x, z); return h > 0.7 && h < 7 && away > 5 && away < 15; });
    fill('bambou', 18, 3.4, 422, mud, (_x, _z, h) => h > 1.3 && h < 5);
    fill('paletuvier', 70, 3.1, 423, mud, (_x, _z, h, r) => h > -0.75 && h < 0.75 && r < 0.85);
    fill('geant', 270, 4.9, 411, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.35 + r * 0.5);
    fill('arborescente', 330, 3, 412, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.15 + r * 0.5);
    fill('palmier', 40, 4.2, 413, (rand) => { const x = (rand() - 0.5) * 118; return [x, shoreZ(x) - 5 - rand() * 14]; }, (_x, _z, h) => h > 0.9 && h < 4.5);
    fill('palmier', 16, 7, 424, anywhere, (x, z, h) => x > 20 && h > 2 && h < 7 && jungle(x, z, h) < 0.1);
    return out.filter((t) => !built.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1.5 + t.radius) && !clear.some((c) => Math.hypot(c.x - t.x, c.z - t.z) < c.radius));
  }
  if (isle.far) {
    const { face, shift } = isle.far, g = GROVES[face], beach = (rand: () => number): [number, number] => { const x = (rand() - 0.5) * 90; return [x, shoreZ(x) - 5 - rand() * 15]; };
    fill('paletuvier', g.paletuvier, 3.1, shift + 1, anywhere, (x, z, h, r) => h > -0.7 && h < 0.6 && calm(x, z) > 0.5 && r < 0.8);
    fill('bambou', g.bambou, 3.4, shift + 2, anywhere, (x, z, h) => h > 0.9 && h < 7 && beachMask(x, z) < 0.99 + (face === 'marais' ? 1 : 0) && jungle(x, z, h) < 0.6);
    fill('geant', g.geant, 4.8, shift + 3, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.35 + r * 0.5);
    fill('arborescente', g.arborescente, 2.9, shift + 4, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.15 + r * 0.5);
    fill('palmier', g.palmier, 4.2, shift + 5, face === 'atoll' ? anywhere : beach, (_x, _z, h) => h > 0.95 && h < 4.8);
    return out.filter((t) => ![...built.map((b) => ({ ...b, radius: 1.5 + t.radius })), ...clear].some((c) => Math.hypot(c.x - t.x, c.z - t.z) < c.radius));
  }
  fill('geant', 125, 4.7, 411, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.35 + r * 0.5);
  fill('arborescente', 160, 2.8, 412, anywhere, (x, z, h, r) => jungle(x, z, h) > 0.15 + r * 0.5);
  // Les palmiers bordent la plage et les clairières, jamais devant l'endroit du réveil.
  fill('palmier', 20, 4, 413, (rand) => { const x = (rand() - 0.5) * 76; return [x, shoreZ(x) - 11 - rand() * 14]; }, (x, z, h) => h > 1.5 && h < 5 && beachMask(x, z) > 0.2 && Math.abs(x) > 5);
  // Après coup, pour que les autres restent à leur place.
  return out.filter((t) => t.species === 'pin' || !built.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1.5 + t.radius));
}

export class Forest {
  readonly group = new THREE.Group();
  readonly collider: THREE.Mesh[] = [];
  /** Arbres envoyés à la carte graphique, sur le total. */
  shown = 0;
  /** Seules les espèces présentes ont des appels de dessin. */
  private readonly batches: Partial<Record<Species, Batch[]>>;
  /** Pour la carte d'ombre : bois de près, bois de loin, et une cime simplifiée à toute distance. */
  private readonly casters: Partial<Record<Species, Batch[]>>;
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  /** D'où l'on regarde (x, z). Pas `cameraPosition` : dans la carte d'ombre, ce serait le soleil. */
  private readonly watcher: N = uniform(new THREE.Vector2());
  private readonly order: number[];

  constructor(private readonly q: Quality, tex: Textures, readonly trunks: Trunk[], private readonly ground: (x: number, z: number) => number) {
    this.order = trunks.map((_, i) => i);
    const spot: N = attribute('spot', 'vec4'), form: N = attribute('form', 'vec4'), limb: N = attribute('limb', 'vec4');
    const c: N = cos(spot.w), s: N = sin(spot.w), spun = (p: N): N => vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)));
    const facing: N = spun(attribute('normal', 'vec3')), leaves = foliageMaterial(tex, form.z, facing), bark = barkMaterial(tex, form.z, facing, (positionGeometry as N).y.mul(form.y).max(0).toVertexStage());
    leaves.contextNode = leafShade(q);
    const root: N = attribute('root', 'vec4'), rank: N = root.w.floor(), grow: N = root.w.fract(), away: N = spot.xz.distance(this.watcher).toVar();
    // `first` et `second` : où en est le passage à la deuxième, puis à la troisième finesse, chacun achevé juste avant l'échange.
    const stand = (first: N, second: N): N => Fn(() => {
      const a: N = (first as N).toVar(), b: N = (second as N).toVar(), most: N = mix(grow.mul(0.5).mul(a), grow, b).add(1);
      const size: N = select(rank.lessThan(0.5), a.oneMinus(), select(rank.lessThan(1.5), grow.mul(0.5).mul(a).add(1).mul(b.oneMinus()), most));
      const p: N = spun(root.xyz.add((positionGeometry as N).sub(root.xyz).mul(size)).mul(form.xyx)).toVar(), h: N = p.y.max(0).toVar();
      // Le pied s'enfonce : sur une pente, un fût coupé au ras du sol resterait en l'air d'un côté.
      p.y.subAssign(select((positionGeometry as N).y.abs().lessThan(0.002), float(0.7), float(0)));
      // L'arbre entier plie, ses feuilles frémissent, les lianes balancent.
      const phase: N = spot.x.mul(0.35).add(spot.z.mul(0.21)), gust: N = gustAt(spot).toVar();
      // La rafale le couche, puis il revient en se balançant à son propre rythme.
      const lean: N = h.mul(h).mul(0.0014).mul(windForce).mul(gust.add(sin(time.mul(1.5).add(phase.mul(2.3))).mul(0.24).mul(gust))).toVar();
      const shiver: N = sin(time.mul(2.3).add(phase.mul(5)).add(p.x.mul(1.9)).add(p.z.mul(1.3))).mul(0.075).mul(gust).mul(limb.x).mul(windForce).toVar();
      const jolt: N = sin(time.mul(31)).mul(struck.y).mul(form.w.sub(struck.x).abs().lessThan(0.5).select(1, 0)).mul(h).mul(0.014);
      return spot.xyz.add(p).add(blown(lean, 0.1)).add(vec3(shiver.add(jolt), shiver.mul(0.7), shiver.mul(0.6)));
    })() as N;
    const rich = q.treeDetail >= 1, [near, far] = rich ? [q.treeRange, q.treeRange * FAR] : [0, q.treeRange];
    const one = float(1) as N, nil = float(0) as N;
    leaves.positionNode = bark.positionNode = stand(rich ? smoothstep(near * 0.55, near * 0.97, away) as N : one, smoothstep(far * 0.55, far * 0.97, away) as N);
    // L'ombre garde la même cime à toute distance : elle ne change jamais sous nos yeux.
    leaves.castShadowPositionNode = bark.castShadowPositionNode = stand(one, rich ? nil : one);

    const make = (species: Species, cast: boolean): Batch[] => [0, 1, 2].map((rank) => {
      const level = cast ? Math.min(1, rank) : rank;
      // Le mobile commence à la deuxième finesse.
      const shape = SHAPES[species].build(q.treeDetail < 1 ? Math.min(2, level + 1) : level), base = shape.build('bois'), crown = shape.build('feuilles');
      const n = trunks.filter((t) => t.species === species).length;
      const buffer = () => new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const batch: Batch = { geometries: [], spot: buffer(), form: buffer(), meshes: [], n: 0, stamp: -1 };
      for (const [index, material] of ([[base.index!, bark], [crown.index!, leaves]] as const).filter(([, m]) => !cast || (m === leaves) === (rank === 2))) {
        const geometry = new THREE.InstancedBufferGeometry(), mesh = new THREE.Mesh(geometry, material);
        geometry.instanceCount = 0;
        geometry.index = index;
        for (const [name, a] of Object.entries(base.attributes)) geometry.setAttribute(name, a);
        geometry.setAttribute('spot', batch.spot);
        geometry.setAttribute('form', batch.form);
        // Le tri se fait ici, arbre par arbre.
        mesh.frustumCulled = false;
        mesh.castShadow = cast;
        // Les troncs d'abord : ils cachent ce qui est derrière. Le feuillage lointain en dernier.
        mesh.renderOrder = material === bark ? -1 : level === 2 ? 1 : 0;
        mesh.receiveShadow = !cast;
        mesh.layers.set(cast ? CAST : DETAIL);
        batch.geometries.push(geometry);
        batch.meshes.push(mesh);
        this.group.add(mesh);
      }
      return batch;
    });
    const present = (Object.keys(SHAPES) as Species[]).filter((s) => trunks.some((t) => t.species === s));
    this.batches = Object.fromEntries(present.map((s) => [s, make(s, false)]));
    this.casters = Object.fromEntries(present.map((s) => [s, make(s, true)]));

    for (const t of trunks) {
      if (t.species === 'pin') continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(t.radius * 0.8, t.radius, 3.4, 6), new THREE.MeshBasicMaterial());
      post.position.set(t.x, t.y + 1.4, t.z);
      post.updateMatrixWorld(true);
      this.collider.push(post);
    }
  }

  /** Choisit ce qui sera dessiné, à l'écran et dans la carte d'ombre. Sans caméra : tout, de près, pour préparer les matériaux. */
  update(eye: THREE.Vector3, camera: THREE.Camera | null, dt: number, casting?: Casting): void {
    struck.value.y = struck.value.y < 0.004 ? 0 : struck.value.y * Math.exp(-dt * 3.4);
    const { trunks, q } = this;
    this.watcher.value.set(eye.x, eye.z);
    // La vue change peu d'un pas à l'autre : inutile d'examiner le relief à chaque image.
    const moved = this.last.distanceTo(eye) > 0.8;
    if (moved) for (const t of trunks) {
      if (t.species !== 'pin') t.hidden = hiddenByRelief(this.ground, eye, t.x, t.z, t.y + SHAPES[t.species].tall * t.high, SHAPES[t.species].wide * t.size * 0.8);
    }
    if (moved) {
      const away = trunks.map((t) => (t.x - eye.x) ** 2 + (t.z - eye.z) ** 2);
      this.order.sort((a, b) => away[a] - away[b]);
      this.last.copy(eye);
    }
    if (camera) this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const all = [...Object.values(this.batches), ...Object.values(this.casters)].flat();
    for (const b of all) b.n = 0;
    const stamps = all.map(() => 7);
    this.shown = 0;
    // Du plus proche au plus lointain : ce que cache un feuillage n'est pas calculé pour rien.
    for (const id of this.order) {
      const t = trunks[id];
      if (t.species === 'pin') continue;
      const shape = SHAPES[t.species], d = Math.hypot(t.x - eye.x, t.z - eye.z), tall = shape.tall * t.high;
      this.ball.center.set(t.x, t.y + tall * 0.55, t.z);
      this.ball.radius = Math.max(tall * 0.55, shape.wide * t.size) + 0.6;
      const { center, radius } = this.ball, put = (batch: Batch) => {
        const k = all.indexOf(batch), i = batch.n++ * 4;
        (batch.spot.array as Float32Array).set([t.x, t.y - 0.08, t.z, t.yaw], i);
        (batch.form.array as Float32Array).set([t.size, t.high, t.species === 'paletuvier' ? evergreen((id * 0.618) % 1) : (id * 0.618) % 1, id], i);
        stamps[k] = (stamps[k] * 31 + id) % 1000003;
      };
      // Même hors champ, un arbre dont l'ombre entre dans l'image va dans la carte.
      if (!casting || casting.reaches(center.x, center.y, center.z, radius)) {
        const [near, far, crown] = this.casters[t.species]!;
        put(d < q.treeRange ? near : far);
        put(crown);
      }
      if (camera && ((t.hidden && d > q.treeShade) || !this.frustum.intersectsSphere(this.ball))) continue;
      put(this.batches[t.species]![d < q.treeRange ? 0 : d < q.treeRange * FAR ? 1 : 2]);
      this.shown++;
    }
    all.forEach((b, k) => {
      for (const g of b.geometries) g.instanceCount = b.n;
      for (const m of b.meshes) m.visible = b.n > 0 || !camera;
      // Même choix qu'à l'image précédente : rien à renvoyer à la carte graphique.
      if (b.stamp === stamps[k]) return;
      b.stamp = stamps[k];
      b.spot.needsUpdate = b.form.needsUpdate = true;
    });
  }

  /** Arbre à portée de main devant `eye`, ou -1. */
  at(eye: THREE.Vector3, forward: THREE.Vector3): number {
    return this.trunks.findIndex((t) => {
      const x = t.x - eye.x, z = t.z - eye.z, d = Math.hypot(x, z);
      return d < 2 + t.radius && Math.abs(eye.y - 1.6 - t.y) < 2 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z)) > 0.75;
    });
  }

  /** Vrai si un tronc se dresse à moins de `reach` de ce point. */
  near(x: number, z: number, reach: number): boolean {
    this.plots ??= new Plots(this.trunks);
    return this.plots.near(x, z, reach);
  }
  private plots: Plots<Trunk> | null = null;
  trunkAt(x: number, z: number, reach: number): Trunk | null {
    this.plots ??= new Plots(this.trunks);
    return this.plots.hit(x, z, reach);
  }

  shake(id: number): void {
    if (this.trunks[id].species === 'pin') shakeTree(id);
    else struck.value.set(id, 1);
  }
}
