import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BaseId, Matter } from '../craft/matter';
import { kindOf, placeFor, shelterState, slotOf, type ShelterKind, type ShelterState } from '../craft/shelter';
import { daub, lattice, type Items } from './items';
import { heightAt } from './terrain';
import type { Bare } from './zones';

export interface Structure {
  matter: Matter;
  x: number;
  z: number;
  yaw: number;
  /** Pièces ajoutées sur place, dans l'ordre. */
  parts?: Matter[];
  /** Hauteur où un toit s'appuie au rocher. */
  high?: number;
}

/** Demi-largeur et demi-profondeur au sol, et hauteur des murs. */
const SIZE: Record<ShelterKind, [number, number, number]> = { roche: [1.35, 1, 1.75], tente: [1.35, 0.9, 1.55], cabane: [1.45, 1.35, 2.05] };
const RIDGE = 2.75;
/** Épaisseur d'épaule : on ne traverse pas un mur, on ne s'y colle pas non plus. */
const SHOULDER = 0.34;

const FOOT = 0.55;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Murs dans l'ordre de pose, en (x, z) locaux ; l'entrée (+z) reste ouverte. */
function sides(kind: ShelterKind): [THREE.Vector2, THREE.Vector2][] {
  const [w, d] = SIZE[kind], p = (x: number, z: number) => new THREE.Vector2(x, z);
  const left: [THREE.Vector2, THREE.Vector2] = [p(-w, -d), p(-w, d)], right: [THREE.Vector2, THREE.Vector2] = [p(w, d), p(w, -d)];
  return kind === 'cabane' ? [[p(w, -d), p(-w, -d)], left, right] : [left, right];
}

/** Ce que le naufragé a bâti : foyers et abris, conservés d'une partie à l'autre. */
export class Camp {
  readonly group = new THREE.Group();
  readonly built: Structure[] = [];
  private readonly bodies = new Map<Structure, THREE.Group>();

  /** `clear` reçoit le sol occupé, à chaque changement. */
  constructor(private readonly items: Items, private readonly clear: (ground: Bare[]) => void) {}

  place(s: Structure): void {
    this.built.push(s);
    this.raise(s);
    this.settle();
  }

  private settle(): void {
    this.clear(this.built.map((s) => ({ x: s.x, z: s.z, radius: kindOf(s.matter) ? 1.75 : 0.75 })));
  }

  /** (Re)construit l'image d'un ouvrage. */
  private raise(s: Structure): void {
    this.fell(s);
    const o = kindOf(s.matter) ? this.shelter(s) : this.hearth(s.matter);
    o.position.set(s.x, heightAt(s.x, s.z), s.z);
    o.rotation.y = s.yaw;
    o.traverse((c) => (c.castShadow = c.receiveShadow = true));
    this.group.add(o);
    this.bodies.set(s, o);
  }

  private fell(s: Structure): void {
    const o = this.bodies.get(s);
    if (!o) return;
    this.group.remove(o);
    // Les matériaux sont partagés avec les objets ; seules les géométries bâties ici s'effacent.
    o.traverse((c) => c.userData.own && (c as THREE.Mesh).geometry.dispose());
    this.bodies.delete(s);
  }

  hearthNear(x: number, z: number, reach: number): Structure | null {
    return this.built.find((s) => s.matter.plan === 'foyer' && Math.hypot(s.x - x, s.z - z) < reach) ?? null;
  }

  /** Abri le plus proche, même inachevé. */
  shelterNear(x: number, z: number, reach: number): Structure | null {
    let best: Structure | null = null, least = reach;
    for (const s of this.built) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (kindOf(s.matter) && d < least) [best, least] = [s, d];
    }
    return best;
  }

  state(s: Structure): ShelterState {
    return shelterState(s.matter, s.parts ?? []);
  }

  /** Sous un toit, à (x, z) : l'état de cet abri, sinon null. */
  roofOver(x: number, z: number, reach: number): ShelterState | null {
    const s = this.shelterNear(x, z, reach), state = s && this.state(s);
    return state?.roof ? state : null;
  }

  /** Ajoute une pièce ; rend celle qu'elle remplace. */
  fit(s: Structure, m: Matter): Matter | null {
    const parts = (s.parts ??= []), at = placeFor(s.matter, parts, m);
    if (at === null) return null;
    const old = at < 0 ? null : parts[at];
    if (at < 0) parts.push(m);
    else parts[at] = m;
    this.raise(s);
    return old;
  }

  /** Défait la dernière pièce, puis l'ouvrage lui-même ; rend ce qui a été repris. */
  undo(s: Structure): Matter {
    const last = s.parts?.pop();
    if (last) {
      this.raise(s);
      return last;
    }
    this.fell(s);
    this.built.splice(this.built.indexOf(s), 1);
    this.settle();
    return s.matter;
  }

  /** Repousse un corps hors des murs. Modifie `p`. */
  block(p: THREE.Vector3): void {
    for (const s of this.built) {
      const kind = kindOf(s.matter), dx = p.x - s.x, dz = p.z - s.z;
      if (!kind || Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw), walls = (s.parts ?? []).filter((m) => slotOf(m) === 'mur').length;
      const at = new THREE.Vector2(dx * c - dz * n, dx * n + dz * c);
      for (const [a, b] of sides(kind).slice(0, walls)) {
        const ab = b.clone().sub(a), t = Math.min(1, Math.max(0, at.clone().sub(a).dot(ab) / ab.lengthSq()));
        const off = at.clone().sub(a.clone().addScaledVector(ab, t)), d = off.length();
        if (d < SHOULDER && d > 1e-4) at.addScaledVector(off, (SHOULDER - d) / d);
      }
      p.x = s.x + at.x * c + at.y * n;
      p.z = s.z - at.x * n + at.y * c;
    }
  }

  /** Matière du contenu qui tient un rôle, à défaut la première de la liste. */
  private pick(m: Matter, ids: BaseId[]): BaseId {
    return ids.find((id) => m.content[id]) ?? ids[0];
  }

  private hearth(m: Matter): THREE.Group {
    const g = new THREE.Group(), stone = this.items.looks[this.pick(m, ['pierre', 'silex', 'cuivre'])];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, s = new THREE.Mesh(stone.geo, stone.mat);
      s.position.set(Math.cos(a) * 0.5, -0.02, Math.sin(a) * 0.5);
      s.rotation.y = i * 2.1;
      s.scale.setScalar(1.15 + (i % 3) * 0.16);
      g.add(s);
    }
    g.add(this.own(new THREE.SphereGeometry(0.46, 18, 8).scale(1, 0.12, 1), 'argile'));
    return g;
  }

  private own(geometry: THREE.BufferGeometry, look: BaseId): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.items.looks[look].mat);
    mesh.userData.own = true;
    return mesh;
  }

  private shelter(s: Structure): THREE.Group {
    const g = new THREE.Group(), kind = kindOf(s.matter)!, parts = s.parts ?? [];
    const [w, d, h] = SIZE[kind], high = s.high ?? 2.05;
    const roof = parts.find((m) => slotOf(m) === 'toit') ?? (kind === 'cabane' ? null : s.matter);
    const poles: THREE.BufferGeometry[] = [];
    const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const along = b.clone().sub(a);
      const turn = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), along.clone().normalize());
      poles.push(new THREE.CylinderGeometry(r * 0.8, r, along.length(), 7).applyQuaternion(turn).translate(...a.clone().addScaledVector(along, 0.5).toArray()));
    };
    if (kind === 'roche') {
      for (const x of [-1, 1]) pole(v(x * (w - 0.1), -0.5, d), v(x * (w - 0.13), 1.62, d - 0.04), 0.042);
      pole(v(-w - 0.1, 1.6, d - 0.04), v(w + 0.1, 1.58, d - 0.04), 0.04);
      for (const x of [-1, 0, 1]) pole(v(x * (w - 0.15), high, -d - 0.15), v(x * (w - 0.12), 1.52, d + 0.22), 0.032);
      this.cover(g, roof!, v(0, high + 0.03, -d - 0.15), v(0, 1.55, d + 0.25), w * 2 + 0.15);
    } else if (kind === 'tente') {
      for (const x of [-1, 1]) {
        pole(v(x * 1.25, -0.2, 0.75), v(x * 1.2, 1.85, -0.05), 0.045);
        pole(v(x * 1.25, -0.2, -1.5), v(x * 1.2, 1.85, 0.05), 0.04);
      }
      pole(v(-1.45, 1.78, 0), v(1.45, 1.78, 0), 0.045);
      this.cover(g, roof!, v(0, 1.84, 0.02), v(0, -0.01, -1.5), 2.7);
    } else {
      for (const x of [-1, 1]) {
        for (const z of [-1, 1]) pole(v(x * w, -0.6, z * d), v(x * w, h + 0.06, z * d), 0.06);
        pole(v(x * w, h, -d - 0.12), v(x * w, h, d + 0.12), 0.05);
        // Contrevents de l'ossature.
        pole(v(x * w, 0.05, -d), v(x * w, h * 0.75, -d + 0.75), 0.03);
        pole(v(x * w, h, 0), v(0, RIDGE, 0), 0.035);
      }
      for (const z of [-1, 1]) {
        pole(v(-w - 0.12, h, z * d), v(w + 0.12, h, z * d), 0.05);
        for (const x of [-1, 1]) pole(v(x * (w + 0.18), h - 0.08, z * d), v(-x * 0.05, RIDGE + 0.05, z * d), 0.038);
      }
      pole(v(0, RIDGE, -d - 0.25), v(0, RIDGE, d + 0.25), 0.05);
      if (roof) for (const x of [-1, 1]) this.cover(g, roof, v(0, RIDGE + 0.05, 0), v(x * (w + 0.35), h - 0.12, 0), d * 2 + 0.55);
      if (roof) {
        // Pignons, fermés de la même matière.
        const gable = new THREE.PlaneGeometry(1, 1, 16, 8), p = gable.attributes.position, tall = RIDGE - h + 0.02;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i), y = p.getY(i) + 0.5;
          p.setXYZ(i, u * 2 * (w + 0.12) * (1 - y), h - 0.04 + y * tall, 0.02 * Math.sin(u * 23 + y * 7));
        }
        gable.computeVertexNormals();
        g.add(this.own(mergeGeometries([-d - 0.04, d + 0.04].map((z) => gable.clone().translate(0, 0, z))), this.pick(roof, ['toile', 'peau', 'fougere'])));
      }
    }
    g.add(this.own(mergeGeometries(poles), 'bois'));

    const walls = parts.filter((m) => slotOf(m) === 'mur'), places = sides(kind);
    walls.forEach((m, i) => {
      const [a, b] = places[i], long = a.distanceTo(b) - 0.1, panel = new THREE.Group();
      // Le pied s'enfonce assez pour suivre un sol en pente.
      panel.position.set((a.x + b.x) / 2, -FOOT, (a.y + b.y) / 2);
      panel.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      panel.add(this.own(lattice(long, h + FOOT, 8, 21, 0.02), 'bois'));
      if (m.plan === 'mur') panel.add(this.own(daub(long, h + FOOT), 'argile'));
      g.add(panel);
    });
    const bed = parts.find((m) => m.plan === 'litiere');
    if (bed || kind === 'tente') {
      const thick = bed ? 0.17 : 0.09, look = this.pick(bed ?? s.matter, ['fougere', 'peau', 'toile']);
      const pad = new THREE.SphereGeometry(1, 24, 9).scale(0.98, thick, 0.5).translate(0, 0.02, kind === 'tente' ? -0.45 : -d + 0.62);
      // Épouse la pente du sol.
      const p = pad.attributes.position, c = Math.cos(s.yaw), n = Math.sin(s.yaw), base = heightAt(s.x, s.z);
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + heightAt(s.x + p.getX(i) * c + p.getZ(i) * n, s.z - p.getX(i) * n + p.getZ(i) * c) - base);
      pad.computeVertexNormals();
      g.add(this.own(pad, bed ? look : 'fougere'));
    }
    return g;
  }

  /** Couverture tendue de `a` à `b`, large de `wide` : une épaisseur, deux, puis scellée de poix. */
  private cover(g: THREE.Group, roof: Matter, a: THREE.Vector3, b: THREE.Vector3, wide: number): void {
    const look = this.pick(roof, ['toile', 'peau', 'fougere']), down = b.clone().sub(a);
    const across = Math.abs(down.x) > Math.abs(down.z) ? v(0, 0, 1) : v(1, 0, 0);
    const up = across.clone().cross(down).normalize();
    if (up.y < 0) up.negate();
    const layer = (from: number, to: number, lift: number, spread: number, seed: number, mat: BaseId) => {
      const geo = new THREE.PlaneGeometry(1, 1, 26, 20), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), t = from + (0.5 - p.getY(i)) * (to - from);
        const sag = -Math.sin(t * Math.PI) * 0.09 + Math.sin(u * 19 + t * 5 + seed) * 0.018 + Math.sin(t * 23 + seed) * 0.013;
        const ragged = mat !== 'resine' && t > to - 0.03 ? 0.05 * Math.sin(u * 41 + seed) : 0;
        const at = a.clone().addScaledVector(down, t + ragged).addScaledVector(across, u * wide * spread * (1 + 0.025 * Math.sin(t * 31))).addScaledVector(up, lift + sag);
        p.setXYZ(i, at.x, at.y, at.z);
      }
      geo.computeVertexNormals();
      g.add(this.own(geo, mat));
    };
    layer(0, 1, 0, 1, 0, look);
    if (roof.plan === 'toitepais' || roof.plan === 'toitetanche') {
      // Deux rangs qui se chevauchent, comme des tuiles.
      layer(0.42, 1.05, 0.055, 1.03, 2, look);
      layer(-0.03, 0.55, 0.095, 1.03, 4, look);
    }
    if (roof.plan === 'toitetanche') {
      for (const [t, lift, seed] of [[0.03, 0.12, 4], [0.5, 0.12, 4], [0.96, 0.08, 2]]) layer(t - 0.03, t + 0.03, lift, 1.03, seed, 'resine');
    }
    // Lattes qui plaquent la couverture.
    const slats = [0.3, 0.75].map((t) => {
      const c = a.clone().addScaledVector(down, t).addScaledVector(up, (roof.plan === 'toit' || roof.plan === 'abri' ? 0.03 : 0.12) - Math.sin(t * Math.PI) * 0.09);
      return new THREE.CylinderGeometry(0.017, 0.02, wide * 0.98, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), across)).translate(c.x, c.y, c.z);
    });
    g.add(this.own(mergeGeometries(slats), 'bois'));
  }
}
