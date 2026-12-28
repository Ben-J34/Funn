import * as THREE from 'three/webgpu';
import { FISH } from '../craft/fish';
import { BASES, type Matter } from '../craft/matter';
import type { Line } from '../survival/fishing';
import { UPRIGHT } from './fishes';
import { ROD, type Items } from './items';

const POINTS = 14;
/** De combien la canne plie, au plus, en mètres à sa pointe. */
const BEND = 0.62;

/** Pièce de la canne tenue : ses points au repos, dans le repère de la canne. */
interface Piece { geometry: THREE.BufferGeometry; rest: Float32Array; back: THREE.Matrix4 }

/** Ce qu'on voit de la pêche : la canne qui plie, le fil, le bouchon, le poisson au bout, puis dans la main. */
export class Tackle {
  readonly group = new THREE.Group();
  /** Point de l'eau où flotte le bouchon, ou où le fil entre dans l'eau. */
  readonly at = new THREE.Vector3();
  private readonly float: THREE.Group;
  private readonly thread: THREE.Line;
  private readonly tip = new THREE.Vector3();
  private catching: { object: THREE.Object3D; t: number } | null = null;
  private age = 0;
  private dip = 0;
  /** Le poisson ferré : son corps, tourné selon sa course. */
  private body: { object: THREE.Group; roll: THREE.Object3D; yaw: number; flat: boolean } | null = null;
  private rod: { object: THREE.Object3D; pieces: Piece[]; bent: number; swing: number; /** Vers où elle plie, dans son repère. */ toward: THREE.Vector3 } | null = null;

  constructor(private readonly items: Items) {
    this.float = new THREE.Group();
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10).scale(1, 1.15, 1), items.looks.os.mat);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.3, 6).translate(0, 0.17, 0), items.looks.baies.mat);
    this.float.add(cork, stem);
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3));
    this.thread = new THREE.Line(line, new THREE.LineBasicNodeMaterial({ color: 0x9a9484, transparent: true, opacity: 0.75 }));
    this.thread.frustumCulled = false;
    this.float.scale.setScalar(1.7);
    this.group.add(this.float, this.thread);
    this.hide();
  }

  cast(x: number, z: number): void {
    this.at.set(x, 0, z);
    this.age = this.dip = 0;
    this.float.visible = this.thread.visible = true;
  }

  hide(): void {
    this.float.visible = this.thread.visible = false;
    if (this.body) this.group.remove(this.body.object);
    this.body = null;
  }

  /** Le poisson a mordu pour de bon : son corps apparaît sous l'eau. */
  hook(line: Line): void {
    const matter = fishOf(line), object = new THREE.Group(), roll = this.items.mesh(matter);
    object.add(roll);
    object.scale.setScalar(sizeOf(line, matter));
    this.group.add(object);
    this.body = { object, roll, yaw: 0, flat: line.id === 'raie' };
  }

  /** Sort la prise de l'eau. */
  land(line: Line): void {
    this.hide();
    if (this.catching) this.group.remove(this.catching.object);
    const matter = fishOf(line), object = this.items.mesh(matter);
    object.scale.setScalar(sizeOf(line, matter));
    this.group.add(object);
    this.catching = { object, t: 0 };
  }

  /**
   * Suit la course du poisson autour du pêcheur, à la distance que dit la ligne. Faux s'il a touché le bord.
   * `wet` : profondeur d'eau en un point.
   */
  follow(dt: number, line: Line, eye: THREE.Vector3, wet: (x: number, z: number) => number): boolean {
    const { at } = this, dx = at.x - eye.x, dz = at.z - eye.z, was = Math.hypot(dx, dz) || 1;
    const turn = (line.side * dt * (line.running ? 1.7 : 0.25) * (0.4 + line.breath)) / Math.max(3, line.out), a = Math.atan2(dx, dz) + turn;
    const x = eye.x + Math.sin(a) * line.out, z = eye.z + Math.cos(a) * line.out;
    if (wet(x, z) > 0.12) at.set(x, 0, z);
    else if (line.out < was) return false;
    else {
      // Un rocher, l'autre rive : il revient sur ses pas.
      line.out = was;
      line.side *= -1;
    }
    return true;
  }

  /** `rod` : la canne tenue. Renvoie la pointe, là où le fil s'attache. */
  update(dt: number, now: number, line: Line | null, rod: THREE.Object3D | null, eye: THREE.Vector3, sea: (x: number, z: number) => number): void {
    if (this.catching) {
      const c = this.catching, t = (c.t += dt / 0.7);
      c.object.position.lerpVectors(this.at, eye, Math.min(1, t));
      c.object.position.y += Math.sin(Math.min(1, t) * Math.PI) * 1.3 - t * 0.3;
      c.object.rotation.set(Math.sin(now * 25) * 0.5, now * 5, 1);
      if (t >= 1) {
        this.group.remove(c.object);
        this.catching = null;
      }
    }
    if (rod) this.flex(dt, now, rod, line);
    if (!line) return;
    this.age += dt;
    const { phase } = line, { x, z } = this.at, level = sea(x, z), fighting = phase === 'combat';
    const flight = Math.min(1, this.age / 0.6);
    const target = fighting ? 0.5 : phase === 'prise' ? 0.34 + 0.05 * Math.sin(now * 21) : phase === 'fremit' ? Math.max(0, Math.sin(now * 7) * Math.sin(now * 2.3)) * 0.11 : 0;
    this.dip += (target - this.dip) * (1 - Math.exp(-dt * 16));
    const f = this.float.position.set(x, level + 0.02 - this.dip, z);
    if (flight < 1) f.lerpVectors(this.tip, f.clone(), flight).y += Math.sin(flight * Math.PI) * 1.2;
    this.float.rotation.set(Math.sin(now * 1.7) * 0.15, 0, Math.sin(now * 2.1) * 0.15);
    this.float.visible = !fighting;
    if (this.body) this.swim(dt, now, line, eye, level);

    const p = this.thread.geometry.attributes.position as THREE.BufferAttribute, { tip } = this;
    const sag = fighting ? 0.7 * Math.max(0, 1 - line.tension / 0.35) ** 2 : phase === 'prise' ? 0.05 : 0.5, end = fighting ? level - 0.08 : f.y + 0.2;
    // Tendu, il vibre.
    const hum = fighting ? 0.012 * Math.max(0, line.tension - 0.45) * Math.sin(now * 90) : 0;
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1), bow = Math.sin(t * Math.PI);
      p.setXYZ(i, tip.x + (f.x - tip.x) * t + bow * hum, tip.y + (end - tip.y) * t - bow * sag, tip.z + (f.z - tip.z) * t);
    }
    p.needsUpdate = true;
  }

  private swim(dt: number, now: number, line: Line, eye: THREE.Vector3, level: number): void {
    const { object, roll, flat } = this.body!, b = this.body!;
    // En fuite, il tourne le dos ; ramené, il vient la tête la première.
    const to = Math.atan2(this.at.x - eye.x, this.at.z - eye.z) - Math.PI / 2 + (line.running ? line.side * 0.7 : Math.PI);
    b.yaw += Math.atan2(Math.sin(to - b.yaw), Math.cos(to - b.yaw)) * (1 - Math.exp(-dt * 5));
    const wild = line.running ? 1 : 0.35 + 0.3 * line.breath, close = Math.min(1, Math.max(0, (line.out - 2) / 6));
    // De loin, une ombre sous l'eau ; de près ou à bout de souffle, il crève la surface.
    const leap = line.running && close < 0.9 ? 0.16 * Math.max(0, Math.sin(now * 5.3)) ** 3 : 0;
    object.position.set(this.at.x, level + 0.03 - 0.6 * Math.min(close, line.breath * 1.5) + leap, this.at.z);
    object.rotation.set(0, b.yaw + 0.3 * wild * Math.sin(now * (6 + 9 * wild)), 0.12 * Math.sin(now * 3.1), 'YXZ');
    // Épuisé, il se couche sur le flanc.
    const lying = flat ? 0 : UPRIGHT * (1 - 0.8 * Math.max(0, 1 - line.breath * 6));
    roll.rotation.x += (lying + 0.25 * wild * Math.sin(now * 11) - roll.rotation.x) * (1 - Math.exp(-dt * 8));
  }

  /** Plie la canne vers le poisson : ses points sont déplacés ici, aucun matériau de plus. */
  private flex(dt: number, now: number, object: THREE.Object3D, line: Line | null): void {
    if (this.rod?.object !== object) {
      object.updateWorldMatrix(true, true);
      const inside = object.matrixWorld.clone().invert(), pieces: Piece[] = [];
      object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const to = inside.clone().multiply(o.matrixWorld), geometry = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(to), p = geometry.attributes.position;
        o.geometry = geometry;
        pieces.push({ geometry, rest: Float32Array.from(p.array), back: to.clone().invert() });
        // Les points rendus à son repère : la pièce ne bouge pas, mais on les déplace dans celui de la canne.
        geometry.applyMatrix4(pieces.at(-1)!.back);
      });
      this.rod = { object, pieces, bent: 0, swing: 0, toward: new THREE.Vector3() };
    }
    const r = this.rod!, pull = !line ? 0 : line.phase === 'combat' ? Math.min(1.15, line.tension) : line.phase === 'prise' ? 0.22 : 0;
    // Elle rend le coup avec un peu de rebond.
    r.swing += ((pull - r.bent) * 190 - r.swing * 15) * Math.min(dt, 0.04);
    r.bent = Math.max(-0.2, Math.min(1.3, r.bent + r.swing * Math.min(dt, 0.04)));
    const shake = line?.phase === 'combat' && line.running ? 0.05 * line.tension * Math.sin(now * 26) : 0, k = r.bent + shake;
    const { toward } = r;
    if (line) object.worldToLocal(toward.copy(this.at)).setX(0).normalize();
    this.tip.set(ROD / 2 - 0.16 * k * k, 0.03, 0).addScaledVector(toward, BEND * k);
    object.localToWorld(this.tip);
    if (Math.abs(k) < 0.004 && !r.pieces[0]?.geometry.userData.bent) return;
    for (const { geometry, rest, back } of r.pieces) {
      const p = geometry.attributes.position as THREE.BufferAttribute;
      geometry.userData.bent = Math.abs(k) >= 0.004;
      for (let i = 0; i < p.count; i++) {
        P.fromArray(rest, i * 3);
        const s = Math.max(0, (P.x + ROD / 2 - 0.35) / (ROD - 0.35)) ** 2.1;
        P.addScaledVector(toward, BEND * k * s);
        P.x -= 0.16 * k * k * s;
        P.applyMatrix4(back);
        p.setXYZ(i, P.x, P.y, P.z);
      }
      p.needsUpdate = true;
    }
  }
}

const P = new THREE.Vector3();

export const fishOf = ({ id }: Pick<Line, 'id'>): Matter => (id === 'sar' ? BASES.poisson : id === 'lanterne' ? BASES.lanterne : FISH[id]);
/** Un poisson deux fois plus lourd n'est pas deux fois plus long. */
const sizeOf = (line: Line, m: Matter): number => Math.min(1.5, Math.max(0.65, Math.cbrt(line.kg / m.mass)));
