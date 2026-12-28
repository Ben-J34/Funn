import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, float, max, mix, modelWorldMatrix, modelWorldMatrixInverse, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '../core/noise';
import { drawnFlame } from './drawn';
import { gustAt, windDir, windForce } from './gusts';
import { daylight } from './sky';
import { Tracks } from './tracks';
import type { Quality } from '../core/quality';
import type { Textures } from './textures';
import type { N } from './tsl';
import type { Items } from './items';
import { Particles } from './particles';

interface Glow { light: THREE.PointLight; owner: THREE.Object3D | null; base: number; flicker: number; left: number }
const PLUME = new THREE.Vector3();

export interface Fire { mesh: THREE.Mesh; object: THREE.Object3D; hearth: THREE.Mesh; left: number; total: number }

/** Langues de feu : des plans décalés, chacun avec sa hauteur et son rythme (`tongue`). */
function tongues(list: [x: number, z: number, wide: number, tall: number][]): THREE.BufferGeometry {
  return mergeGeometries(list.map(([x, z, w, h], i) => {
    const g = new THREE.PlaneGeometry(w, h, 1, 6).translate(x, h * 0.45, z), n = g.attributes.position.count;
    g.setAttribute('tongue', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => i * 0.37 + 0.11), 1));
    return g;
  }));
}

/** Bûches croisées et lit de braises. */
export function hearthGeometry(): THREE.BufferGeometry {
  const rand = rng(77), parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.5, len = 0.42 + rand() * 0.16, thick = 0.028 + rand() * 0.018, g = new THREE.CylinderGeometry(thick * 0.8, thick, len, 8, 5), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const bump = 1 + 0.16 * Math.sin(p.getY(k) * 31 + i * 2 + Math.atan2(p.getZ(k), p.getX(k)) * 3);
      p.setXYZ(k, p.getX(k) * bump, p.getY(k), p.getZ(k) * bump);
    }
    g.computeVertexNormals();
    // Appuyées les unes sur les autres : un bout au sol, l'autre au milieu, plus haut.
    parts.push(g.rotateZ(Math.PI / 2 - 0.32 - rand() * 0.22).translate(len * 0.42, 0.1, 0).rotateY(a));
  }
  for (let i = 0; i < 26; i++) {
    const a = rand() * 6.28, d = Math.sqrt(rand()) * 0.24, s = 0.014 + rand() * 0.022;
    parts.push(new THREE.IcosahedronGeometry(s, 0).scale(1, 0.7, 1).rotateY(rand() * 6).translate(Math.cos(a) * d, 0.012, Math.sin(a) * d));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/**
 * Effets visibles dans le monde. Les lumières sont créées une fois pour toutes, éteintes :
 * en ajouter une en cours de partie forcerait à recompiler tous les matériaux.
 */
export class Effects {
  readonly group = new THREE.Group();
  private readonly glows: Glow[];
  private readonly fires: Fire[] = [];
  /** En dessin, une lumière proche porte par paliers : la même force brûlerait le sable. */
  private readonly reach: number;
  private readonly flameMaterial: THREE.MeshBasicNodeMaterial;
  private readonly flameGeometry = tongues([[0, 0, 1.1, 1.6]]);
  /** Un feu de bois : une grande langue, d'autres plus basses autour. */
  private readonly blazeGeometry = tongues([[0, 0, 0.72, 1.5], [-0.17, 0.09, 0.5, 0.95], [0.18, 0.07, 0.46, 1.1], [0.03, 0.16, 0.42, 0.7], [-0.06, -0.12, 0.6, 1.2]]);
  private readonly hearthGeometry = hearthGeometry();
  private readonly hearthMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  readonly tracks: Tracks;
  private readonly beaconMaterial: THREE.SpriteNodeMaterial;
  private beacons: THREE.Sprite[] = [];
  private beaconLeft = 0;
  private kick = 0;
  readonly particles: Particles;
  /** Roulis dû à une secousse. */
  shake = 0;
  private smokeIn = 0;

  constructor(q: Quality, tex: Textures) {
    this.reach = tex.paint ? 0.3 : 1;
    this.particles = new Particles(q, tex);
    this.tracks = new Tracks(q);
    this.group.add(this.particles.mesh, this.tracks.mesh);
    this.glows = Array.from({ length: q.glows }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.8);
      this.group.add(light);
      return { light, owner: null, base: 0, flicker: 0, left: 0 };
    });

    const p: N = uv(), own: N = attribute('tongue', 'float');
    const rise: N = vec2(p.x.mul(0.3).add(own.mul(3.7)), p.y.mul(0.24).sub(time.mul(own.mul(0.13).add(0.4))));
    const n: N = (texture(tex.noise, rise) as N).r.mul(0.65).add((texture(tex.noise, rise.mul(2.3)) as N).r.mul(0.35));
    // La langue ondule de plus en plus vers le haut, et se déchire en lambeaux.
    const waver: N = (texture(tex.noise, vec2(own.mul(5.1), p.y.mul(0.16).sub(time.mul(0.31)))) as N).r.sub(0.5);
    const side: N = p.x.sub(0.5).add(waver.mul(p.y).mul(1.1)).abs().mul(2);
    const width: N = max(float(1).sub(p.y).pow(0.8).mul(smoothstep(-0.12, 0.2, p.y)), 0.01);
    const shreds: N = (texture(tex.noise, vec2(p.x.mul(0.9).add(own), p.y.mul(0.42).sub(time.mul(0.85)))) as N).g;
    const body: N = float(1).sub(side.div(width)).add(n.sub(0.5).mul(1.5)).sub(shreds.mul(p.y).mul(0.75)).toVar();
    const flame: N = smoothstep(0.02, 0.3, body).mul(smoothstep(0, 0.07, p.y)).mul(smoothstep(1, 0.7, p.y));
    // Cœur presque transparent à la base, jaune au milieu, rouge sombre aux bords : jamais blanc uni.
    const heat: N = smoothstep(0.05, 0.85, body).mul(float(1.1).sub(p.y.mul(0.7))).toVar();
    const tint: N = mix(mix(vec3(0.55, 0.045, 0.004), vec3(1.5, 0.36, 0.035), smoothstep(0.05, 0.4, heat)), vec3(2.3, 1.15, 0.3), smoothstep(0.4, 0.95, heat));
    // Fondu ordinaire, pas additif : en plein jour, la lumière s'ajoutait au sable et tout virait au blanc.
    this.flameMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, fog: false });
    // La flamme se couche sous la rafale, de plus en plus vers la pointe.
    const blow: N = gustAt((modelWorldMatrix as N).mul(vec4(0, 0, 0, 1)).xyz).mul(windForce).mul(p.y.mul(p.y)).mul(0.24);
    this.flameMaterial.positionNode = (positionLocal as N).add((modelWorldMatrixInverse as N).mul(vec4(windDir.x.mul(blow), blow.mul(-0.25), windDir.y.mul(blow), 0)).xyz);
    this.flameMaterial.colorNode = tint;
    this.flameMaterial.opacityNode = flame.mul(smoothstep(-0.05, 0.4, heat).mul(0.55).add(0.3)).mul(float(1).sub(smoothstep(0.22, 0, p.y).mul(0.5)));

    if (tex.paint) {
      const { tone, alpha } = drawnFlame(body, p.y);
      this.flameMaterial.colorNode = tone;
      this.flameMaterial.opacityNode = alpha.mul(smoothstep(0, 0.07, p.y));
    }

    // Bois charbonné, fendu de rouge ; ce qui touche le sol est en braise et respire.
    const at: N = positionGeometry, crack: N = (texture(tex.noise, at.xz.mul(1.9).add(at.y.mul(2.3))) as N).g;
    const pulse: N = (texture(tex.noise, at.xz.mul(0.7).add(time.mul(0.045))) as N).r;
    const ember: N = smoothstep(0.2, 0.01, at.y).mul(smoothstep(0.42, 0.62, crack.mul(0.6).add(pulse.mul(0.45)))).add(smoothstep(0.035, 0.005, at.y).mul(pulse).mul(0.7));
    const ash: N = smoothstep(0.45, 0.95, (normalWorldGeometry as N).y).mul(smoothstep(0.4, 0.65, (texture(tex.noise, (positionWorld as N).xz.mul(3)) as N).g));
    this.hearthMaterial.colorNode = mix(vec3(0.018, 0.015, 0.013), vec3(0.24, 0.225, 0.21), ash.mul(0.75));
    this.hearthMaterial.emissiveNode = vec3(2.6, 0.42, 0.045).mul(ember);

    const c: N = p.sub(0.5).length().mul(2);
    this.beaconMaterial = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const ring: N = smoothstep(0.2, 0, c.sub(time.mul(0.8).fract()).abs()).mul(float(1).sub(time.mul(0.8).fract()));
    this.beaconMaterial.colorNode = vec3(0.35, 0.95, 0.85).mul(smoothstep(0.35, 0, c).add(ring)).mul(smoothstep(1, 0.8, c));
  }

  /** Un exemplaire de chaque matière qui n'apparaît qu'en jeu : à dessiner une fois avant de commencer. */
  samples(): THREE.Object3D[] {
    const hearth = new THREE.Mesh(this.hearthGeometry, this.hearthMaterial);
    hearth.castShadow = true;
    return [hearth, new THREE.Mesh(this.blazeGeometry, this.flameMaterial)];
  }

  /** Attache une lumière à un objet ; la plus ancienne ou la plus faible cède sa place. */
  glow(owner: THREE.Object3D, color: number, intensity: number, seconds = Infinity, flicker = 0): void {
    const slot = this.glows.find((g) => g.owner === owner) ?? this.glows.find((g) => !g.owner) ?? this.glows.reduce((a, b) => (b.left < a.left ? b : a));
    Object.assign(slot, { owner, base: intensity, flicker, left: seconds });
    slot.light.color.set(color);
  }

  /** La lumière d'un objet passe à celui qui le remplace. */
  reglow(from: THREE.Object3D, to: THREE.Object3D): void {
    for (const g of this.glows) if (g.owner === from) g.owner = to;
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
    const mesh = new THREE.Mesh(this.blazeGeometry, this.flameMaterial), hearth = new THREE.Mesh(this.hearthGeometry, this.hearthMaterial);
    hearth.position.copy(object.position);
    hearth.rotation.y = object.position.x * 7;
    hearth.scale.setScalar(Math.min(1.25, size * 1.15));
    hearth.castShadow = true;
    mesh.scale.setScalar(size);
    mesh.position.copy(object.position);
    mesh.renderOrder = 3;
    this.group.add(mesh, object, hearth);
    this.fires.push({ mesh, object, hearth, left: seconds, total: seconds });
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
    f.left = Math.max(f.left, Math.min(600, f.left + seconds));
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
  update(dt: number, now: number, eye: THREE.Vector3, wear: (x: number, z: number) => number): void {
    const puff = (this.smokeIn -= dt) <= 0;
    if (puff) this.smokeIn = 0.14;
    for (const g of this.glows) {
      if (g.owner) g.owner.getWorldPosition(g.light.position).y += 0.6;
      if (g.owner && (g.left -= dt) <= 0) g.owner = null;
      const wobble = 1 + g.flicker * (Math.sin(now * 11) * 0.5 + Math.sin(now * 17.3 + 1) * 0.5);
      // Au grand jour, le même feu éclaire à peine le sol.
      g.light.intensity = g.owner ? (g.base * wobble) / (1.15 + 1.4 * daylight.value) * this.reach * Math.min(1, g.left / 3) : 0;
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
        this.group.remove(f.mesh, f.object, f.hearth);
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
    this.particles.update(dt);
    this.tracks.update(now);
  }
}
