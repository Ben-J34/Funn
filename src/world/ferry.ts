import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Foot } from './contact';
import type { Items } from './items';
import { board, type Solid } from './solids';
import { CANOE } from './stall';
import { heightAt } from './terrain';
import { seaAt } from './tide';
import { wind } from './wind';

/**
 * La pirogue des voisins : une coque à balancier, un mât, une voile à la couleur de leur île. Elle vient du large tout droit, se tire sur le sable, repart.
 * Une seule pour toute la partie, créée au démarrage : aucune matière en cours de route. Qui vient et pourquoi : `survival/callers.ts` et `hamlet.ts`.
 */
export interface Port {
  /** Le bord de l'eau, et le cap du large. */
  x: number; z: number; dx: number; dz: number;
  /** Où l'on pose le pied à terre. */
  ax: number; az: number;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Du bord de l'eau au milieu de la coque tirée au sec, et de là au sable où l'on marche. */
const HAULED = 1.5, ASHORE = 1.9;
/** Où commence le large : au-delà, la voile n'est plus là. */
export const OFFING = 170;
/** Où l'on se tient à bord, et le fond de la coque. */
const SEAT = -1.3, FLOOR = 0.13;

/** Voile triangulaire, creusée par le vent : une antenne en biais, la pointe basse vers l’avant, l’arrière dégagé pour qui mène. */
const SAIL = (() => {
  const a = v(1.35, 0.72, 0), b = v(-1.15, 3.7, 0), c = v(-0.78, 1.66, 0), N = 9, at: number[] = [], uv: number[] = [], index: number[] = [], p = v(0, 0, 0);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const s = i / N, t = j / N, edge = a.clone().lerp(b, s), foot = a.clone().lerp(c, s);
    p.copy(edge).lerp(foot, t);
    at.push(p.x, p.y, 0.42 * Math.sin(Math.PI * Math.min(1, s * 0.9 + 0.05)) * Math.sin(Math.PI * (0.12 + 0.76 * t)) * s);
    uv.push(p.x * 0.5, p.y * 0.5);
    if (i < N && j < N) {
      const k = i * (N + 1) + j;
      index.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
})();
const spar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 4, r, 7);
const SPARS = mergeGeometries([spar(v(0.12, 0, 0), v(0.12, 2.75, 0), 0.042), spar(v(1.42, 0.66, 0.02), v(-1.22, 3.78, 0.02), 0.028)]);

export class Ferry {
  readonly group = new THREE.Group();
  private readonly sail: THREE.Mesh;
  private readonly kin = { tint: new THREE.Vector3(1, 1, 1), glow: new THREE.Vector3() };
  private port: Port | null = null;
  /** Distance au rivage, en mètres, et cap de la proue. */
  off = OFFING;
  private yaw = 0;
  private clock = 0;
  /** Corps dur de la coque, tant qu'elle est sur le sable. */
  readonly shell: { x: number; z: number; solids: Solid[] } = { x: 0, z: 0, solids: [] };

  constructor(items: Items) {
    const { bois, toile } = items.looks, mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      this.group.add(o);
      return o;
    };
    mesh(CANOE, bois.mat);
    mesh(SPARS, bois.mat);
    this.sail = mesh(SAIL, toile.mat);
    this.sail.userData.kin = this.kin;
    this.group.visible = false;
  }

  get out(): boolean {
    return !!this.port;
  }
  get beached(): boolean {
    return !!this.port && this.off <= 0;
  }

  sight(port: Port, colour: readonly [number, number, number], off: number): void {
    this.port = port;
    this.off = off;
    this.kin.tint.set(...colour);
    // La coque regarde la terre en venant ; `yaw` tourne x vers le cap.
    this.yaw = Math.atan2(port.dz, -port.dx);
    this.group.visible = true;
  }
  gone(): void {
    this.port = null;
    this.group.visible = false;
    this.shell.solids = [];
  }

  /** `off` mètres du bord ; `homeward` : la proue tourne vers le large. */
  move(dt: number, off: number, homeward: boolean, drift = 0): void {
    const { port: p, group: g } = this;
    if (!p) return;
    const sat = this.beached;
    this.off = off;
    this.clock += dt;
    const t = this.clock, away = Math.max(0, off) + HAULED, x = p.x + p.dx * away - p.dz * drift, z = p.z + p.dz * away + p.dx * drift, sea = seaAt(x, z), ground = heightAt(x, z);
    const want = homeward ? Math.atan2(-p.dz, p.dx) : Math.atan2(p.dz, -p.dx), turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    // Elle ne vire qu'une fois à flot, et sans se presser.
    if (off > 2) this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * 0.55);
    const free = Math.min(1, Math.max(0, off) / 5);
    g.position.set(x, Math.max(sea - 0.1 + 0.1 * free * Math.sin(t * 0.9 + 1), ground + 0.02), z);
    g.rotation.set(0.05 * free * Math.sin(t * 0.8), this.yaw, (1 - free) * 0.05 + 0.04 * free * Math.sin(t * 0.67 + 2), 'YXZ');
    this.sail.rotation.y = 0.35 * Math.sin(Math.atan2(-wind.z, wind.x) - this.yaw) + 0.05 * Math.sin(t * 1.7);
    if (this.beached && !sat) {
      const [ax, az] = this.at(-2.5), [bx, bz] = this.at(2.5), y = g.position.y + 0.3, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      this.shell.x = x;
      this.shell.z = z;
      this.shell.solids = [board([ax, y, az], [bx, y, bz], [s, 0, c], 0.75, 0.8)];
    } else if (!this.beached) this.shell.solids = [];
  }
  /** Un point de la coque, compté depuis son milieu vers la proue. */
  private at(along: number, side = 0): [number, number] {
    const { x, z } = this.group.position, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return [x + c * along + s * side, z - s * along + c * side];
  }
  /** La place de qui mène, et vers où regarder. */
  get seat(): { x: number; z: number; yaw: number } {
    const [x, z] = this.at(SEAT);
    return { x, z, yaw: this.yaw + Math.PI / 2 };
  }
  get step(): { x: number; z: number } {
    return { x: this.port!.ax, z: this.port!.az };
  }
  /** Le fond de la coque, pour les pieds de qui est à bord. */
  deckAt(x: number, z: number): number | null {
    if (!this.port) return null;
    const { position: o } = this.group, s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = x - o.x, dz = z - o.z;
    return Math.abs(dx * c - dz * s) < 2.3 && Math.abs(dx * s + dz * c) < 0.34 ? o.y + FLOOR : null;
  }
  *feet(): Generator<Foot> {
    if (this.beached) yield { x: this.group.position.x, z: this.group.position.z, w: 2.3, d: 0.42, yaw: this.yaw };
  }
}

/** Au plus loin de l'eau, le premier pas sur la terre ferme. */
const WADE = 11;
/** Caps essayés depuis un point du rivage, du plus droit au plus en biais. */
const CAPS = [0, 0.18, -0.18, 0.36, -0.36, 0.55, -0.55, 0.75, -0.75, 0.95, -0.95];

/**
 * Où tirer une pirogue près de `(x, z)` : un bord de mer d'où le large est libre tout droit, et du sable derrière. Une étape par rayon examiné.
 * `free` : places déjà prises (radeau, pontons, ouvrages).
 */
export function* harbour(x: number, z: number, free: (x: number, z: number) => boolean, reach = 120): Generator<number, Port[]> {
  const found: (Port & { cost: number })[] = [];
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a);
    let n = 0;
    for (let r = 4; r < reach; r += 1.5) {
      n++;
      if (heightAt(x + sx * r, z + sz * r) > -0.05) continue;
      const wx = x + sx * (r - 0.75), wz = z + sz * (r - 0.75);
      // La première eau rencontrée n'est pas forcément la mer : on ne garde que ce qui s'ouvre sur le large.
      for (const k of CAPS) {
        const dx = Math.sin(a + k), dz = Math.cos(a + k), up = (d: number) => heightAt(wx - dx * d, wz - dz * d);
        // La terre ferme : derrière un cordon de sable, un creux mouillé peut encore la séparer de l'eau.
        let foot = ASHORE;
        while (foot < WADE && (up(foot) < 0.42 || up(foot + 1.2) < 0.42 || up(foot + 2.4) < 0.42)) foot += 0.6, n += 3;
        const ax = wx - dx * foot, az = wz - dz * foot, h = up(foot);
        if (foot >= WADE || h > 1.6 || !free(wx + dx * HAULED, wz + dz * HAULED) || !free(ax, az)) continue;
        let clear = true;
        for (let d = 5; clear && d < OFFING; d += d < 40 ? 1.5 : 5) {
          n++;
          clear = heightAt(wx + dx * d, wz + dz * d) < -0.28;
        }
        if (!clear) continue;
        found.push({ x: wx, z: wz, dx, dz, ax, az, cost: r + Math.abs(k) * 4 });
        break;
      }
      break;
    }
    yield n;
  }
  return found.sort((p, q) => p.cost - q.cost);
}
