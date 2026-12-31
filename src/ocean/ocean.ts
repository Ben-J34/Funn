import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraPosition, clamp, exp, float, fract, log2, max, mix, normalize, positionWorld, pow, reflect, smoothstep,
  texture, time, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Quality } from '../core/quality';
import type { Textures } from '../world/textures';
import { force, hue } from '../world/awake';
import { dark, daylight, hazeColor, sunColor, sunDir, zenith } from '../world/sky';
import { drawnWater } from '../world/drawn';
import { WORLD_SIZE, calm, heightAt, layOf } from '../world/terrain';
import { clean, lapping, seaAt, seaLevel } from '../world/tide';
import type { N as Node } from '../world/tsl';
import { SHOAL_DEPTH, SHOAL_MIN, WaveProbe } from './probe';
import { SHORE, ashore, driftAt, heave, lobes, sheetAt, surge } from './shore';
import { cpuSimulation, gpuSimulation } from './simulation';
import { hiddenByRelief } from '../world/sight';
import { MAX_TILES, selectTiles, under } from './tiles';

/** Portée du niveau le plus fin, en nombre de tuiles ; en dessous de 2,5 le fondu ne se referme plus. */
const RANGE = 3;
/** Au-delà de tant de mètres, une vague ne bouge pas assez d'une image à l'autre pour la recalculer à chaque fois. */
const FAR_SEA = 30;

/** Le sol sous l'eau : altitude, et profondeur positive. */
function seabed(tex: Textures, xz: Node): Node {
  return (texture(tex.height, xz.div(WORLD_SIZE).add(0.5)) as Node).level(0).r;
}

/** Eau abritée, de 0 à 1 : le relevé la porte en négatif à la place de l'herbe. Toutes les îles n'en ont pas. */
const SHELTERED = layOf().sheltered;
const shelter = (tex: Textures, xz: Node): Node =>
  SHELTERED ? (texture(tex.height, xz.div(WORLD_SIZE).add(0.5)) as Node).level(0).g.negate().clamp(0, 1) : float(0);

/** La houle s'écrase sur les hauts-fonds, les longues vagues d'abord. */
const shoaling = (depth: Node, index: number): Node =>
  mix(float(SHOAL_MIN[index]), float(1), smoothstep(0.2, SHOAL_DEPTH[index], depth));

/** Rouleaux de bord : trains de crêtes qui avancent vers les profondeurs décroissantes. */
function breaker(depth: Node, drift: Node): { phase: Node; height: Node } {
  const phase: Node = fract(depth.mul(0.55).add(time.mul(0.15)).add(drift));
  const crest: Node = smoothstep(0, 0.16, phase).mul(smoothstep(1, 0.16, phase));
  const zone: Node = smoothstep(0.0, 0.7, depth).mul(smoothstep(5.5, 1.6, depth));
  return { phase, height: pow(crest, 1.6).mul(zone).mul(0.62) };
}

/** Ce qu'une eau abritée retire à la houle. */
const LULL = 0.8;

export class Ocean {
  readonly mesh: THREE.Mesh;
  /** Position (xz) du radeau : les rouleaux s'aplatissent autour, sinon ils le traversent. */
  readonly calm: Node = uniform(new THREE.Vector2(1e4, 1e4));
  /** Sa flottaison : demi-largeur, demi-longueur, cap (sinus, cosinus), et son allure : la mer écume contre lui et derrière lui. */
  readonly wake: Node = uniform(new THREE.Vector4(1, 1, 0, 1));
  readonly pace: Node = uniform(0);
  private readonly sim;
  private readonly probe: WaveProbe;
  private now = 0;
  private readonly tiles: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly tileSize: number;

  constructor(q: Quality, webgpu: boolean, tex: Textures, skyColor: Node) {
    this.sim = webgpu ? gpuSimulation(q.oceanN, q.oceanCascades) : cpuSimulation(q.oceanCascades);
    this.probe = new WaveProbe(this.sim.cascades[0].N, this.sim.cascades.map((c) => c.L));
    this.tileSize = q.oceanPatch * q.oceanMinSpacing;

    const n = q.oceanPatch;
    const grid = new THREE.PlaneGeometry(n, n, n, n).rotateX(-Math.PI / 2).translate(n / 2, 0, n / 2);
    this.geometry.index = grid.index;
    this.geometry.setAttribute('position', grid.attributes.position);
    this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES * 4), 4);
    this.tiles.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('tile', this.tiles);
    // Par défaut l'infini : WebGPU refuse de dessiner, WebGL2 ne dit rien.
    this.geometry.instanceCount = 0;

    this.mesh = new THREE.Mesh(this.geometry, this.material(q, tex, skyColor));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Hauteur de l'eau en un point du monde, à l'instant de la dernière image. */
  readonly surface = (x: number, z: number): number => {
    const level = seaAt(x, z);
    return level + this.probe.height(x, z, this.now, Math.max(0, level - heightAt(x, z))) * (1 - LULL * calm(x, z));
  };

  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, eye: THREE.Vector3, elapsed: number): void {
    this.now = elapsed;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem);
    const { data, count } = selectTiles(eye.x, eye.y, eye.z, this.tileSize, this.tileSize * RANGE, this.frustum, (x, z, size) => this.buried(eye, x, z, size));
    (this.tiles.array as Float32Array).set(data.subarray(0, count * 4));
    this.tiles.clearUpdateRanges();
    this.tiles.addUpdateRange(0, count * 4);
    this.tiles.needsUpdate = true;
    this.geometry.instanceCount = count;
    // La houle est calculée après coup : inutile si aucune mer ne se voit, et une fois sur deux suffit quand elle est loin.
    if (!count) return;
    let near = Infinity;
    for (let i = 0; i < count * 4; i += 4) near = Math.min(near, Math.hypot(Math.max(data[i] - eye.x, 0, eye.x - data[i] - data[i + 2]), Math.max(data[i + 1] - eye.z, 0, eye.z - data[i + 1] - data[i + 2])));
    if (near > FAR_SEA && Math.abs(elapsed - this.swelled) < 0.03) return;
    this.swelled = elapsed;
    this.sim.update(renderer, elapsed);
  }
  private swelled = -1;

  /** Relevé du sol, quand il est prêt : la mer qui passe sous l'île ou derrière une colline n'est pas dessinée. */
  relief: ((x: number, z: number) => number) | null = null;
  private readonly known = new Map<number, boolean>();
  private readonly from = new THREE.Vector3(1e9, 0, 0);

  private buried(eye: THREE.Vector3, x: number, z: number, size: number): boolean {
    const { relief: at } = this;
    if (!at) return false;
    // Le regard change peu d'un pas à l'autre : on garde la réponse.
    if (this.from.distanceTo(eye) > 1.2) {
      this.from.copy(eye);
      this.known.clear();
    }
    const key = (x * 1024 + z) * 1024 + size, before = this.known.get(key);
    if (before !== undefined) return before;
    const answer = under(at, x, z, size) || hiddenByRelief(at, eye, x + size / 2, z + size / 2, 4, size * 0.71 + 2, WORLD_SIZE);
    this.known.set(key, answer);
    return answer;
  }

  private material(q: Quality, tex: Textures, skyColor: Node): THREE.Material {
    const { cascades } = this.sim;
    const patch = q.oceanPatch, range = this.tileSize * RANGE;

    // --- Sommets : position au repos (xz) puis déplacement par la houle.
    const rest: Node = varying(
      Fn(() => {
        const tile: Node = attribute('tile', 'vec4');
        const g: Node = attribute('position', 'vec3').xz;
        const spacing: Node = tile.z.div(patch).toVar();
        const xz: Node = tile.xy.add(g.mul(spacing)).toVar();
        // Fondu CDLOD : les sommets impairs glissent vers la grille du niveau supérieur.
        const reach: Node = pow(float(2), tile.w).mul(range);
        const d: Node = vec3(xz.x, 0, xz.y).distance(cameraPosition);
        const morph: Node = clamp(d.sub(reach.mul(0.8)).div(reach.mul(0.2)), 0, 1).toVar();
        xz.subAssign(fract(g.mul(0.5)).mul(2).mul(spacing).mul(morph));
        return vec3(xz.x, xz.y, spacing.mul(morph.add(1)));
      })() as Node,
    );

    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide });
    // Sans cela, Three dessine toute la mer deux fois : l'envers, puis l'endroit.
    material.forceSinglePass = true;
    material.positionNode = Fn(() => {
      const xz: Node = rest.xy;
      const cover: Node = shelter(tex, xz).toVar(), level: Node = seaLevel(xz, cover).toVar();
      const above: Node = seabed(tex, xz).sub(level).toVar(), depth: Node = max(above.negate(), 0).toVar();
      const drift: Node = driftAt(tex, xz).toVar();
      const move: Node = vec3(0).toVar();
      cascades.forEach((c, i) => {
        const lod: Node = log2(max(rest.z.mul(c.N / c.L), 1)).add(0.4);
        move.addAssign((texture(c.displacement, xz.div(c.L)) as Node).level(lod).xyz.mul(shoaling(depth, i)));
      });
      const lee: Node = float(1).sub(cover).toVar(), swell: Node = mix(float(1 - LULL), float(1), lee);
      move.mulAssign(swell.mul(ashore(above)));
      const shore: Node = smoothstep(3, 0.2, depth).mul(lapping(xz, cover));
      const y: Node = move.y.add(breaker(depth, drift).height.mul(lee).mul(smoothstep(1.5, 4.5, xz.distance(this.calm)))).add(sheetAt(surge(drift), above).mul(shore)).add(level).add(heave(above));
      return vec3(xz.x.add(move.x), y, xz.y.add(move.z));
    })() as Node;

    // --- Pixels.
    const shaded: Node = Fn(() => {
      const xz: Node = rest.xy;
      const p: Node = positionWorld;
      const toEye: Node = cameraPosition.sub(p).toVar();
      const dist: Node = toEye.length().toVar();
      const V: Node = toEye.div(dist).toVar();
      const lee: Node = float(1).sub(shelter(tex, xz)).toVar(), level: Node = seaLevel(xz, lee.oneMinus()).toVar();
      const above: Node = seabed(tex, xz).sub(level).toVar(), depth: Node = max(above.negate(), 0).toVar();
      const drift: Node = driftAt(tex, xz).toVar();

      const slope: Node = vec2(0).toVar();
      const jac: Node = vec3(0).toVar(); // dDx/dx, dDz/dz, dDx/dz
      cascades.forEach((c, i) => {
        const uv: Node = xz.div(c.L);
        const k: Node = shoaling(depth, i).mul(mix(float(0.34), float(1), lee)).toVar();
        const d: Node = texture(c.derivatives, uv).mul(k).toVar();
        slope.addAssign(d.xy);
        jac.addAssign(vec3(d.z, d.w, (texture(c.displacement, uv) as Node).w.mul(k)));
      });
      const J: Node = jac.x.add(1).mul(jac.y.add(1)).sub(jac.z.mul(jac.z)).toVar();
      const sl: Node = slope.div(max(jac.xy.add(1), 0.25)).toVar();

      // --- Écume : crêtes qui se replient (jacobien), rouleaux, nappe du bord.
      const lace: Node = texture(tex.noise, xz.mul(0.13).add(vec2(time.mul(0.004), 0))).b.mul(0.4)
        .add(texture(tex.noise, xz.yx.mul(0.47)).b.mul(0.35)).add(texture(tex.noise, xz.mul(1.3)).g.mul(0.25)).toVar();
      const column: Node = p.y.sub(heave(above)).sub(seabed(tex, p.xz)).toVar();
      const cover: Node = clamp(float(0.74).sub(J).mul(1.6), 0, 1).mul(smoothstep(0.5, 3, depth)).toVar(), edging: Node = float(0).toVar();
      // Au large, rien de tout cela : ni rouleau, ni nappe.
      If(depth.lessThan(5.5), () => {
        // Pente des rouleaux : dérivée du profil selon la profondeur, le long du gradient du fond.
        const e = 0.9;
        const grad: Node = vec2(
          seabed(tex, xz.sub(vec2(e, 0))).sub(seabed(tex, xz.add(vec2(e, 0)))),
          seabed(tex, xz.sub(vec2(0, e))).sub(seabed(tex, xz.add(vec2(0, e)))),
        ).div(2 * e);
        const { phase } = breaker(depth, drift);
        const rollSlope: Node = breaker(depth.add(0.03), drift).height.sub(breaker(max(depth.sub(0.03), 0), drift).height).div(0.06);
        sl.addAssign(clamp(rollSlope, -4, 4).mul(grad).mul(lee));
        // Le rouleau écume à l'avant, d'un trait net, et traîne derrière lui une dentelle ; par endroits il ne casse pas.
        const { rank: wave, turn, run } = surge(drift), rank: Node = depth.mul(0.55).add(time.mul(SHORE.beat)).add(drift).floor();
        const breaks: Node = smoothstep(0.32, 0.56, (texture(tex.noise, xz.mul(0.019).add(rank.mul(0.37))) as Node).level(1).r).mul(0.6).add(0.4);
        const front: Node = smoothstep(0.03, 0.09, phase).mul(smoothstep(0.62, 0.1, phase)).mul(smoothstep(3.6, 1.3, depth)).mul(smoothstep(0.03, 0.25, depth)).mul(breaks);
        // La vague qui vient de casser laisse l'eau du bord blanche, puis tout se défait jusqu'à la suivante.
        const churn: Node = smoothstep(1, 0.1, depth).mul(mix(float(0.62), float(0.22), smoothstep(0.1, 0.75, turn)));
        const share: Node = lapping(xz, lee.oneMinus()).toVar();
        column.subAssign(lobes(tex, xz, wave).mul(share).mul(smoothstep(-0.3, 0, above)));
        const rising: Node = smoothstep(SHORE.rise * 1.3, SHORE.rise * 0.6, turn).toVar(), ragged: Node = column.add(lace.sub(0.45).mul(0.05)).toVar();
        // Un ourlet blanc au bord, plein tant que l'eau monte ; derrière lui, l'écume est déjà trouée.
        const hem: Node = smoothstep(0.02, 0.011, ragged).mul(mix(smoothstep(0.38, 0.5, lace).mul(run.mul(0.5).add(0.25)), float(0.95), rising));
        const torn: Node = smoothstep(0.075, 0.02, ragged).mul(smoothstep(0.4, 0.54, lace)).mul(rising).mul(0.85);
        edging.assign(max(hem, torn).mul(share.mul(0.7).add(0.3)));
        cover.assign(max(cover, max(front, churn).mul(lee)).clamp(0, 1));
      });
      const normal: Node = normalize(vec3(sl.x.negate(), 1, sl.y.negate())).toVar();
      const foam: Node = max(smoothstep(float(0.98).sub(cover), float(1.42).sub(cover.mul(0.85)), lace).mul(smoothstep(0, 0.12, cover)), edging).toVar();
      // Contre la coque, un liseré ; derrière elle, un sillage qui s'ouvre et s'efface.
      const off: Node = xz.sub(this.calm), { x: half, y: long, z: sine, w: cosine } = this.wake;
      const beam: Node = off.x.mul(cosine).sub(off.y.mul(sine)).abs(), ahead: Node = off.x.mul(sine).add(off.y.mul(cosine));
      const rim: Node = vec2(beam.div(half), ahead.div(long)).length().sub(1).mul(half);
      const astern: Node = ahead.negate().sub(long.mul(0.8)), wide: Node = half.mul(0.55).add(astern.mul(0.13));
      const trail: Node = smoothstep(wide, wide.mul(0.3), beam).mul(smoothstep(0, 0.6, astern)).mul(smoothstep(float(1.5).add(this.pace.mul(2)), 0.5, astern)).mul(smoothstep(0.4, 3, this.pace));
      const lick: Node = smoothstep(float(0.2).add(this.pace.mul(0.08)), 0.02, rim), line: Node = smoothstep(float(0.05).add(lace.mul(0.14)), 0.02, rim).mul(0.8);
      foam.assign(max(foam, max(max(lick, trail).mul(smoothstep(0.26, 0.5, lace)), line).mul(0.85)));

      if (q.drawn) {
        const { tone, alpha } = drawnWater(tex, sunDir, skyColor as (dir: Node) => Node, { xz, view: V, far: dist, depth, column, normal, foam });
        return vec4(tone, alpha);
      }
      // --- Reflet du ciel. En vue rasante on voit surtout les facettes tournées vers l'œil : on relève la normale.
      const spread: Node = mix(float(0.05), float(0.24), smoothstep(5, 260, dist)).toVar();
      const facing: Node = normalize(normal.add(vec3(V.x, 0, V.z).mul(spread.mul(0.35)))).toVar();
      const R: Node = reflect(V.negate(), facing).toVar();
      R.y.assign(R.y.abs().add(spread.mul(0.25)));
      const sky: Node = q.post ? skyColor(normalize(R)).rgb.min(vec3(2)) : mix(hazeColor(normalize(R)), zenith.mul(vec3(2.67, 2.24, 1.86)), smoothstep(0.05, 0.8, R.y));
      const grazing: Node = float(1).sub(clamp(normalize(mix(normal, vec3(0, 1, 0), 0.35)).dot(V), 0, 1));
      const fresnel: Node = pow(grazing, 5).mul(0.98).add(0.02).toVar();

      // --- Traînée du soleil : distribution gaussienne des pentes, comme dans web-ocean.
      const H: Node = normalize(V.add(sunDir)).toVar();
      const dh: Node = H.xz.div(max(H.y, 0.001)).negate().sub(sl);
      const variance: Node = spread.mul(spread).mul(0.5).add(0.0016);
      const glint: Node = exp(dh.dot(dh).div(variance).mul(-0.5)).div(variance.mul(Math.PI * 2)).div(max(pow(H.y, 4), 0.02));
      const spec: Node = sunColor.mul(clamp(glint.mul(0.02 / 4).div(max(V.y, 0.08)), 0, 6)).mul(1.5);

      // --- Corps de l'eau : vert sombre, plus clair sur le sable, crêtes traversées par la lumière.
      const shallow: Node = exp(depth.mul(-0.55));
      const water: Node = mix(vec3(0.012, 0.04, 0.047), SHELTERED ? mix(mix(vec3(0.075, 0.078, 0.034), vec3(0.05, 0.19, 0.18), clean(xz)), vec3(0.075, 0.1, 0.085), lee) : vec3(0.075, 0.1, 0.085), shallow);
      const against: Node = pow(clamp(sunDir.dot(V.negate()), 0, 1), 3);
      const lift: Node = clamp(p.y.sub(level).sub(0.2).div(1.8), 0, 1);
      const body: Node = water.mul(1.25).add(vec3(0.05, 0.13, 0.1).mul(lift.mul(against.mul(1.2).add(0.25)))).mul(daylight);

      const surface: Node = body.mul(float(1).sub(fresnel)).add(sky.mul(fresnel)).add(spec).toVar();
      if (SHELTERED) {
        // L'eau d'une île éveillée luit là où quelque chose la trouble : crêtes, rouleaux, et tout le lagon par plaques.
        If(dark.mul(force.souplesse).greaterThan(0.005), () => {
          const drifts: Node = (texture(tex.noise, xz.mul(0.035).add(vec2(time.mul(0.0025), time.mul(-0.0015)))) as Node).r, grain: Node = (texture(tex.noise, xz.mul(0.9).add(vec2(time.mul(0.011), 0))) as Node).g.mul((texture(tex.noise, xz.yx.mul(0.63).add(vec2(0, time.mul(0.009)))) as Node).g);
          const veil: Node = smoothstep(0.4, 0.72, drifts).mul(smoothstep(0.2, 0.55, grain).mul(0.8).add(0.07)).mul(lee.oneMinus().mul(0.55).add(shallow.mul(0.3)));
          surface.addAssign(hue.mul(foam.mul(0.5).add(veil)).mul(force.souplesse).mul(dark).mul(0.85));
        });
      }
      const light: Node = max(normal.dot(sunDir), 0).mul(0.75).add(0.55);
      const foamLit: Node = mix(vec3(0.62, 0.66, 0.7).mul(daylight.min(1.25)), sunColor.mul(1.1), 0.25).mul(light);
      surface.assign(mix(surface, foamLit, foam.mul(0.9)));

      // Longueur d'eau traversée par le regard, bien plus grande que la profondeur en vue rasante.
      const clear: Node = exp(max(column, 0).div(max(V.y, 0.12)).mul(SHELTERED ? mix(mix(float(-1.5), float(-0.42), clean(xz)), float(-0.85), lee) : -0.85));
      const alpha: Node = max(max(float(1).sub(clear), fresnel), foam).mul(smoothstep(0, 0.05, column));
      return vec4(surface, alpha);
    })() as Node;
    material.colorNode = shaded.rgb;
    material.opacityNode = shaded.a;
    return material;
  }
}
