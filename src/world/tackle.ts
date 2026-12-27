import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import type { Phase } from '../survival/fishing';
import type { Items } from './items';

const POINTS = 14;

/** Ce qu'on voit de la pêche : le fil, le bouchon, et la prise qui vole vers la main. */
export class Tackle {
  readonly group = new THREE.Group();
  /** Point de l'eau où flotte le bouchon. */
  readonly at = new THREE.Vector3();
  private readonly float: THREE.Group;
  private readonly thread: THREE.Line;
  private catching: { object: THREE.Object3D; t: number } | null = null;
  private age = 0;
  private dip = 0;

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
  }

  /** Sort la prise de l'eau. */
  land(m: Matter): void {
    this.hide();
    if (this.catching) this.group.remove(this.catching.object);
    const object = this.items.mesh(m);
    this.group.add(object);
    this.catching = { object, t: 0 };
  }

  update(dt: number, now: number, phase: Phase | null, tip: THREE.Vector3, eye: THREE.Vector3, sea: (x: number, z: number) => number): void {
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
    if (!phase) return;
    this.age += dt;
    const flight = Math.min(1, this.age / 0.6), { x, z } = this.at;
    const target = phase === 'prise' ? 0.34 + 0.05 * Math.sin(now * 21) : phase === 'fremit' ? Math.max(0, Math.sin(now * 7) * Math.sin(now * 2.3)) * 0.11 : 0;
    this.dip += (target - this.dip) * (1 - Math.exp(-dt * 16));
    const f = this.float.position.set(x, sea(x, z) + 0.02 - this.dip, z);
    if (flight < 1) f.lerpVectors(tip, f.clone(), flight).y += Math.sin(flight * Math.PI) * 1.2;
    this.float.rotation.set(Math.sin(now * 1.7) * 0.15, 0, Math.sin(now * 2.1) * 0.15);

    const p = this.thread.geometry.attributes.position as THREE.BufferAttribute;
    const sag = phase === 'prise' ? 0.05 : 0.5;
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      p.setXYZ(i, tip.x + (f.x - tip.x) * t, tip.y + (f.y + 0.2 - tip.y) * t - Math.sin(t * Math.PI) * sag, tip.z + (f.z - tip.z) * t);
    }
    p.needsUpdate = true;
  }
}
