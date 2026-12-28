import * as THREE from 'three/webgpu';
import type { Items } from './items';
import type { Person, Soul } from './people';
import { findWay } from './steer';
import { heightAt, slopeAt } from './terrain';
import { FURNITURE } from './traces';

export interface Visitor { eye: THREE.Vector3; forward: THREE.Vector3; running: boolean; night: boolean }
export type Solid = (x: number, z: number, reach: number) => boolean;
export interface Mind<S extends Soul> { person: Person<S>; next: number; spot: number; shown: string | null; hailed: boolean; later: { at: number; run: () => void }[] }

/** Portée d'une main tendue. */
const REACH = 2.6;

/** Ce que partagent les gens du foyer et ceux du village : marcher sans rien traverser, se faire face, agir plus tard. */
export abstract class Company<S extends Soul> {
  protected readonly minds: Mind<S>[] = [];
  protected time = 0;
  /** Le joueur. */
  protected readonly eye = new THREE.Vector3();

  constructor(protected readonly items: Items, private readonly solid: Solid) {}

  protected join(person: Person<S>): Mind<S> {
    const m: Mind<S> = { person, next: 0, spot: 0, shown: null, hailed: false, later: [] };
    this.minds.push(m);
    return m;
  }

  protected hide(m: Mind<S>): void {
    m.person.group.visible = false;
    m.person.route.stop();
  }

  /** Eau, pente ou rocher : ne change pas, donc calculé une fois par case de 25 cm. */
  private readonly known = new Map<number, boolean>();
  private rough(x: number, z: number): boolean {
    const i = Math.round(x * 4), j = Math.round(z * 4), key = i * 10007 + j;
    let r = this.known.get(key);
    if (r === undefined) {
      [x, z] = [i / 4, j / 4];
      const h = heightAt(x, z);
      this.known.set(key, (r = h < 0.35 || slopeAt(x, z) > 0.8 || this.items.groundAt(x, z) > h + 0.3));
    }
    return r;
  }

  /** Planches où l'on marche au-dessus de l'eau. */
  protected planks: (x: number, z: number) => boolean = () => false;

  /** Sol où l'on ne marche pas : eau, pente, arbre, rocher, ouvrage, meuble. */
  protected closed(x: number, z: number, pad = 0): boolean {
    if (this.planks(x, z)) return false;
    if (this.rough(x, z) || this.solid(x, z, 0.3 + pad)) return true;
    return FURNITURE.some(({ ax, az, bx, bz, thick }) => {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < thick + pad;
    });
  }

  /** Avec un peu de marge d'abord : un chemin qui frôle une bûche s'y accroche. */
  protected path(ax: number, az: number, bx: number, bz: number): [number, number][] | null {
    const plan = (pad: number) => findWay(ax, az, bx, bz, (a, b) => this.closed(a, b, pad));
    return plan(0.2) ?? plan(0);
  }

  /** Se met en route, en contournant ce qui ne bouge pas. Faux si rien n'y mène. */
  protected go(p: Person<S>, x: number, z: number): boolean {
    const way = this.path(p.at.x, p.at.z, x, z);
    p.route.to(x, z, way ?? []);
    return way !== null;
  }

  private blocked(self: Person<S>): (x: number, z: number) => boolean {
    return (x, z) => Math.hypot(x - this.eye.x, z - this.eye.z) < 0.75 || this.minds.some(({ person: p }) => p !== self && p.group.visible && Math.hypot(p.at.x - x, p.at.z - z) < 0.6) || this.closed(x, z);
  }

  /** Celui à qui l'on fait face, à portée de main. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): S | null {
    let best: S | null = null, score = 0.82;
    for (const { person: p } of this.minds) {
      const x = p.at.x - eye.x, z = p.at.z - eye.z, d = Math.hypot(x, z);
      if (!p.group.visible || d > REACH) continue;
      const aim = (x * forward.x + z * forward.z) / (d * (Math.hypot(forward.x, forward.z) || 1));
      if (aim > score) [score, best] = [aim, p.who];
    }
    return best;
  }

  protected after(m: Mind<S>, seconds: number, run: () => void): void {
    m.later.push({ at: this.time + seconds, run });
  }

  /** Celui qu'un projectile traverse. */
  protected struck(p: THREE.Vector3): Mind<S> | null {
    return this.minds.find(({ person: { group, at } }) => group.visible && Math.hypot(at.x - p.x, at.z - p.z) < 0.32 && p.y > group.position.y && p.y < group.position.y + 1.8) ?? null;
  }

  /** Repousse le joueur : on ne traverse personne. */
  block(p: THREE.Vector3): void {
    for (const { person: { group, at } } of this.minds) {
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
      if (group.visible && d < 0.55 && d > 1e-4) [p.x, p.z] = [at.x + (dx / d) * 0.55, at.z + (dz / d) * 0.55];
    }
  }

  /** Ce qui était remis à plus tard, puis le mouvement de chacun. */
  protected animate(dt: number): void {
    for (const m of this.minds) {
      for (let i = m.later.length - 1; i >= 0; i--) if (m.later[i].at <= this.time) m.later.splice(i, 1)[0].run();
      if (m.person.group.visible) m.person.update(dt, this.eye, this.blocked(m.person));
    }
  }

  protected seen(v: Visitor, x: number, z: number): boolean {
    const dx = x - v.eye.x, dz = z - v.eye.z, d = Math.hypot(dx, dz);
    return d < 34 && (dx * v.forward.x + dz * v.forward.z) / (d * (Math.hypot(v.forward.x, v.forward.z) || 1)) > 0.35;
  }
}
