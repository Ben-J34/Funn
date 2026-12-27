import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, rng } from '../core/noise';
import type { Items } from './items';
import { beachMask, heightAt, shoreZ, slopeAt } from './terrain';

type Species = 'crabe' | 'lapin';

interface Kind {
  name: string;
  hp: number;
  walk: number;
  flee: number;
  /** Distance à laquelle il s'enfuit d'un marcheur ; le double devant un coureur. */
  wary: number;
  radius: number;
  lives(x: number, z: number): boolean;
}

const KINDS: Record<Species, Kind> = {
  crabe: {
    name: 'crabe', hp: 0.35, walk: 0.25, flee: 1.5, wary: 2.6, radius: 0.32,
    lives: (x, z) => { const h = heightAt(x, z); return h > 0.05 && h < 1.1 && beachMask(x, z) > 0.5; },
  },
  lapin: {
    name: 'lapin', hp: 0.9, walk: 0.7, flee: 5.2, wary: 5.5, radius: 0.36,
    lives: (x, z) => { const h = heightAt(x, z); return h > 1.3 && h < 9 && slopeAt(x, z) < 0.6; },
  },
};

export interface Animal {
  species: Species;
  kind: Kind;
  object: THREE.Object3D;
  home: THREE.Vector2;
  yaw: number;
  hp: number;
  /** Secondes restantes de l'humeur en cours. */
  mood: number;
  state: 'repos' | 'marche' | 'fuite';
  stride: number;
  /** Secondes avant qu'un autre prenne sa place ; 0 s'il est là. */
  gone: number;
}

const RETURN = 150;

/** Pièce de corps : une sphère étirée, teintée et légèrement tachetée. */
function lump(color: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, tilt = 0, detail = 12): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, detail, Math.max(5, detail - 4)).scale(sx, sy, sz);
  if (tilt) g.rotateX(tilt);
  g.translate(x, y, z);
  const c = new THREE.Color(color), p = g.attributes.position, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + 0.55 * fbm(p.getX(i) * 22, p.getY(i) * 22, p.getZ(i) * 22, 3);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

function rabbit(): THREE.BufferGeometry {
  const fur = 0x7d6a54, pale = 0xb9a88f, dark = 0x14100d;
  const parts = [
    lump(fur, 0.085, 0.095, 0.15, 0, 0.13, -0.03, -0.15, 16),
    lump(fur, 0.075, 0.09, 0.09, 0, 0.125, -0.1),
    lump(fur, 0.05, 0.055, 0.07, 0, 0.225, 0.13, 0.2, 14),
    lump(pale, 0.032, 0.028, 0.03, 0, 0.205, 0.185),
    lump(pale, 0.035, 0.035, 0.03, 0, 0.15, -0.195),
    lump(pale, 0.055, 0.06, 0.06, 0, 0.12, 0.07),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(fur, 0.018, 0.075, 0.011, s * 0.024, 0.325, 0.095, -0.3), lump(dark, 0.009, 0.01, 0.01, s * 0.044, 0.24, 0.155, 0, 7));
    parts.push(lump(fur, 0.034, 0.055, 0.07, s * 0.065, 0.08, -0.09), lump(pale, 0.02, 0.014, 0.065, s * 0.062, 0.014, -0.05), lump(fur, 0.017, 0.055, 0.02, s * 0.038, 0.05, 0.085));
  }
  return mergeGeometries(parts);
}

function crab(): THREE.BufferGeometry {
  const shell = 0x8a4a34, limb = 0x9c6146, dark = 0x0e0c0b;
  const parts = [lump(shell, 0.085, 0.032, 0.062, 0, 0.065, 0, 0, 16), lump(0xb89a80, 0.075, 0.022, 0.053, 0, 0.052, 0)];
  const bone = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const d = b.clone().sub(a), g = lump(limb, r, d.length() * 0.56, r, 0, 0, 0, 0, 7);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = 0.035 - i * 0.026, spread = z * 2.6;
      parts.push(bone(v(s * 0.07, 0.06, z), v(s * 0.125, 0.092, spread), 0.0085), bone(v(s * 0.125, 0.092, spread), v(s * 0.175, 0.004, spread * 1.35), 0.006));
    }
    parts.push(bone(v(s * 0.06, 0.06, 0.045), v(s * 0.105, 0.07, 0.095), 0.012), lump(shell, 0.024, 0.02, 0.036, s * 0.09, 0.07, 0.125), lump(shell, 0.008, 0.009, 0.024, s * 0.072, 0.072, 0.158));
    parts.push(lump(dark, 0.007, 0.012, 0.007, s * 0.022, 0.098, 0.055, 0, 7));
  }
  return mergeGeometries(parts);
}

/** Goéland : deux ailes à part, pour battre. */
function gull(material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const white = 0xc9ccca, grey = 0x767d82;
  g.add(new THREE.Mesh(mergeGeometries([
    lump(white, 0.075, 0.07, 0.24, 0, 0, 0), lump(white, 0.05, 0.05, 0.07, 0, 0.025, 0.24), lump(0xb48a3a, 0.012, 0.013, 0.04, 0, 0.015, 0.32), lump(white, 0.055, 0.012, 0.11, 0, 0, -0.27),
  ]), material));
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(mergeGeometries([lump(grey, 0.24, 0.014, 0.085, s * 0.24, 0, 0.01), lump(grey, 0.24, 0.01, 0.055, s * 0.58, 0, -0.035), lump(0x1a1c1e, 0.07, 0.009, 0.03, s * 0.8, 0, -0.06)]), material);
    g.add(wing);
  }
  return g;
}

/** Vie de l'île : crabes sur l'estran, lapins dans les oyats, goélands au-dessus. */
export class Animals {
  readonly group = new THREE.Group();
  readonly list: Animal[] = [];
  private readonly gulls: { object: THREE.Group; phase: number; radius: number; height: number; x: number; z: number }[] = [];
  private readonly rand = rng(909);

  constructor(private readonly items: Items) {
    const skin = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 });
    const shell = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.4 });
    const shapes = { lapin: rabbit(), crabe: crab() };
    const spawn = (species: Species, n: number, spot: () => [number, number]) => {
      for (let i = 0, tries = 0; i < n && tries < 600; tries++) {
        const [x, z] = spot();
        if (!KINDS[species].lives(x, z) || this.rock(x, z)) continue;
        const object = new THREE.Mesh(shapes[species], species === 'lapin' ? skin : shell);
        object.castShadow = true;
        object.position.set(x, heightAt(x, z), z);
        this.group.add(object);
        this.list.push({ species, kind: KINDS[species], object, home: new THREE.Vector2(x, z), yaw: this.rand() * 6.28, hp: KINDS[species].hp, mood: this.rand() * 4, state: 'repos', stride: 0, gone: 0 });
        i++;
      }
    };
    spawn('crabe', 7, () => { const x = (this.rand() - 0.5) * 46; return [x, shoreZ(x) - 1 - this.rand() * 6]; });
    spawn('lapin', 7, () => { const x = (this.rand() - 0.5) * 50; return [x, shoreZ(x) - 14 - this.rand() * 18]; });
    for (let i = 0; i < 5; i++) {
      const object = gull(skin);
      this.group.add(object);
      this.gulls.push({ object, phase: i * 1.7, radius: 14 + i * 5, height: 13 + i * 2.5, x: (i - 2) * 12, z: 52 + i * 9 });
    }
  }

  private rock(x: number, z: number): boolean {
    return this.items.groundAt(x, z) > heightAt(x, z) + 0.12;
  }

  /** Le plus proche devant `eye`, à portée d'arme. */
  within(eye: THREE.Vector3, forward: THREE.Vector3, reach: number): Animal | null {
    let best: Animal | null = null;
    const flat = Math.hypot(forward.x, forward.z) || 1;
    for (const a of this.list) {
      const x = a.object.position.x - eye.x, z = a.object.position.z - eye.z, d = Math.hypot(x, z);
      if (a.gone > 0 || d > reach || (x * forward.x + z * forward.z) / (d * flat) < 0.7) continue;
      best = a;
      reach = d;
    }
    return best;
  }

  /** Animal touché par un projectile en `p`. */
  hitBy(p: THREE.Vector3): Animal | null {
    return this.list.find((a) => a.gone <= 0 && Math.hypot(a.object.position.x - p.x, a.object.position.y + 0.14 - p.y, a.object.position.z - p.z) < a.kind.radius) ?? null;
  }

  /** Renvoie vrai si la bête tombe. */
  hurt(a: Animal, damage: number): boolean {
    a.hp -= damage;
    a.state = 'fuite';
    a.mood = 5;
    if (a.hp > 0) return false;
    a.gone = RETURN;
    a.object.visible = false;
    return true;
  }

  update(dt: number, now: number, eye: THREE.Vector3, running: boolean, gullsOut: boolean): void {
    for (const a of this.list) this.live(a, dt, eye, running);
    for (const g of this.gulls) {
      g.object.visible = gullsOut;
      if (!gullsOut) continue;
      const t = now * 0.16 + g.phase, wide = g.radius;
      const x = g.x + Math.cos(t) * wide * 1.6, z = g.z + Math.sin(t) * wide;
      g.object.position.set(x, g.height + Math.sin(now * 0.4 + g.phase) * 1.5, z);
      g.object.rotation.set(0, Math.atan2(-Math.sin(t) * 1.6, Math.cos(t)), -0.3, 'YXZ');
      // Longs planés, coupés de quelques battements.
      const flap = Math.max(0, Math.sin(now * 0.5 + g.phase * 2)) ** 3 * Math.sin(now * 8 + g.phase) * 0.5 + 0.12;
      g.object.children[1].rotation.z = -flap;
      g.object.children[2].rotation.z = flap;
    }
  }

  private live(a: Animal, dt: number, eye: THREE.Vector3, running: boolean): void {
    const p = a.object.position, k = a.kind;
    if (a.gone > 0) {
      a.gone -= dt;
      if (a.gone > 0) return;
      if (Math.hypot(a.home.x - eye.x, a.home.y - eye.z) < 14) { a.gone = 10; return; }
      p.set(a.home.x, heightAt(a.home.x, a.home.y), a.home.y);
      a.hp = k.hp;
      a.gone = 0;
      a.object.visible = true;
    }
    const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz);
    if (d > 70) return;
    a.mood -= dt;
    if (d < k.wary * (running ? 2 : 1)) {
      if (a.state !== 'fuite') a.yaw = Math.atan2(dx, dz) + (this.rand() - 0.5) * 0.9;
      a.state = 'fuite';
      a.mood = Math.max(a.mood, 1.2);
    } else if (a.mood <= 0) {
      a.state = a.state === 'repos' ? 'marche' : 'repos';
      a.mood = a.state === 'repos' ? 2 + this.rand() * 6 : 1 + this.rand() * 2.5;
      const back = Math.atan2(a.home.x - p.x, a.home.y - p.z);
      a.yaw = Math.hypot(a.home.x - p.x, a.home.y - p.z) > 9 ? back : this.rand() * 6.28;
    }
    const speed = a.state === 'repos' ? 0 : a.state === 'marche' ? k.walk : k.flee;
    if (speed) {
      const step = speed * dt, look = 0.35 + step;
      let clear = false;
      // Contourne : le premier cap libre, du plus droit au plus détourné.
      for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8, 2.6]) {
        const yaw = a.yaw + turn, x = p.x + Math.sin(yaw) * look, z = p.z + Math.cos(yaw) * look;
        if (!k.lives(x, z) || this.rock(x, z)) continue;
        a.yaw = yaw;
        clear = true;
        break;
      }
      if (clear) {
        p.x += Math.sin(a.yaw) * step;
        p.z += Math.cos(a.yaw) * step;
      }
    }
    a.stride += speed * dt;
    const ground = heightAt(p.x, p.z);
    if (a.species === 'lapin') {
      const phase = a.stride * (a.state === 'fuite' ? 3.2 : 5), hop = speed ? Math.abs(Math.sin(phase)) : 0;
      p.y = ground + hop * (a.state === 'fuite' ? 0.16 : 0.06);
      a.object.rotation.set(speed ? -Math.cos(phase) * Math.sign(Math.sin(phase)) * 0.28 : 0, a.yaw, 0, 'YXZ');
    } else {
      // Le crabe file de côté.
      p.y = ground + (speed ? Math.abs(Math.sin(a.stride * 40)) * 0.008 : 0);
      a.object.rotation.set(0, a.yaw + Math.PI / 2, speed ? Math.sin(a.stride * 40) * 0.05 : 0, 'YXZ');
    }
  }
}
