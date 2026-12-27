import * as THREE from 'three/webgpu';
import { float, mix, positionGeometry, positionWorld, sin, texture, time, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { BASES, type BaseId, type Matter } from '../craft/matter';
import { rng } from '../core/noise';
import { rockMaterial, sway, woodMaterial } from './materials';
import { rockGeometry } from './rocks';
import { heightAt, shoreZ } from './terrain';
import { TREES } from './plants';
import type { Textures } from './textures';
import type { N } from './tsl';

export interface Pickup {
  matter: Matter;
  object: THREE.Object3D;
  home: THREE.Vector3;
  /** Décalage vertical en cours (lévitation), et taille (croissance). */
  lift: number;
  grow: number;
  /** Matière brute de l'île : revient plus tard, comme rapportée par la marée. */
  natural: boolean;
  /** Secondes avant retour ; 0 quand l'objet est là. */
  away: number;
}

const RESPAWN = 75;
const REACH = 2.6;

type Look = { geo: THREE.BufferGeometry; mat: THREE.Material };

function tube(points: [number, number, number][], radius: number, segments = 14, sides = 6): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, radius, sides);
}

function buildLooks(tex: Textures): Record<BaseId, Look> {
  const rand = rng(31);
  const wood = mergeGeometries([
    tube([[-0.42, 0.05, 0], [-0.15, 0.07, 0.05], [0.12, 0.05, -0.02], [0.44, 0.09, 0.04]], 0.04, 14, 7),
    tube([[0.05, 0.06, 0], [0.16, 0.14, 0.09], [0.22, 0.17, 0.2]], 0.02, 6, 5),
  ]);
  // Liane : un écheveau souple, dont un brin s'échappe.
  const loops: [number, number, number][] = [];
  for (let i = 0; i <= 34; i++) {
    const a = i * 0.62, r = 0.17 + 0.04 * Math.sin(i * 1.7);
    loops.push([Math.cos(a) * r, 0.03 + i * 0.0035 + 0.018 * Math.sin(i * 2.3), Math.sin(a) * r * 0.8]);
  }
  loops.push([0.34, 0.03, 0.1], [0.5, 0.02, 0.02]);
  const ribbons = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.PlaneGeometry(0.05, 0.42, 2, 9);
    const p = g.attributes.position, a = (i / 9) * 6.28 + rand(), droop = 0.16 + rand() * 0.18;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 0.42 + 0.5, w = p.getX(k) * (1 - t * 0.6), wave = Math.sin(t * 9 + i) * 0.018;
      p.setXYZ(k, Math.cos(a) * droop * t * 1.5 - Math.sin(a) * w, 0.02 + 0.24 * Math.sin(t * 2.5) + wave, Math.sin(a) * droop * t * 1.5 + Math.cos(a) * w);
    }
    g.computeVertexNormals();
    return g;
  });

  const vine = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
  vine.colorNode = mix(vec3(0.07, 0.1, 0.025), vec3(0.2, 0.2, 0.07), (texture(tex.noise, uv().mul(3)) as N).g);

  const weed = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.18, side: THREE.DoubleSide });
  const height: N = (positionGeometry as N).y.div(0.26);
  const phase: N = (positionWorld as N).x.add((positionWorld as N).z).mul(1.3);
  weed.colorNode = mix(vec3(0.05, 0.03, 0.07), vec3(0.09, 0.2, 0.17), height);
  // Un pouls lent, trop régulier pour être naturel.
  const pulse: N = sin(time.mul(1.9).add(phase).add(height.mul(-2.5))).mul(0.5).add(0.5).pow(3);
  weed.emissiveNode = vec3(0.08, 0.75, 0.6).mul(pulse.mul(1.1).add(0.12)).mul(height);
  weed.positionNode = sway(height, 0.05, float(0.4));

  return {
    pierre: { geo: rockGeometry(9, 4).scale(0.14, 0.1, 0.12).translate(0, 0.06, 0), mat: rockMaterial(tex) },
    bois: { geo: wood, mat: woodMaterial(tex, 0x8a7560) },
    liane: { geo: tube(loops, 0.014, 130, 5), mat: vine },
    algue: { geo: mergeGeometries(ribbons), mat: weed },
  };
}

export class Items {
  readonly group = new THREE.Group();
  readonly pickups: Pickup[] = [];
  private readonly looks: Record<BaseId, Look>;
  private readonly rocks: MeshBVH;

  constructor(tex: Textures, rockCollider: THREE.Mesh) {
    this.looks = buildLooks(tex);
    this.rocks = new MeshBVH(rockCollider.geometry.clone());
    this.scatter();
  }

  /** Aspect d'un objet, déduit de ce qu'il contient : manche, têtes, liens, algues. */
  mesh(matter: Matter): THREE.Group {
    const group = new THREE.Group();
    const rand = rng([...matter.key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7));
    const count = (id: BaseId) => Math.min(4, matter.content[id] ?? 0);
    const alone = Object.values(matter.content).reduce((a, b) => a + b, 0) === 1;
    const add = (id: BaseId) => {
      const m = new THREE.Mesh(this.looks[id].geo, this.looks[id].mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    if (alone) {
      add(Object.keys(matter.content)[0] as BaseId);
      return group;
    }
    for (let i = 0; i < count('bois'); i++) {
      const m = add('bois');
      m.rotation.set((rand() - 0.5) * 0.3, (i % 2 ? 1 : 0) * 0.45 + rand() * 0.3, (rand() - 0.5) * 0.2);
      m.position.y = i * 0.055;
    }
    const tip = matter.content.bois ? 0.36 : 0;
    for (let i = 0; i < count('pierre'); i++) {
      const m = add('pierre');
      const side = i % 2 ? -1 : 1;
      m.position.set(tip * side + (tip ? 0 : i * 0.16 - 0.1), 0.03 + Math.floor(i / 2) * 0.12, (rand() - 0.5) * 0.08);
      m.rotation.y = rand() * 6;
    }
    for (let i = 0; i < count('liane'); i++) {
      const m = add('liane');
      m.scale.set(0.5, 0.9, 0.5);
      m.rotation.set(0, rand() * 6, Math.PI / 2 + (rand() - 0.5) * 0.4);
      m.position.set(tip ? tip - 0.1 - i * 0.2 : i * 0.08, 0.1, 0);
    }
    for (let i = 0; i < count('algue'); i++) {
      const m = add('algue');
      m.scale.setScalar(0.75);
      m.rotation.y = rand() * 6;
      m.position.set((rand() - 0.5) * 0.3, 0.05, (rand() - 0.5) * 0.12);
    }
    return group;
  }

  drop(matter: Matter, x: number, z: number, natural = false, growing = false): Pickup {
    const object = this.mesh(matter);
    const home = new THREE.Vector3(x, this.groundAt(x, z), z);
    object.position.copy(home);
    object.rotation.y = (x * 12.9 + z * 78.2) % 6.28;
    this.group.add(object);
    const p: Pickup = { matter, object, home, lift: 0, grow: growing ? 0.01 : 1, natural, away: 0 };
    object.scale.setScalar(p.grow);
    this.pickups.push(p);
    return p;
  }

  private groundAt(x: number, z: number): number {
    const ground = heightAt(x, z);
    const hit = this.rocks.raycastFirst(new THREE.Ray(new THREE.Vector3(x, ground + 1.6, z), new THREE.Vector3(0, -1, 0)), THREE.DoubleSide);
    return hit ? Math.max(ground, hit.point.y) : ground;
  }

  private scatter(): void {
    const rand = rng(2024);
    const fill = (id: BaseId, n: number, spot: () => [number, number]) => {
      for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
        const [x, z] = spot();
        const ground = heightAt(x, z);
        const buried = this.groundAt(x, z) > ground + 0.05;
        if (ground < 0.12 || buried || this.pickups.some((p) => Math.hypot(p.home.x - x, p.home.z - z) < 1.1)) continue;
        this.drop(BASES[id], x, z, true);
        i++;
      }
    };
    const beach = (near: number, far: number) => (): [number, number] => {
      const x = (rand() - 0.5) * 44;
      return [x, shoreZ(x) - near - rand() * (far - near)];
    };
    fill('pierre', 16, beach(5, 22));
    fill('bois', 14, beach(4, 16));
    fill('algue', 9, beach(2, 5));
    // Les lianes poussent au pied des arbres.
    fill('liane', 11, () => {
      const t = TREES[Math.floor(rand() * TREES.length)], a = rand() * 6.28, r = 0.7 + rand() * 2.2;
      return [t.x + Math.cos(a) * r, t.z + Math.sin(a) * r];
    });
  }

  /** Objet visé : le plus proche du centre de l'écran, à portée de main. */
  target(eye: THREE.Vector3, forward: THREE.Vector3): Pickup | null {
    const to = new THREE.Vector3();
    let best: Pickup | null = null, score = 0.72;
    for (const p of this.pickups) {
      if (p.away > 0) continue;
      to.copy(p.object.position).sub(eye);
      const flat = Math.hypot(to.x, to.z);
      if (flat > REACH || Math.abs(to.y) > 3.2) continue;
      const aim = to.normalize().dot(forward) + (1 - flat / REACH) * 0.08;
      if (aim > score) {
        score = aim;
        best = p;
      }
    }
    return best;
  }

  collect(p: Pickup): Matter {
    if (p.natural) {
      p.away = RESPAWN;
      p.object.visible = false;
    } else {
      this.group.remove(p.object);
      this.pickups.splice(this.pickups.indexOf(p), 1);
    }
    return p.matter;
  }

  update(dt: number, eye: THREE.Vector3, target: Pickup | null, now: number): void {
    for (const p of this.pickups) {
      if (p.away > 0) {
        p.away -= dt;
        // Jamais sous les yeux du joueur.
        if (p.away <= 0 && p.home.distanceTo(eye) < 12) p.away = 5;
        if (p.away > 0) continue;
        p.away = 0;
        p.object.visible = true;
      }
      p.grow = Math.min(1, p.grow + dt * 0.7);
      p.lift = Math.max(0, p.lift - dt);
      const hover = Math.min(1, p.lift / 2);
      p.object.position.y = p.home.y + hover * (1.1 + 0.25 * Math.sin(now * 1.4 + p.home.x));
      if (hover > 0) p.object.rotation.y += dt * 0.5;
      p.object.scale.setScalar(p.grow * (p === target ? 1.06 + 0.04 * Math.sin(now * 5) : 1));
    }
  }
}
