import * as THREE from 'three/webgpu';
import type { BaseId, Matter } from '../craft/matter';
import type { Items } from './items';
import { heightAt } from './terrain';

export interface Structure { matter: Matter; x: number; z: number; yaw: number }

/** Ce que le naufragé a bâti : foyers et abris, conservés d'une partie à l'autre. */
export class Camp {
  readonly group = new THREE.Group();
  readonly built: Structure[] = [];

  constructor(private readonly items: Items) {}

  place(s: Structure): void {
    const o = s.matter.plan === 'abri' ? this.shelter(s.matter) : this.hearth(s.matter);
    o.position.set(s.x, heightAt(s.x, s.z), s.z);
    o.rotation.y = s.yaw;
    o.traverse((c) => (c.castShadow = c.receiveShadow = true));
    this.group.add(o);
    this.built.push(s);
  }

  near(plan: 'abri' | 'foyer', x: number, z: number, reach: number): Structure | null {
    return this.built.find((s) => s.matter.plan === plan && Math.hypot(s.x - x, s.z - z) < reach) ?? null;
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
    const floor = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 8).scale(1, 0.12, 1), this.items.looks.argile.mat);
    g.add(floor);
    return g;
  }

  /** Appentis : deux perches inclinées, une faîtière, une nappe tendue côté mer. */
  private shelter(m: Matter): THREE.Group {
    const g = new THREE.Group();
    const wood = this.items.looks.bois.mat, sheet = this.items.looks[this.pick(m, ['toile', 'peau', 'fougere'])].mat;
    const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const d = b.clone().sub(a), p = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, d.length(), 7), wood);
      p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      p.position.copy(a).addScaledVector(d, 0.5);
      g.add(p);
    };
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const s of [-1, 1]) {
      pole(v(s * 1.25, -0.2, 0.75), v(s * 1.2, 1.85, -0.05), 0.045);
      pole(v(s * 1.25, -0.2, -1.5), v(s * 1.2, 1.85, 0.05), 0.04);
    }
    pole(v(-1.45, 1.78, 0), v(1.45, 1.78, 0), 0.045);
    const cloth = new THREE.PlaneGeometry(2.7, 2.35, 22, 18), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 2.7 + 0.5, t = 0.5 - p.getY(i) / 2.35;
      const sag = Math.sin(t * Math.PI) * 0.1 + Math.sin(u * 19 + t * 5) * 0.018 + Math.sin(t * 23) * 0.012;
      p.setXYZ(i, p.getX(i) * (1 + 0.03 * Math.sin(t * 31)), 1.84 - t * 1.85 - sag, 0.02 - t * 1.52 + sag * 0.6);
    }
    cloth.computeVertexNormals();
    g.add(new THREE.Mesh(cloth, sheet));
    // Litière.
    const bed = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8).scale(1, 0.1, 0.55).translate(0, 0.02, -0.45), this.items.looks.fougere.mat);
    g.add(bed);
    return g;
  }
}
