import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import { FLOATS_NEEDED, MAX_RAFT_PARTS, raftState, type RaftState } from '../craft/raft';
import type { Items } from './items';
import { beachMask, heightAt } from './terrain';
import { WRECK } from './wreck';

/** Tirant d'eau minimal, et distance au centre de l'île où le courant ramène le radeau. */
const MIN_DEPTH = 0.35;
const FAR = 165;
/** Demi-axes de la coque échouée, dans son repère ; `lean` : décalage dû à son inclinaison. */
export const HULL = { side: 6.2, length: 18, lean: -1.7 };

export class Raft {
  readonly group = new THREE.Group();
  parts: Matter[] = [];
  state: RaftState = raftState([]);
  /** Point de mise à l'eau, où le radeau revient s'il est perdu. */
  readonly home = new THREE.Vector2();
  private readonly velocity = new THREE.Vector2();

  constructor(private readonly items: Items, private readonly sea: (x: number, z: number) => number) {
    this.group.visible = false;
  }

  get exists(): boolean {
    return this.parts.length > 0;
  }

  get full(): boolean {
    return this.parts.length >= MAX_RAFT_PARTS;
  }

  /** Mise à l'eau devant le joueur : on descend la pente jusqu'à flotter. */
  launch(x: number, z: number): boolean {
    for (let i = 0; i < 40 && heightAt(x, z) > -0.5; i++) {
      const gx = heightAt(x + 0.5, z) - heightAt(x - 0.5, z), gz = heightAt(x, z + 0.5) - heightAt(x, z - 0.5);
      const l = Math.hypot(gx, gz) || 1;
      x -= (gx / l) * 0.4;
      z -= (gz / l) * 0.4;
    }
    if (this.blocked(x, z) || beachMask(x, z) < 0.5) return false;
    this.home.set(x, z);
    this.goHome();
    return true;
  }

  goHome(): void {
    this.group.position.set(this.home.x, 0, this.home.y);
    this.velocity.set(0, 0);
  }

  add(m: Matter): void {
    const same = this.parts.filter((p) => p.plan === m.plan).length;
    const o = this.items.mesh(m);
    if (m.plan === 'flotteur') {
      o.rotation.y = Math.PI / 2;
      o.position.set([0, -0.62, 0.62, -1.24, 1.24, 0][same % 6], -0.12, 0);
    } else if (m.plan === 'voile') {
      o.clear();
      o.add(this.sail(m));
      o.position.set(same % 2 ? 0.4 : -0.4, 0.1, same % 2 ? 0.7 : -0.7);
    } else {
      const n = this.parts.length;
      o.position.set(((n % 3) - 1) * 0.62, 0.08, n % 2 ? 0.55 : -0.55);
      o.scale.set(2.2, 0.8, 0.8);
    }
    this.group.add(o);
    this.group.visible = true;
    this.parts.push(m);
    this.state = raftState(this.parts);
  }

  /** Mât et voile gonflée, dans la matière dont elle est faite. */
  private sail(m: Matter): THREE.Group {
    const g = new THREE.Group(), looks = this.items.looks;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.7, 8).translate(0, 1.35, 0), looks.bois.mat);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 7).rotateZ(Math.PI / 2).translate(0, 2.5, 0.05), looks.bois.mat);
    const cloth = new THREE.PlaneGeometry(1.5, 1.5, 14, 14), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 1.5, v = p.getY(i) / 1.5;
      p.setXYZ(i, p.getX(i) * (0.92 - v * 0.1), p.getY(i) + 1.74, 0.06 + 0.3 * Math.cos(u * Math.PI) * Math.cos(v * Math.PI));
    }
    cloth.computeVertexNormals();
    const id = (['toile', 'peau', 'fougere'] as const).find((k) => m.content[k]) ?? 'toile';
    g.add(mast, yard, new THREE.Mesh(cloth, looks[id].mat));
    g.traverse((c) => (c.castShadow = true));
    return g;
  }

  /** Avance selon la commande (repère monde), puis épouse la vague. */
  update(dt: number, push: THREE.Vector2 | null, now: number): void {
    if (!this.exists) return;
    const p = this.group.position, v = this.velocity;
    const k = 1 - Math.exp(-dt * 0.9);
    v.x += ((push?.x ?? 0) * this.state.speed - v.x) * k;
    v.y += ((push?.y ?? 0) * this.state.speed - v.y) * k;
    const r = Math.hypot(p.x, p.z);
    if (r > FAR) {
      v.x -= (p.x / r) * dt * 3;
      v.y -= (p.z / r) * dt * 3;
    }
    // Glisse le long des obstacles, un axe à la fois.
    if (this.blocked(p.x + v.x * dt, p.z)) v.x = 0;
    p.x += v.x * dt;
    if (this.blocked(p.x, p.z + v.y * dt)) v.y = 0;
    p.z += v.y * dt;

    const e = 0.8;
    const n = this.sea(p.x, p.z - e), s = this.sea(p.x, p.z + e), w = this.sea(p.x - e, p.z), o = this.sea(p.x + e, p.z);
    const sink = Math.max(0, 1 - this.state.floats / FLOATS_NEEDED) * 0.12;
    const float = this.state.hover * (1 + 0.15 * Math.sin(now * 1.3));
    p.y = (n + s + w + o) / 4 + 0.16 - sink + float;
    const ease = 1 - Math.exp(-dt * 5);
    this.group.rotation.x += (Math.atan2(n - s, 2 * e) - this.group.rotation.x) * ease;
    this.group.rotation.z += (Math.atan2(o - w, 2 * e) - this.group.rotation.z) * ease;
  }

  get depth(): number {
    return -heightAt(this.group.position.x, this.group.position.z);
  }

  private blocked(x: number, z: number): boolean {
    if (this.items.groundAt(x, z, 5) > -MIN_DEPTH) return true;
    const dx = x - WRECK.x, dz = z - WRECK.z, c = Math.cos(WRECK.yaw), s = Math.sin(WRECK.yaw);
    return ((dx * c - dz * s - HULL.lean) / HULL.side) ** 2 + ((dx * s + dz * c) / HULL.length) ** 2 < 1;
  }
}
