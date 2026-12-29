import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cameraPosition, float, fract, mix, positionLocal, positionWorld, sin, smoothstep, texture, time, uniform } from 'three/tsl';
import { draw } from '../survival/eras';
import { REST, oreOf, veins, wealth, type Lode } from '../survival/lodes';
import type { BaseId } from '../craft/matter';
import type { Camp } from './camp';
import type { Forest } from './forest';
import { HEARTH, RUINS, VOLCANO } from './grande';
import { isle } from './isle';
import { heart, plan } from './large';
import type { Items } from './items';
import { rockMaterial } from './materials';
import { rockGeometry } from './rocks';
import { daylight } from './sky';
import { rod } from './solids';
import { WORLD_SIZE, heightAt, slopeAt } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Les filons tels qu'on les voit : un affleurement que traverse une veine de couleur, et qui jette un éclat au loin. */
export interface Vein { lode: Lode; ore: BaseId; left: number; x: number; y: number; z: number }

const TINTS: Partial<Record<BaseId, [stone: number[], glint: number[]]>> = {
  minerai: [[0.05, 0.36, 0.22], [0.3, 1, 0.7]], lourde: [[0.42, 0.44, 0.48], [0.9, 0.95, 1.1]], rouge: [[0.5, 0.11, 0.045], [1, 0.45, 0.25]],
};
const SIDES = Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785), Math.sin(i * 0.785)]);
/** Au-delà, l'affleurement n'est plus dessiné. */
const FAR = 120;

export class Veins {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.Mesh[];
  private readonly shells: (Camp['asides'][number] | null)[];
  private readonly slots: (Lode | null)[];
  private seed = 0;
  private look = 0;

  constructor(tex: Textures, private readonly items: Items, private readonly camp: Camp, private readonly forest: Forest) {
    // Un bloc fendu, et deux éclats à son pied.
    const shape = mergeGeometries([rockGeometry(211, 9).scale(0.78, 0.95, 0.66).translate(0, 0.34, 0), rockGeometry(212, 5).scale(0.36, 0.3, 0.32).translate(0.72, 0.02, 0.28), rockGeometry(213, 5).scale(0.28, 0.24, 0.3).translate(-0.62, 0, 0.44)]);
    const skin = rockMaterial(tex), p: N = positionLocal;
    const own = (k: 'stone' | 'glint'): N => (uniform(new THREE.Vector3()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }) => object.userData[k] as THREE.Vector3);
    const much: N = (uniform(1) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }) => object.userData.much as number);
    // La veine : une nappe oblique et ondulée ; une seconde, plus mince, la recoupe.
    const warp: N = (texture(tex.noise, p.xy.mul(0.31).add(p.z.mul(0.19))) as N).toVar(), grain: N = (texture(tex.noise, p.zy.mul(1.7).add(p.x)) as N).g.toVar();
    const sheet = (at: N, wide: number): N => smoothstep(wide, wide * 0.45, at.abs());
    const main: N = sheet(p.y.sub(0.42).add(p.x.mul(0.62)).add(warp.r.sub(0.5).mul(0.9)), 0.17), thin: N = sheet(p.y.sub(0.5).sub(p.x.mul(0.9)).add(warp.g.sub(0.5).mul(0.8)), 0.055);
    const vein: N = main.max(thin).mul(smoothstep(0.22, 0.42, grain.add(0.12))).mul(much).toVar();
    skin.colorNode = mix(skin.colorNode as N, own('stone').mul(grain.mul(1.1).add(0.45)).mul(tex.paint ? 1 : 0.42), vein);
    // Facettes : chacune s'allume à son tour, selon d'où l'on regarde.
    const cell: N = (texture(tex.noise, p.xy.mul(3.3).add(p.z.mul(2.1))) as N).r, view: N = (cameraPosition as N).sub(positionWorld).normalize();
    const spark: N = smoothstep(0.9, 1, sin(fract(cell.mul(7)).mul(31).add(view.x.mul(9)).add(view.z.mul(7)).add(time.mul(0.35)))).mul(smoothstep(0.5, 0.62, cell));
    skin.emissiveNode = own('glint').mul(vein).mul(spark.mul(1.5).add(0.05)).mul((daylight as N).mul(0.85).add(float(0.12)));
    this.bodies = Array.from({ length: veins(isle.seed, isle.id) }, () => {
      const o = new THREE.Mesh(shape, skin);
      Object.assign(o.userData, { stone: new THREE.Vector3(1, 1, 1), glint: new THREE.Vector3(1, 1, 1), much: 1 });
      o.castShadow = o.receiveShadow = true;
      o.visible = false;
      return o;
    });
    this.shells = this.bodies.map(() => null);
    this.slots = this.bodies.map(() => null);
    this.group.add(...this.bodies);
  }

  /** Ouvre les filons de cette partie, là où on les avait laissés. */
  open(seed: number, saved: (Lode | null)[]): void {
    this.seed = seed;
    for (const i of this.slots.keys()) {
      this.slots[i] = saved[i] ?? this.sprout(i);
      this.show(i);
    }
    this.weed();
  }
  save(): (Lode | null)[] {
    return this.slots.map((l) => l && { ...l, taken: +l.taken.toFixed(2) });
  }

  private wealth(l: Lode): number {
    return wealth(this.seed, isle.id, l.n);
  }

  /** Un affleurement neuf : sur une pente, loin des autres et de ce que l'on a bâti. */
  private sprout(n: number): Lode | null {
    const ore = oreOf(this.seed, isle.id, n), half = WORLD_SIZE * 0.44;
    let best: Lode | null = null, top = -Infinity;
    for (let i = 0, found = 0; i < 2400 && found < 30; i++) {
      const x = (draw(this.seed, 5000 + n * 7, i) - 0.5) * 2 * half, z = (draw(this.seed, 5003 + n * 7, i) - 0.5) * 2 * half, h = heightAt(x, z), slope = slopeAt(x, z);
      if (h < 1.7 || slope > 0.55 || !this.free(x, z)) continue;
      // La pierre verte ne vient qu'autour du volcan ; les autres aiment la hauteur.
      const ember = isle.id === 'grande' ? Math.hypot(x - VOLCANO.x, z - VOLCANO.z) : isle.far?.face === 'croissant' ? Math.hypot(x - heart().x, z - heart().z) - 24 : 0;
      if (ore === 'minerai' && ember > 48) continue;
      const score = slope * 1.4 + Math.min(1, h / 14) * 0.5 + draw(this.seed, 5005 + n * 7, i);
      found++;
      if (score > top) [best, top] = [{ n, taken: 0, x: +x.toFixed(2), z: +z.toFixed(2) }, score];
    }
    return best;
  }
  private free(x: number, z: number): boolean {
    // De haut : un gros rocher dépasse la tête, et l'on se croirait à découvert dedans.
    const bare = (a: number, b: number) => this.items.groundAt(x + a, z + b, 16) < heightAt(x + a, z + b) + 0.12;
    if (!bare(0, 0) || !SIDES.every(([a, b]) => bare(a * 0.8, b * 0.8)) || this.forest.near(x, z, 1.5) || this.camp.closed(x, z, 1.2)) return false;
    if (SIDES.filter(([a, b]) => slopeAt(x + a * 1.9, z + b * 1.9) < 0.6 && bare(a * 1.9, b * 1.9)).length < 6) return false;
    if (isle.id === 'grande' && (Math.hypot(x - HEARTH.x, z - HEARTH.z) < 13 || Math.hypot(x - RUINS.x, z - RUINS.z) < RUINS.radius + 3)) return false;
    if (isle.far && Math.hypot(x - plan().relic.x, z - plan().relic.z) < 9) return false;
    return this.camp.built.every((s) => Math.hypot(s.x - x, s.z - z) > 6) && this.slots.every((l) => !l || Math.hypot(l.x - x, l.z - z) > 15);
  }

  private show(i: number): void {
    const l = this.slots[i], o = this.bodies[i], { asides } = this.camp, old = this.shells[i];
    if (old) asides.splice(asides.indexOf(old), 1);
    this.shells[i] = null;
    o.visible = !!l;
    if (!l) return;
    const [stone, glint] = TINTS[oreOf(this.seed, isle.id, l.n)]!, y = heightAt(l.x, l.z);
    (o.userData.stone as THREE.Vector3).fromArray(stone);
    (o.userData.glint as THREE.Vector3).fromArray(glint);
    o.position.set(l.x, y - 0.12, l.z);
    o.rotation.y = draw(this.seed, 5100, l.n) * 6.28;
    this.wane(i);
    this.shells[i] = { x: l.x, z: l.z, solids: [rod([l.x, y - 0.2, l.z], [l.x, y + 0.7, l.z], 0.66)] };
    asides.push(this.shells[i]!);
  }
  /** Rien ne pousse au pied d'un filon : on doit voir la veine. */
  private weed(): void {
    this.camp.bare('filons', this.slots.flatMap((l) => (l ? [{ x: l.x, z: l.z, radius: 1.9 }] : [])));
  }
  /** La veine pâlit à mesure qu'on la vide. */
  private wane(i: number): void {
    const l = this.slots[i]!;
    this.bodies[i].userData.much = l.gone !== undefined ? 0 : 0.45 + 0.55 * Math.max(0, 1 - l.taken / this.wealth(l));
  }

  update(dt: number, days: number, eye: THREE.Vector3): void {
    if ((this.look -= dt) > 0) return;
    this.look = 0.5;
    for (const [i, l] of this.slots.entries()) {
      if (!l) continue;
      const away = Math.hypot(l.x - eye.x, l.z - eye.z);
      this.bodies[i].visible = away < FAR;
      // Un filon mort s'éboule quand on n'est plus là pour le voir, et un autre affleure ailleurs.
      if (l.gone === undefined || days - l.gone < REST || away < 45) continue;
      this.slots[i] = null;
      const next = this.sprout(l.n + veins(this.seed, isle.id));
      this.slots[i] = next && Math.hypot(next.x - eye.x, next.z - eye.z) > 30 ? next : l;
      this.show(i);
      this.weed();
    }
  }

  *feet(): Generator<{ x: number; z: number; w: number; d: number; yaw: number }> {
    for (const [i, l] of this.slots.entries()) if (l && this.bodies[i].visible) yield { x: l.x, z: l.z, w: 0.95, d: 0.85, yaw: 0 };
  }

  /** Filon devant soi, encore plein ou déjà vide. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): Vein | null {
    for (const l of this.slots) {
      if (!l) continue;
      const x = l.x - eye.x, z = l.z - eye.z, d = Math.hypot(x, z);
      if (d < 2.5 && (x * forward.x + z * forward.z) / (d * Math.hypot(forward.x, forward.z) || 1) > 0.7) return { lode: l, ore: oreOf(this.seed, isle.id, l.n), left: l.gone !== undefined ? 0 : this.wealth(l) - Math.floor(l.taken), x: l.x, y: heightAt(l.x, l.z), z: l.z };
    }
    return null;
  }

  /** Un coup : rend le nombre de pierres qui s'en détachent. */
  strike(v: Vein, share: number, days: number): number {
    const { lode: l } = v, before = Math.floor(l.taken + 1e-6);
    l.taken = Math.min(this.wealth(l), l.taken + share);
    if (l.taken >= this.wealth(l) - 1e-6) l.gone = days;
    this.wane(this.slots.indexOf(l));
    return Math.floor(l.taken + 1e-6) - before;
  }
}
