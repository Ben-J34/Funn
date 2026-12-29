import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, float, floor, fract, mix, positionGeometry, sin, smoothstep, texture, time, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { LAGOON } from './grande';
import { isle } from './isle';
import { WORLD_SIZE, heightAt, jungle, shoreZ } from './terrain';
import { toView } from './materials';
import type { Textures } from './textures';
import type { N } from './tsl';
import { walker } from './crop';
import { ebb } from './tide';

/**
 * Petite vie sans règles : papillons le jour, lucioles la nuit, bancs de poissons dans les hauts-fonds.
 * Tout se calcule dans le vertex shader, un appel de dessin par essaim.
 */

/** Côté du carré qui suit le joueur : ce qui en sort d'un côté rentre de l'autre, trop loin pour qu'on le voie. */
const AREA = 22;

function swarm(shape: THREE.BufferGeometry, seeds: Float32Array, material: THREE.Material): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.instanceCount = seeds.length / 4;
  g.index = shape.index;
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.layers.set(DETAIL);
  return mesh;
}

const seeds = (n: number, seed: number): Float32Array => {
  const rand = rng(seed);
  return Float32Array.from({ length: n * 4 }, () => rand());
};

export class Swarms {
  readonly group = new THREE.Group();
  private readonly butterflies: THREE.Mesh;
  private readonly fireflies: THREE.Mesh;
  private readonly fish: THREE.Mesh;
  private readonly bats: THREE.Mesh;
  /** Part des papillons et des lucioles dehors, 0 à 1. */
  private readonly out: N = uniform(new THREE.Vector3());

  constructor(q: Quality, tex: Textures) {
    const seed: N = attribute('seed', 'vec4');
    /** Point errant, posé sur le relief, et densité de jungle à cet endroit. */
    const roam = (speed: number, low: number, high: number): { at: N; wild: N } => {
      const t: N = time.mul(speed).add(seed.w.mul(60)), drift: N = vec2(sin(t.mul(0.7)).add(sin(t.mul(0.31)).mul(1.6)), cos(t.mul(0.53)).add(sin(t.mul(0.23)).mul(1.4)));
      const free: N = seed.xy.mul(AREA).add(drift);
      const flat: N = free.sub(floor(free.sub(cameraPosition.xz as N).div(AREA).add(0.5)).mul(AREA)).toVar();
      const land: N = (texture(tex.height, flat.div(WORLD_SIZE).add(0.5)) as N).level(0).toVar();
      const y: N = land.r.add(mix(float(low), float(high), seed.z)).add(sin(t.mul(2.1)).mul(0.18));
      return { at: vec3(flat.x, y, flat.y).toVar(), wild: land.a };
    };
    // Rien non plus au ras de l'œil : une aile y couvrirait un quart de l'image.
    const near = (at: N): N => smoothstep(AREA * 0.5, AREA * 0.36, (at.xz as N).distance((cameraPosition as N).xz)).mul(smoothstep(0.4, 1.1, at.distance(cameraPosition)));

    // Papillons : deux ailes qui battent autour du corps.
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.012, 0.034, 0, 0.03, 0.028, 0, -0.022, 0, 0, -0.012, -0.034, 0, 0.03, -0.028, 0, -0.022], 3));
    wing.setIndex([0, 1, 2, 0, 2, 3, 0, 5, 4, 0, 3, 5]);
    const flutter = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
    const side: N = (positionGeometry as N).x.abs().div(0.034);
    flutter.colorNode = mix(mix(vec3(0.5, 0.34, 0.1), vec3(0.2, 0.33, 0.44), smoothstep(0.55, 0.6, fract(seed.x.mul(17)))), vec3(0.05, 0.04, 0.03), smoothstep(0.55, 1, side).mul(0.8));
    const beat: N = sin(time.mul(17).add(seed.w.mul(40))).mul(0.9).add(0.35), a: N = time.mul(0.4).add(seed.z.mul(50)).add(sin(time.mul(0.9).add(seed.x.mul(9))));
    // Chaque aile prend la lumière selon son battement.
    const lean: N = sin(beat).mul((positionGeometry as N).x.sign().negate());
    flutter.normalNode = toView(varying(vec3(lean.mul(cos(a)), cos(beat), lean.mul(sin(a)).negate()) as N));
    flutter.roughnessNode = mix(float(0.75), float(0.45), side);
    flutter.metalnessNode = float(0);
    flutter.positionNode = Fn(() => {
      const { at, wild } = roam(0.55, 0.35, 2), p: N = (positionGeometry as N).toVar(), x: N = p.x.mul(cos(beat)), y: N = p.x.abs().mul(sin(beat));
      const size: N = near(at).mul(1.25).mul(this.out.x).mul(smoothstep(0.02, 0.2, wild));
      return at.add(vec3(x.mul(cos(a)).add(p.z.mul(sin(a))), y.add(beat.mul(-0.006)), p.z.mul(cos(a)).sub(x.mul(sin(a)))).mul(size));
    })() as N;
    const many = q.smallShadows ? 60 : 34;
    this.butterflies = swarm(wing, seeds(many, 5), flutter);

    // Chauves-souris : au crépuscule, au-dessus des cimes, en crochets brusques.
    const skin = new THREE.BufferGeometry();
    skin.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.012, 0.05, 0.02, 0, 0, 0, -0.012, -0.06, -0.02, 0, 0, 0.14, 0, 0.055, 0.11, 0, -0.05, 0.29, 0, -0.015, -0.14, 0, 0.055, -0.11, 0, -0.05, -0.29, 0, -0.015], 3));
    skin.setIndex([0, 1, 2, 0, 2, 3, 0, 4, 1, 1, 4, 5, 1, 5, 2, 4, 6, 5, 0, 3, 7, 3, 8, 7, 3, 2, 8, 7, 8, 9]);
    skin.computeVertexNormals();
    const dusk = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9, color: 0x1b1513 });
    dusk.positionNode = Fn(() => {
      const t: N = time.mul(0.62).add(seed.w.mul(90)), turn = (u: N): N => vec2(sin(u.mul(1.1)).mul(5.5).add(sin(u.mul(2.7).add(seed.x.mul(6))).mul(1.7)), cos(u.mul(0.83)).mul(5.5).add(cos(u.mul(3.1).add(seed.y.mul(6))).mul(1.5)));
      const free: N = seed.xy.mul(AREA * 2).add(turn(t)), flat: N = free.sub(floor(free.sub(cameraPosition.xz as N).div(AREA * 2).add(0.5)).mul(AREA * 2)).toVar();
      const land: N = (texture(tex.height, flat.div(WORLD_SIZE).add(0.5)) as N).level(0).toVar(), dir: N = turn(t.add(0.03)).sub(turn(t)).normalize().toVar();
      const flap: N = sin(time.mul(31).add(seed.z.mul(40))), p: N = positionGeometry, far: N = flat.distance((cameraPosition as N).xz);
      const size: N = this.out.z.mul(smoothstep(AREA, AREA * 0.75, far)).mul(smoothstep(0.02, 0.25, land.a)).mul(1.15);
      const y: N = p.y.add(p.x.abs().mul(flap).mul(0.75)), x: N = p.x.mul(float(1).sub(flap.abs().mul(0.25)));
      return vec3(flat.x, land.r.add(seed.z.mul(4).add(5.5)).add(sin(t.mul(4.3)).mul(0.9)), flat.y).add(vec3(dir.y.mul(x).add(dir.x.mul(p.z)), y, dir.y.mul(p.z).sub(dir.x.mul(x))).mul(size));
    })() as N;
    this.bats = swarm(skin, seeds(q.smallShadows ? 14 : 9, 12), dusk);

    // Lucioles : un point de lumière verte qui s'allume et s'éteint.
    const glow = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pulse: N = smoothstep(-0.2, 0.9, sin(time.mul(seed.z.mul(0.9).add(0.8)).add(seed.w.mul(30))));
    const halo: N = float(1).sub((uv() as N).sub(0.5).length().mul(2)).max(0).pow(2.6);
    glow.colorNode = vec3(0.62, 0.95, 0.26).mul(halo).mul(2.2);
    glow.opacityNode = pulse.mul(this.out.y) as N;
    const spark = roam(0.32, 0.25, 1.7);
    glow.positionNode = spark.at;
    glow.scaleNode = near(spark.at).mul(smoothstep(0.02, 0.25, spark.wild)).mul(0.2);
    this.fireflies = swarm(new THREE.PlaneGeometry(1, 1), seeds(q.smallShadows ? 260 : 150, 6), glow);

    // Poissons : chaque banc tourne au-dessus d'un fond assez profond, et s'ouvre devant le marcheur.
    const homes: [number, number, number][] = [];
    // Le lagon en est plein.
    if (isle.id === 'grande') for (const [x, z] of [[-26, 84], [-9, 80], [9, 84], [27, 86], [-14, 96], [16, 98]]) if (heightAt(x, z) < -0.7) homes.push([x, z, heightAt(x, z)]);
    if (isle.id !== 'grande') for (let x = -20; x <= 21 && homes.length < 4; x += 13) {
      let z = shoreZ(x);
      while (z < (isle.far ? 125 : 95) && heightAt(x, z) > -0.85) z += 0.5;
      homes.push([x, z + 1, heightAt(x, z)]);
    }
    const scale = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.2 });
    const body = new THREE.BufferGeometry(), ring = [[0.1, 0], [0.05, 0.022], [0, 0.026], [-0.05, 0.012], [-0.07, 0.006], [-0.1, 0.026]];
    const pos: number[] = [], nor: number[] = [], index: number[] = [];
    ring.forEach(([z, r], i) => {
      for (const [x, y] of [[0, 1], [0.42, 0], [0, -1], [-0.42, 0]]) {
        // La queue est une lame, le reste un fuseau.
        pos.push(x * r * (i > 4 ? 0.1 : 1), y * r, z);
        nor.push(x * 2, y, 0);
      }
      if (i) for (let k = 0; k < 4; k++) {
        const a = (i - 1) * 4 + k, b = (i - 1) * 4 + ((k + 1) % 4);
        index.push(a, b, a + 4, b, b + 4, a + 4);
      }
    });
    body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    body.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    body.setIndex(index);
    const p: N = positionGeometry, back: N = smoothstep(-0.02, 0.022, p.y);
    scale.colorNode = mix(vec3(0.42, 0.47, 0.46), vec3(0.07, 0.11, 0.1), back);
    scale.positionNode = Fn(() => {
      const t: N = time.mul(0.35).add(seed.w.mul(0.9)), ring: N = seed.x.mul(1.1).add(0.7), a: N = t.add(seed.w.mul(6.283)).toVar();
      const home: N = attribute('home', 'vec3');
      const at: N = vec3(home.x.add(cos(a).mul(ring).mul(1.5)), home.y.add(seed.z.mul(0.32)).add(sin(t.mul(2)).mul(0.04)), home.z.add(sin(a).mul(ring))).toVar();
      const off: N = at.xz.sub(walker.xz), d: N = off.length().max(0.05).toVar();
      at.addAssign(vec3(off.x, 0, off.y).div(d).mul(smoothstep(2.6, 0.4, d)).mul(1.7));
      // Le corps ondule de plus en plus vers la queue ; cap le long du cercle.
      const wag: N = sin(time.mul(11).add(seed.x.mul(30)).add(p.z.mul(26))).mul(float(0.1).sub(p.z)).mul(0.13), size: N = seed.y.mul(0.7).add(0.8)
        // La mer retirée, ils sont partis avec elle.
        .mul(smoothstep(0.12, 0.3, ebb.negate().sub(home.y)));
      const x: N = p.x.add(wag).mul(size), z: N = p.z.mul(size), dir: N = vec2(sin(a).mul(-1.5), cos(a)).normalize();
      return at.add(vec3(dir.y.mul(x).add(dir.x.mul(z)), p.y.mul(size), dir.y.mul(z).sub(dir.x.mul(x))));
    })() as N;
    const shoal = q.smallShadows ? 26 : 14, all = seeds(homes.length * shoal, 9);
    this.fish = swarm(body, all, scale);
    this.fish.geometry.setAttribute('home', new THREE.InstancedBufferAttribute(Float32Array.from({ length: homes.length * shoal * 3 }, (_, i) => {
      const [x, z, floor] = homes[Math.floor(i / 3 / shoal)];
      return [x, floor + 0.22, z][i % 3];
    }), 3));
    this.group.add(this.butterflies, this.fireflies, this.fish, this.bats);
  }

  /** L'insecte qu'on a autour de soi, s'il y en a. */
  about(eye: THREE.Vector3): 'papillon' | 'luciole' | 'chauvesouris' | null {
    if (jungle(eye.x, eye.z, heightAt(eye.x, eye.z)) < 0.25) return null;
    const { x, y, z } = this.out.value as THREE.Vector3;
    return x > 0.5 ? 'papillon' : z > 0.6 ? 'chauvesouris' : y > 0.5 ? 'luciole' : null;
  }

  /** `day` : 1 en plein jour, 0 la nuit ; la pluie met tout le monde à l'abri. `stir` : part des insectes en vie à cette saison. */
  update(day: number, rain: number, eye: THREE.Vector3, stir = 1): void {
    const dry = Math.max(0, 1 - rain * 3) * stir, ease = (v: number) => Math.max(0, Math.min(1, v));
    this.out.value.set(ease((day - 0.45) * 3) * dry, ease((0.42 - day) * 5) * dry, ease((0.5 - day) * 6) * ease((day - 0.03) * 14) * dry);
    this.bats.visible = this.out.value.z > 0.01;
    this.butterflies.visible = this.out.value.x > 0.01;
    this.fireflies.visible = this.out.value.y > 0.01;
    this.fish.visible = eye.z > (isle.id === 'grande' ? LAGOON.z - 48 : isle.far ? -1e3 : 20);
  }
}
