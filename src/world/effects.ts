import * as THREE from 'three/webgpu';
import { float, max, mix, smoothstep, texture, time, uv, vec2, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import type { Textures } from './textures';
import type { N } from './tsl';
import type { Items } from './items';
import { Particles } from './particles';

interface Glow { light: THREE.PointLight; owner: THREE.Object3D | null; base: number; flicker: number; left: number }
const PLUME = new THREE.Vector3();

export interface Fire { mesh: THREE.Mesh; object: THREE.Object3D; left: number; total: number }

/**
 * Effets visibles dans le monde. Les lumières sont créées une fois pour toutes, éteintes :
 * en ajouter une en cours de partie forcerait à recompiler tous les matériaux.
 */
export class Effects {
  readonly group = new THREE.Group();
  private readonly glows: Glow[];
  private readonly fires: Fire[] = [];
  private readonly flameMaterial: THREE.MeshBasicNodeMaterial;
  private readonly flameGeometry = new THREE.PlaneGeometry(1.1, 1.6).translate(0, 0.72, 0);
  private readonly beaconMaterial: THREE.SpriteNodeMaterial;
  private beacons: THREE.Sprite[] = [];
  private beaconLeft = 0;
  private kick = 0;
  readonly particles: Particles;
  /** Roulis dû à une secousse. */
  shake = 0;
  private smokeIn = 0;

  constructor(q: Quality, tex: Textures) {
    this.particles = new Particles(q, tex);
    this.group.add(this.particles.mesh);
    this.glows = Array.from({ length: q.glows }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.8);
      this.group.add(light);
      return { light, owner: null, base: 0, flicker: 0, left: 0 };
    });

    const p: N = uv();
    const rise: N = vec2(p.x.mul(0.35), p.y.mul(0.3).sub(time.mul(0.42)));
    const n: N = (texture(tex.noise, rise) as N).r.mul(0.65).add((texture(tex.noise, rise.mul(2.3)) as N).r.mul(0.35));
    const side: N = p.x.sub(0.5).add(n.sub(0.5).mul(0.55).mul(p.y)).abs().mul(2);
    const body: N = float(1).sub(side.div(max(float(1).sub(p.y).pow(0.7).mul(1.05), 0.01))).add(n.sub(0.5).mul(1.3));
    const flame: N = smoothstep(0.08, 0.6, body).mul(smoothstep(0, 0.12, p.y)).mul(smoothstep(1, 0.6, p.y));
    this.flameMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.flameMaterial.colorNode = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.18), smoothstep(0.25, 0.95, body)).mul(3).mul(flame);

    const c: N = p.sub(0.5).length().mul(2);
    this.beaconMaterial = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const ring: N = smoothstep(0.2, 0, c.sub(time.mul(0.8).fract()).abs()).mul(float(1).sub(time.mul(0.8).fract()));
    this.beaconMaterial.colorNode = vec3(0.35, 0.95, 0.85).mul(smoothstep(0.35, 0, c).add(ring)).mul(smoothstep(1, 0.8, c));
  }

  /** Attache une lumière à un objet ; la plus ancienne ou la plus faible cède sa place. */
  glow(owner: THREE.Object3D, color: number, intensity: number, seconds = Infinity, flicker = 0): void {
    const slot = this.glows.find((g) => g.owner === owner) ?? this.glows.find((g) => !g.owner) ?? this.glows.reduce((a, b) => (b.left < a.left ? b : a));
    Object.assign(slot, { owner, base: intensity, flicker, left: seconds });
    slot.light.color.set(color);
  }

  unglow(owner: THREE.Object3D): void {
    for (const g of this.glows) if (g.owner === owner) g.owner = null;
  }

  /** Petite flamme à porter, en croix pour se voir sous tous les angles. */
  flame(size: number, x: number): THREE.Group {
    const g = new THREE.Group();
    for (const turn of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(this.flameGeometry, this.flameMaterial);
      m.rotation.y = turn;
      m.renderOrder = 3;
      g.add(m);
    }
    g.scale.setScalar(size);
    g.position.set(x, 0.05, 0);
    return g;
  }

  /** L'objet brûle sur place puis disparaît. */
  ignite(object: THREE.Object3D, seconds: number, size: number): void {
    const mesh = new THREE.Mesh(this.flameGeometry, this.flameMaterial);
    mesh.scale.setScalar(size);
    mesh.position.copy(object.position);
    mesh.renderOrder = 3;
    this.group.add(mesh, object);
    this.fires.push({ mesh, object, left: seconds, total: seconds });
    this.glow(object, 0xff8a3c, 22 * size, seconds, 0.35);
  }

  /** Feu à portée de chaleur, le plus proche. */
  fireNear(p: THREE.Vector3, reach: number): Fire | null {
    let best: Fire | null = null;
    for (const f of this.fires) {
      const d = Math.hypot(f.mesh.position.x - p.x, f.mesh.position.z - p.z);
      if (d < reach) { best = f; reach = d; }
    }
    return best;
  }

  /** Nourrit un feu : il repart pour `seconds` de plus. */
  feed(f: Fire, seconds: number): void {
    f.left = Math.min(600, f.left + seconds);
    f.total = Math.max(f.total, f.left);
    this.glow(f.object, 0xff8a3c, 22 * f.mesh.scale.x, f.left, 0.35);
  }

  /** Fait apparaître chaque matière à travers le décor. */
  reveal(items: Items, seconds: number): void {
    for (const b of this.beacons) this.group.remove(b);
    this.beacons = items.pickups.filter((p) => p.away <= 0).map((p) => {
      const s = new THREE.Sprite(this.beaconMaterial);
      s.position.copy(p.home).y += 0.4;
      s.renderOrder = 4;
      this.group.add(s);
      return s;
    });
    this.beaconLeft = seconds;
  }

  blast(): void {
    this.kick = 1;
    const el = document.getElementById('flash')!;
    el.classList.remove('on');
    void el.offsetWidth; // relance l'animation
    el.classList.add('on');
  }

  /** `wear` : vitesse à laquelle un feu se consume à cet endroit (1 au sec, plus sous la pluie). */
  update(dt: number, now: number, eye: THREE.Vector3, wind: number, wear: (x: number, z: number) => number): void {
    const puff = (this.smokeIn -= dt) <= 0;
    if (puff) this.smokeIn = 0.14;
    for (const g of this.glows) {
      if (g.owner) g.owner.getWorldPosition(g.light.position).y += 0.6;
      if (g.owner && (g.left -= dt) <= 0) g.owner = null;
      const wobble = 1 + g.flicker * (Math.sin(now * 11) * 0.5 + Math.sin(now * 17.3 + 1) * 0.5);
      g.light.intensity = g.owner ? g.base * wobble * Math.min(1, g.left / 3) : 0;
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.left -= dt * wear(f.mesh.position.x, f.mesh.position.z);
      const glow = this.glows.find((g) => g.owner === f.object);
      if (glow) glow.left = f.left;
      f.mesh.rotation.y = Math.atan2(eye.x - f.mesh.position.x, eye.z - f.mesh.position.z);
      const life = Math.max(0, f.left / f.total);
      f.mesh.scale.y = f.mesh.scale.x * Math.min(1, life * 3);
      f.object.scale.setScalar(0.3 + 0.7 * life);
      if (puff && life > 0.02 && eye.distanceTo(f.mesh.position) < 45) {
        PLUME.copy(f.mesh.position).y += 0.75 * f.mesh.scale.y;
        this.particles.burst('fumee', PLUME, 1);
        PLUME.y = f.mesh.position.y + 0.2;
        if (Math.random() < 0.55) this.particles.burst('escarbille', PLUME, 1);
      }
      if (f.left <= 0) {
        this.unglow(f.object);
        this.group.remove(f.mesh, f.object);
        this.fires.splice(i, 1);
      }
    }
    if (this.beaconLeft > 0) {
      this.beaconLeft -= dt;
      for (const b of this.beacons) b.scale.setScalar(0.35 + eye.distanceTo(b.position) * 0.06);
      if (this.beaconLeft <= 0) {
        for (const b of this.beacons) this.group.remove(b);
        this.beacons = [];
      }
    }
    this.kick = Math.max(0, this.kick - dt * 1.1);
    this.shake = this.kick ** 2 * Math.sin(now * 38) * 0.07;
    this.particles.update(dt, wind);
  }
}
