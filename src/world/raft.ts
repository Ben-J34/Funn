import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import type { BaseId } from '../craft/matter';
import { FLOATS_NEEDED, isFloat, isHull, paceUnder, raftState, refloat, type Hull, type RaftState } from '../craft/raft';
import { HULLS, arms, hull, lid, rig } from './hulls';
import { isle } from './isle';
import type { Items } from './items';
import { beamOf } from './moorage';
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
  /** Où on l'a pris ou laissé pour la dernière fois : il y revient s'il est perdu. */
  readonly home = new THREE.Vector2();
  private heading = 0;
  /** La voie du large est ouverte : le courant ne ramène plus. */
  open = false;
  readonly velocity = new THREE.Vector2();
  private readonly helm = new THREE.Group();
  /** Une lampe pendue au mât, s'il en porte une. */
  lamp: THREE.Object3D | null = null;
  /** Les toiles, que le vent gonfle d'un côté ou de l'autre. */
  private cloths: { mesh: THREE.Mesh; aft: boolean }[] = [];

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
    this.put(x, z);
    return true;
  }

  /** Le remet exactement où il était, si l'eau y est toujours ; la marée du moment n'y change rien. */
  settle(x: number, z: number, yaw: number): boolean {
    if (this.items.groundAt(x, z, 5) > -0.2 || this.scrapes(x, z, this.waterline[0] - 0.1)) return false;
    this.put(x, z, yaw);
    return true;
  }

  put(x: number, z: number, yaw = 0): void {
    this.home.set(x, z);
    this.heading = yaw;
    this.goHome();
  }

  /** On le quitte ou on le prend ici : c'est ici qu'il reviendra. */
  keep(): void {
    this.home.set(this.group.position.x, this.group.position.z);
    this.heading = this.group.rotation.y;
  }

  /** Ce qu'il faut garder de sa place : celle d'où l'on est parti, tant qu'on est dessus. */
  berth(away: boolean): { x: number; z: number; yaw: number } {
    const { position: p, rotation: r } = this.group, yaw = away ? this.heading : r.y;
    return { x: +(away ? this.home.x : p.x).toFixed(2), z: +(away ? this.home.y : p.z).toFixed(2), yaw: +Math.atan2(Math.sin(yaw), Math.cos(yaw)).toFixed(3) };
  }

  goHome(): void {
    this.group.position.set(this.home.x, 0, this.home.y);
    this.group.rotation.y = this.heading;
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
    this.rebuild(all);
    return old;
  }

  /** Une coque prend la place de l'ancienne : rend ce qui n'y trouve plus d'emploi. */
  refloat(m: Matter): Matter[] {
    const { parts, back } = refloat(this.parts, m);
    this.rebuild(parts);
    return back;
  }

  /** Redessine tout, la coque d'abord : le reste s'y accroche. */
  rebuild(all: readonly Matter[]): void {
    this.parts = [];
    this.state = raftState([]);
    this.helm.position.set(0, 0.34, -0.8);
    this.group.userData.stand = [0, 0];
    this.cloths = [];
    this.lamp = null;
    this.helm.clear();
    this.group.clear();
    this.group.add(this.helm);
    for (const p of [...all].sort((a, b) => Number(isHull(b)) - Number(isHull(a)))) this.add(p);
  }

  private readonly own = (g: THREE.BufferGeometry, look: BaseId): THREE.Mesh => {
    const mesh = new THREE.Mesh(g, this.items.looks[look].mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  private pick(m: Matter, ids: BaseId[]): BaseId {
    return ids.reduce((a, b) => ((m.content[b] ?? 0) > (m.content[a] ?? 0) ? b : a));
  }

  add(m: Matter): void {
    const same = this.parts.filter((p) => (isFloat(m) ? isFloat(p) : p.plan === m.plan)).length;
    const kind = isHull(m) ? (m.plan as Hull) : this.state.kind, lines = kind === 'radeau' ? null : HULLS[kind], o = lines && (isHull(m) || m.plan === 'voile') ? new THREE.Group() : this.items.mesh(m);
    if (isHull(m)) {
      o.add(hull(kind as Hull, this.own, lines!.strakes ? this.pick(m, ['bois', 'bambou']) : this.pick(m, ['peau', 'toile', 'fougere', 'plume']), this.pick(m, ['bois', 'bambou'])));
      this.group.add(lid(kind as Hull));
      this.helm.position.set(0, ...lines!.helm);
      this.group.userData.stand = lines!.stand;
    } else if (lines && isFloat(m)) {
      o.rotation.y = Math.PI / 2;
      o.position.set(-lines.arm, -0.14, 0);
      o.scale.multiplyScalar(1.12);
      const bars = arms(this.own, 'bois');
      this.group.add(bars);
    } else if (lines && m.plan === 'voile') {
      const { group, cloth } = rig(kind as Hull, same, this.own, this.pick(m, ['toile', 'peau', 'fougere']));
      o.add(group);
      this.cloths.push({ mesh: cloth, aft: true });
    } else if (m.plan === 'parure') {
      // Pendue à la proue, tournée vers la mer.
      const [y, z] = lines?.prow ?? [0.3, 1.05];
      o.rotation.set(Math.PI / 2 - 0.35, 0, 0);
      o.position.set(0, y - 0.05, z);
      o.scale.multiplyScalar(1.15);
    } else if (m.plan === 'fanal') {
      const [y, z] = lines?.lamp ?? [1.5, -0.98];
      o.rotation.set(0, 0, Math.PI / 2);
      o.position.set(0, y - 0.25, z + 0.24);
      // Elle s'allume avec la nuit, comme les lampes de chemin.
      o.traverse((c) => (c as THREE.Mesh).material === this.items.works.lampe && ((c as THREE.Mesh).material = this.items.works.veille));
      this.lamp = o;
    } else if (lines && m.plan !== 'gouvernail') {
      // Les liens et le reste, lovés au fond, à la poupe.
      const n = this.parts.length;
      o.position.set(((n % 3) - 1) * lines.half * 0.32, (lines.stand[2] ?? lines.floor) + 0.02, -1.1 - (n % 2) * 0.35);
    } else if (isFloat(m)) {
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
    this.cloths.push({ mesh: canvas, aft: false });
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
    const wx = ax - v.x, wz = az - v.y, flap = 0.1 * Math.sin(now * 5.3), bend = (full: number) => Math.max(-1.25, Math.min(1.25, full * 0.45 + flap));
    const breeze = bend(wx * Math.sin(spin.y) + wz * Math.cos(spin.y)), across = wx * Math.cos(spin.y) - wz * Math.sin(spin.y);
    for (const { mesh: m, aft } of this.cloths) if (aft) {
      // Une voile en long se creuse du côté sous le vent, même par vent de face.
      const side = bend(across + Math.sign(across || 1) * 0.8);
      m.scale.x += ((Math.abs(side) < 0.15 ? 0.15 : side) - m.scale.x) * (1 - Math.exp(-dt * 3));
    } else m.scale.z += ((Math.abs(breeze) < 0.15 ? 0.15 : breeze) - m.scale.z) * (1 - Math.exp(-dt * 3));

    const e = this.state.kind === 'radeau' ? 0.8 : 1.5, c = Math.cos(spin.y) * e, d = Math.sin(spin.y) * e;
    const n = this.sea(p.x - d, p.z - c), s = this.sea(p.x + d, p.z + c), w = this.sea(p.x - c, p.z + d), o = this.sea(p.x + c, p.z - d);
    const sink = this.state.kind === 'radeau' ? Math.max(0, 1 - this.state.floats / FLOATS_NEEDED) * 0.12 : 0;
    const float = this.state.hover * (1 + 0.15 * Math.sin(now * 1.3));
    // La mer retirée, il repose sur le sable.
    p.y = Math.max((n + s + w + o) / 4 + 0.16 - sink, heightAt(p.x, p.z) + 0.14) + float;
    const ease = 1 - Math.exp(-dt * 5);
    this.group.rotation.x += (Math.atan2(n - s, 2 * e) - this.group.rotation.x) * ease;
    this.group.rotation.z += (Math.atan2(o - w, 2 * e) - this.group.rotation.z) * ease;
  }

  /** Demi-largeur et demi-longueur à la flottaison. */
  get waterline(): [number, number] {
    return beamOf(this.state.kind);
  }

  get depth(): number {
    const { x, z } = this.group.position;
    return seaAt(x, z) - heightAt(x, z);
  }

  /** Planches et coque du passeur : la nôtre s'arrête à leur flanc. */
  scrapes: (x: number, z: number, half: number) => boolean = () => false;
  private blocked(x: number, z: number): boolean {
    const { x: px, z: pz } = this.group.position, [half] = this.waterline;
    // Déjà à couple, on peut toujours s'en écarter.
    if (this.scrapes(x, z, half) && !this.scrapes(px, pz, half)) return true;
    if (this.items.groundAt(x, z, 5) > seaAt(x, z) - MIN_DEPTH) return true;
    if (!WRECKED) return false;
    const dx = x - WRECK.x, dz = z - WRECK.z, c = Math.cos(WRECK.yaw), s = Math.sin(WRECK.yaw);
    return ((dx * c - dz * s - HULL.lean) / HULL.side) ** 2 + ((dx * s + dz * c) / HULL.length) ** 2 < 1;
  }
}
