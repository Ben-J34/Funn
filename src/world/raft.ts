import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import { FLOATS_NEEDED, isFloat, paceUnder, raftState, type RaftState } from '../craft/raft';
import { isle } from './isle';
import type { Items } from './items';
import { beachMask, heightAt } from './terrain';
import { seaAt } from './tide';
import { wind } from './wind';
import { WRECK, WRECKED } from './wreck';

/** Tirant d'eau minimal, et ce qu'une rame ajoute, en mètres par seconde. */
const MIN_DEPTH = 0.35;
const ROWING = 1.2;
/** Part du vent qui déporte un radeau que l'on ne retient pas. */
const LEEWAY = 0.035;
/** Demi-axes de la coque échouée, dans son repère ; `lean` : décalage dû à son inclinaison. */
export const HULL = { side: 6.2, length: 18, lean: -1.7 };

export class Raft {
  readonly group = new THREE.Group();
  parts: Matter[] = [];
  state: RaftState = raftState([]);
  /** Point de mise à l'eau, où le radeau revient s'il est perdu. */
  readonly home = new THREE.Vector2();
  /** La voie du large est ouverte : le courant ne ramène plus. */
  open = false;
  private readonly velocity = new THREE.Vector2();
  private readonly helm = new THREE.Group();
  /** Les toiles, que le vent gonfle d'un côté ou de l'autre. */
  private cloths: THREE.Mesh[] = [];

  constructor(private readonly items: Items, private readonly sea: (x: number, z: number) => number) {
    this.group.visible = false;
    this.group.rotation.order = 'YXZ';
    this.helm.position.set(0, 0.34, -0.8);
    this.group.add(this.helm);
  }

  get exists(): boolean {
    return this.parts.length > 0;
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
    this.group.rotation.y = 0;
    this.velocity.set(0, 0);
  }

  /** Pose une pièce à la place de celle de rang `at`, qui est rendue ; -1 l'ajoute. */
  fit(m: Matter, at = -1): Matter | null {
    if (at < 0) {
      this.add(m);
      return null;
    }
    const all = [...this.parts], old = all[at];
    all[at] = m;
    this.parts = [];
    this.cloths = [];
    this.helm.clear();
    this.group.clear();
    this.group.add(this.helm);
    for (const p of all) this.add(p);
    return old;
  }

  add(m: Matter): void {
    const same = this.parts.filter((p) => (isFloat(m) ? isFloat(p) : p.plan === m.plan)).length;
    const o = this.items.mesh(m);
    if (isFloat(m)) {
      o.rotation.y = Math.PI / 2;
      o.position.set([0, -0.62, 0.62, -1.24, 1.24, 0][same % 6], -0.12, 0);
    } else if (m.plan === 'voile') {
      o.clear();
      o.add(this.sail(m));
      o.position.set(same % 2 ? 0.72 : -0.72, 0.1, -0.7);
    } else if (m.plan === 'gouvernail') {
      // La pelle trempe derrière la poupe, le manche revient vers le barreur.
      o.rotation.set(0, Math.PI / 2, -0.5, 'YXZ');
      o.position.set(0, -0.06, -0.12);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.42, 8).translate(0.07, -0.14, 0), this.items.looks.bois.mat);
      post.castShadow = true;
      this.helm.add(post, o);
    } else {
      const n = this.parts.length;
      o.position.set(((n % 3) - 1) * 0.62, 0.08, n % 2 ? 0.55 : -0.55);
      o.scale.set(2.2, 0.8, 0.8);
    }
    if (m.plan !== 'gouvernail') this.group.add(o);
    this.group.visible = true;
    this.parts.push(m);
    this.state = raftState(this.parts);
  }

  /** Mât et voile gonflée, dans la matière dont elle est faite. Elle s'arrête au-dessus des yeux : on voit dessous. */
  private sail(m: Matter): THREE.Group {
    const g = new THREE.Group(), looks = this.items.looks;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 3.4, 8).translate(0, 1.7, 0), looks.bois.mat);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 7).rotateZ(Math.PI / 2).translate(0, 3.27, 0.05), looks.bois.mat);
    const cloth = new THREE.PlaneGeometry(1.5, 1.5, 14, 14), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 1.5, v = p.getY(i) / 1.5;
      p.setXYZ(i, p.getX(i) * (0.92 - v * 0.1), p.getY(i) + 2.52, 0.06 + 0.3 * Math.cos(u * Math.PI) * Math.cos(v * Math.PI));
    }
    cloth.computeVertexNormals();
    const id = (['toile', 'peau', 'fougere'] as const).find((k) => m.content[k]) ?? 'toile';
    const canvas = new THREE.Mesh(cloth, looks[id].mat);
    this.cloths.push(canvas);
    g.add(mast, yard, canvas);
    g.traverse((c) => (c.castShadow = true));
    return g;
  }

  /** Allure que lui donne une main exercée. */
  drive = 1;

  /** Avance selon la commande (repère monde), puis épouse la vague. */
  update(dt: number, push: THREE.Vector2 | null, now: number, rowing = false, aboard = false, left = false): void {
    if (!this.exists) return;
    const p = this.group.position, v = this.velocity;
    const k = 1 - Math.exp(-dt * (this.state.helm ? 1.3 : 0.9)), [ax, az] = wind.at(p.x, p.z);
    const along = push && push.lengthSq() > 0.01 ? (push.x * wind.x + push.y * wind.z) / push.length() : 0;
    const speed = (paceUnder(this.state, along, wind.force) + (rowing ? ROWING : 0)) * this.drive, slip = aboard ? LEEWAY : 0;
    v.x += ((push?.x ?? 0) * speed + ax * slip - v.x) * k;
    v.y += ((push?.y ?? 0) * speed + az * slip - v.y) * k;
    if (left && this.depth > 0.95) {
      // Laissé en eau devenue trop profonde pour qu'on le rejoigne : le ressac le ramène.
      const gx = heightAt(p.x + 1, p.z) - heightAt(p.x - 1, p.z), gz = heightAt(p.x, p.z + 1) - heightAt(p.x, p.z - 1), l = Math.hypot(gx, gz) || 1;
      v.x += ((gx / l) * 0.5 - v.x) * k;
      v.y += ((gz / l) * 0.5 - v.y) * k;
    }
    const r = Math.hypot(p.x, p.z);
    if (r > isle.bar && !this.open) {
      // De plus en plus fort : aucune vitesse ne suffit à passer outre.
      const back = dt * (3 + (r - isle.bar) * 0.5);
      v.x -= (p.x / r) * back;
      v.y -= (p.z / r) * back;
    }
    // Glisse le long des obstacles, un axe à la fois.
    if (this.blocked(p.x + v.x * dt, p.z)) v.x = 0;
    p.x += v.x * dt;
    if (this.blocked(p.x, p.z + v.y * dt)) v.y = 0;
    p.z += v.y * dt;

    // La proue (z local) vient dans le sens de la marche, plus vite avec un gouvernail.
    const spin = this.group.rotation, pace = v.length();
    const turn = pace > 0.4 ? Math.atan2(Math.sin(Math.atan2(v.x, v.y) - spin.y), Math.cos(Math.atan2(v.x, v.y) - spin.y)) : 0;
    spin.y += turn * (1 - Math.exp(-dt * pace * (this.state.helm ? 0.35 : 0.18)));
    this.helm.rotation.y += (Math.max(-0.6, Math.min(0.6, turn)) - this.helm.rotation.y) * (1 - Math.exp(-dt * 3));

    // Le vent apparent gonfle la toile ; quand il tombe, elle bat.
    const full = (ax - v.x) * Math.sin(spin.y) + (az - v.y) * Math.cos(spin.y);
    const want = Math.max(-1.25, Math.min(1.25, full * 0.45 + 0.1 * Math.sin(now * 5.3)));
    for (const m of this.cloths) m.scale.z += ((Math.abs(want) < 0.15 ? 0.15 : want) - m.scale.z) * (1 - Math.exp(-dt * 3));

    const e = 0.8, c = Math.cos(spin.y) * e, d = Math.sin(spin.y) * e;
    const n = this.sea(p.x - d, p.z - c), s = this.sea(p.x + d, p.z + c), w = this.sea(p.x - c, p.z + d), o = this.sea(p.x + c, p.z - d);
    const sink = Math.max(0, 1 - this.state.floats / FLOATS_NEEDED) * 0.12;
    const float = this.state.hover * (1 + 0.15 * Math.sin(now * 1.3));
    // La mer retirée, il repose sur le sable.
    p.y = Math.max((n + s + w + o) / 4 + 0.16 - sink, heightAt(p.x, p.z) + 0.14) + float;
    const ease = 1 - Math.exp(-dt * 5);
    this.group.rotation.x += (Math.atan2(n - s, 2 * e) - this.group.rotation.x) * ease;
    this.group.rotation.z += (Math.atan2(o - w, 2 * e) - this.group.rotation.z) * ease;
  }

  get depth(): number {
    const { x, z } = this.group.position;
    return seaAt(x, z) - heightAt(x, z);
  }

  private blocked(x: number, z: number): boolean {
    if (this.items.groundAt(x, z, 5) > seaAt(x, z) - MIN_DEPTH) return true;
    if (!WRECKED) return false;
    const dx = x - WRECK.x, dz = z - WRECK.z, c = Math.cos(WRECK.yaw), s = Math.sin(WRECK.yaw);
    return ((dx * c - dz * s - HULL.lean) / HULL.side) ** 2 + ((dx * s + dz * c) / HULL.length) ** 2 < 1;
  }
}
