import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, exp, mix, normalWorldGeometry, normalize, positionWorld, property, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { WEST } from '../survival/climate';
import { GAP } from '../survival/voyage';
import { PAINT, airTone, ink, manner, spread } from './drawn';
import type { Isle } from './isle';
import { facing, toView } from './materials';
import { fogDensity, sunDir } from './sky';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Pitons au large, en style Dessin : des tours de roche dressées dans la mer, coiffées de verdure, que l'air bleuit avec la distance, et derrière elles
 * des montagnes en simple lavis. Un décor : on ne les atteint jamais. Un seul maillage, une seule matière, aucune ombre portée.
 */
export interface Spire { x: number; z: number; /** Rayon et hauteur du groupe, en mètres. */ wide: number; high: number; seed: number; /** Montagne lointaine : une pente, pas des tours. */ hill: boolean }

const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Marge gardée libre de part et d'autre du passage : on doit y voir la mer ouverte. */
const CLEAR = 0.24;
/** Les bornes de la barre : rien n'approche de là où le radeau peut aller. */
export const BEYOND = 80;

/** Cap de chaque passage : au couchant, au levant, ou les deux. */
export const gatesOf = (isle: Isle): number[] => (isle.way ? [isle.way] : [1, -1]).map((w) => Math.atan2(WEST[1] * w, WEST[0] * w));

/** Où se dressent les pitons : par petits groupes inégaux, hors d'atteinte du radeau, le passage laissé libre. */
export function spiresOf(isle: Isle): Spire[] {
  const own = isle.far ? isle.far.shift : isle.size, r = dice(own), out: Spire[] = [], gates = gatesOf(isle), half = Math.acos(GAP) * 0.6 + CLEAR;
  const free = (a: number, room: number) => gates.every((gate) => Math.abs(Math.atan2(Math.sin(a - gate), Math.cos(a - gate))) > half + room);
  for (let k = 0; k < 11; k++) {
    const a = ((k + (r() - 0.5) * 0.7) / 11) * Math.PI * 2, wide = 20 + r() * 20, far = isle.bar + BEYOND + wide + r() ** 1.3 * 190;
    const high = (30 + r() * 30) * (0.75 + far / 900);
    if (free(a, wide / far)) out.push({ x: Math.cos(a) * far, z: Math.sin(a) * far, wide, high, seed: k * 97 + own, hill: false });
    // Un compagnon plus bas, un peu en retrait.
    const b = a + 0.1 + r() * 0.1, near = far + 25 + r() * 60, small = wide * (0.4 + r() * 0.3);
    if (r() < 0.6 && free(b, small / near)) out.push({ x: Math.cos(b) * near, z: Math.sin(b) * near, wide: small, high: high * (0.35 + r() * 0.3), seed: k * 131 + 7, hill: false });
  }
  for (let k = 0; k < 7; k++) {
    const a = ((k + r() * 0.8) / 7) * Math.PI * 2, far = isle.bar + 480 + r() * 120, wide = 90 + r() * 90;
    if (free(a, wide / far)) out.push({ x: Math.cos(a) * far, z: Math.sin(a) * far, wide, high: 45 + r() * 55, seed: k * 57 + 3, hill: true });
  }
  return out;
}

/** Points et triangles d'un piton : `leaf` va de 0, roche nue, à 1, verdure ; il descend aussi en coulures depuis chaque sommet. */
export class Mason {
  readonly pos: number[] = [];
  readonly leaf: number[] = [];
  readonly index: number[] = [];

  /** Fût à pans : des anneaux empilés, en retrait à chaque corniche. */
  tower(x: number, z: number, wide: number, high: number, r: () => number): void {
    const sides = 7 + Math.floor(r() * 3), turn = r() * 6.3, out = Array.from({ length: sides }, () => 0.8 + r() * 0.36), rows: [number, number][] = [[-4, 1.12], [high * 0.04, 1.06]];
    let k = 1.02;
    for (let y = 0.1 + r() * 0.12; y < 0.86; y += 0.16 + r() * 0.16) {
      rows.push([high * y, k]);
      k -= 0.02 + r() * 0.07;
      rows.push([high * (y + 0.012), k]);
    }
    rows.push([high * 0.97, k * 0.97], [high, k * 0.86]);
    const start = this.pos.length / 3;
    for (const [y, s] of rows) for (let i = 0; i < sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2, d = wide * s * out[i] * (0.97 + r() * 0.06);
      this.pos.push(x + Math.cos(a) * d, y + (y > high * 0.9 ? (r() - 0.5) * high * 0.035 : 0), z + Math.sin(a) * d);
      this.leaf.push(1 - (high - y) / Math.min(high, 26));
    }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < sides; i++) {
      const a = start + j * sides + i, b = start + j * sides + ((i + 1) % sides);
      this.index.push(a, a + sides, b, b, a + sides, b + sides);
    }
    const top = this.pos.length / 3;
    this.pos.push(x, high * 1.015, z);
    this.leaf.push(1.2);
    for (let i = 0; i < sides; i++) this.index.push(start + (rows.length - 1) * sides + i, top, start + (rows.length - 1) * sides + ((i + 1) % sides));
    // Des arbres vus de loin : quelques boules serrées, débordant du sommet.
    for (let n = 3 + Math.floor(r() * 3 + wide * 0.35); n > 0; n--) {
      const a = r() * 6.3, d = Math.sqrt(r()) * wide * 0.8 * k;
      this.bush(x + Math.cos(a) * d, high * (0.99 + r() * 0.01), z + Math.sin(a) * d, 2 + r() * 3.2, r);
    }
  }

  private bush(x: number, y: number, z: number, size: number, r: () => number): void {
    const start = this.pos.length / 3, sides = 7;
    for (const [h, s] of [[-0.5, 0.7], [0.1, 1], [0.65, 0.7]]) for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + h, d = size * s * (0.8 + r() * 0.4);
      this.pos.push(x + Math.cos(a) * d, y + h * size * 0.9, z + Math.sin(a) * d);
      this.leaf.push(1.5 + h * 0.5);
    }
    this.pos.push(x, y + size * 0.95, z);
    this.leaf.push(2);
    for (let j = 0; j < 2; j++) for (let i = 0; i < sides; i++) {
      const a = start + j * sides + i, b = start + j * sides + ((i + 1) % sides);
      this.index.push(a, a + sides, b, b, a + sides, b + sides);
    }
    for (let i = 0; i < sides; i++) this.index.push(start + 2 * sides + i, start + 3 * sides, start + 2 * sides + ((i + 1) % sides));
  }

  /** Montagne : une crête douce, vue de face depuis l'île. */
  hill({ x, z, wide, high, seed }: Spire): void {
    const r = dice(seed), far = Math.hypot(x, z), tx = -z / far, tz = x / far, start = this.pos.length / 3, n = 22, wave = [r() * 6, r() * 6, r() * 6];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 - 1, y = high * (1 - t * t) ** 1.5 * (0.8 + 0.2 * Math.sin(t * 5 + wave[0]) + 0.1 * Math.sin(t * 13 + wave[1]) + 0.05 * Math.sin(t * 29 + wave[2]));
      for (const h of [-4, y]) {
        this.pos.push(x + tx * wide * t, h, z + tz * wide * t);
        this.leaf.push(0);
      }
      if (i < n) this.index.push(start + i * 2, start + i * 2 + 2, start + i * 2 + 1, start + i * 2 + 1, start + i * 2 + 2, start + i * 2 + 3);
    }
  }

  spire(s: Spire): void {
    if (s.hill) return this.hill(s);
    const r = dice(s.seed), many = 5 + Math.floor(r() * 3), a = r() * 6.3;
    this.tower(s.x, s.z, s.wide * 0.6, s.high, r);
    for (let k = 1; k < many; k++) {
      const turn = a + (k / (many - 1)) * 6.3 + r() * 0.5, d = s.wide * (0.5 + r() * 0.22);
      this.tower(s.x + Math.cos(turn) * d, s.z + Math.sin(turn) * d, s.wide * (0.3 + r() * 0.2), s.high * (0.25 + r() * 0.6), r);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 1));
    g.setIndex(this.index);
    // Des pans francs : chaque face garde sa propre lumière.
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  }
}

export function createSpires(tex: Textures, isle: Isle): THREE.Mesh {
  const mason = new Mason();
  for (const s of spiresOf(isle)) mason.spire(s);
  const m = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), 'peint'), face: N = property('vec3', 'peintPiton'), air: N = property('vec3', 'peintLoin');
  // Elle fait sa propre brume : celle du jeu efface tout au bout de la carte, et les pitons s'y tiennent.
  m.fog = false;
  m.colorNode = Fn(() => {
    const p: N = (positionWorld as N).toVar(), n: N = (normalWorldGeometry as N).toVar(), shoot = facing(p, n), leaf: N = attribute('leaf', 'float');
    const shot = shoot(tex.paint!.stone, 0.021, undefined, (s) => vec2(s.x, s.z.oneMinus())), stroke: N = shot.value.g.mul(2).toVar();
    // De grandes coulures sombres descendent des corniches.
    const run: N = spread((texture(tex.noise, vec2(p.x.add(p.z).mul(0.035), p.y.mul(0.004))) as N).r).toVar(), patch: N = spread((texture(tex.noise, p.xz.mul(0.03).add(p.y.mul(0.021))) as N).g);
    const rock: N = mix(vec3(0.13, 0.17, 0.27), mix(vec3(0.36, 0.39, 0.45), vec3(0.62, 0.6, 0.56), smoothstep(0.95, 1.45, stroke)), smoothstep(0.35, 1.05, stroke.sub(run.mul(0.35)).add(0.15)));
    const green: N = mix(vec3(0.07, 0.25, 0.1), vec3(0.3, 0.5, 0.11), smoothstep(0.2, 0.9, patch.mul(0.6).add(n.y.mul(0.5))));
    const grown: N = smoothstep(0.62, 0.74, leaf.add(run.sub(0.5).mul(0.6)).add(stroke.sub(1).mul(0.25))).max(smoothstep(0.55, 0.75, n.y.add(patch.sub(0.5).mul(0.4))).mul(smoothstep(4, 9, p.y)));
    face.assign((mix(n.sub(shot.normal.mul(1.1)), n, grown) as N).normalize());
    // Le pied, battu par l'eau : une bande sombre, puis l'écume.
    const tone: N = mix(mix(rock, green, grown), ink('#3d5a62'), smoothstep(3.2, 1.4, p.y.add(run)).mul(0.7)).toVar();
    tone.assign(mix(tone, vec3(0.8, 0.88, 0.9), smoothstep(0.9, 0.5, p.y.add(patch.mul(0.5)))));
    // L'air du large : plus épais au ras de l'eau et sous la pluie.
    const to: N = p.sub(cameraPosition).toVar(), far: N = to.length(), low: N = exp(p.y.max(0).div(-24)).mul(0.9).add(0.72);
    const veil: N = exp(far.mul(fogDensity).mul(low).mul(1.35).add(smoothstep(420, 800, far).mul(1.5)).negate()).oneMinus().toVar();
    air.assign((airTone(normalize(to), sunDir, smoothstep(0.4, 0.95, veil)) as N).mul(0.8).add(PAINT.mid.mul(0.2)).mul(veil));
    return tone.mul(veil.oneMinus());
  })() as N;
  m.normalNode = toView(face);
  m.emissiveNode = air;
  const mesh = new THREE.Mesh(mason.build(), m);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
