import * as THREE from 'three/webgpu';
import { force, hue } from './awake';
import { isle } from './isle';
import {
  If,
  Fn, cameraPosition, clamp, float, floor, fog, fract, max, mix, normalize, positionWorld, pow, saturation, sin, smoothstep, texture, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Quality } from '../core/quality';
import { Clouds, cloudTone } from './clouds';
import type { Climate } from '../survival/climate';
import type { Textures } from './textures';
import { PAINT, airTone, drawnSky, driftShade, paintHour } from './drawn';
import { mistTo } from './mist';
import { wind } from './wind';
import { WEST } from '../survival/climate';
import type { N } from './tsl';
import { brumes, pluies, rousse } from './year';

type RGB = [number, number, number];

/** Teintes du ciel pour une hauteur de soleil donnée (sinus). Les heures intermédiaires sont interpolées. */
interface Hour {
  at: number;
  /** Horizon, halo autour de l'astre, zénith. */
  base: RGB; glow: RGB; zenith: RGB;
  /** Nuages : face éclairée, face à l'ombre, lisière dorée. */
  lit: RGB; shade: RGB; rim: RGB;
  /** Lumière directe : teinte, force sur les matières, éclat dans le ciel et l'eau. */
  tint: RGB; power: number; disc: number;
  /** Clarté générale, 1 au petit matin : sert à ce qui n'est pas éclairé par la scène. */
  daylight: number;
  fog: number;
}

/** L'astre éclairant change (soleil ou lune) quand le soleil passe ici : tout ce qui dépend de lui y est nul. */
export const HANDOVER = -0.12;

const HOURS: Hour[] = [
  { at: -0.45, base: [0.017, 0.027, 0.047], glow: [0.045, 0.062, 0.09], zenith: [0.0045, 0.008, 0.019], lit: [0.05, 0.06, 0.08], shade: [0.01, 0.014, 0.024], rim: [0.045, 0.06, 0.085], tint: [0.55, 0.7, 1], power: 1.7, disc: 0.16, daylight: 0.1, fog: 0.0075 },
  { at: HANDOVER, base: [0.036, 0.048, 0.08], glow: [0, 0, 0], zenith: [0.009, 0.016, 0.04], lit: [0.07, 0.066, 0.085], shade: [0.022, 0.028, 0.046], rim: [0, 0, 0], tint: [0.8, 0.7, 0.75], power: 0, disc: 0, daylight: 0.19, fog: 0.007 },
  { at: -0.03, base: [0.085, 0.1, 0.145], glow: [0.52, 0.2, 0.1], zenith: [0.024, 0.04, 0.09], lit: [0.2, 0.15, 0.17], shade: [0.062, 0.07, 0.1], rim: [0.7, 0.22, 0.1], tint: [1, 0.45, 0.22], power: 0.5, disc: 0.55, daylight: 0.48, fog: 0.007 },
  { at: 0.07, base: [0.145, 0.175, 0.23], glow: [1.0, 0.45, 0.2], zenith: [0.05, 0.085, 0.16], lit: [0.35, 0.3, 0.31], shade: [0.11, 0.13, 0.175], rim: [1.05, 0.42, 0.17], tint: [1, 0.6, 0.34], power: 5.2, disc: 0.95, daylight: 0.76, fog: 0.008 },
  { at: 0.2, base: [0.2, 0.255, 0.32], glow: [1.0, 0.56, 0.29], zenith: [0.055, 0.108, 0.21], lit: [0.66, 0.55, 0.47], shade: [0.15, 0.18, 0.245], rim: [1.0, 0.5, 0.24], tint: [1, 0.72, 0.46], power: 6.8, disc: 1, daylight: 1, fog: 0.0085 },
  { at: 0.65, base: [0.235, 0.37, 0.54], glow: [0.42, 0.37, 0.3], zenith: [0.03, 0.092, 0.26], lit: [1.15, 1.12, 1.07], shade: [0.3, 0.37, 0.49], rim: [0.4, 0.37, 0.32], tint: [1, 0.94, 0.83], power: 6.6, disc: 1.05, daylight: 1.55, fog: 0.0032 },
];

const now: Hour = structuredClone(HOURS[4]);
const COLORS = ['base', 'glow', 'zenith', 'lit', 'shade', 'rim', 'tint'] as const;
const NUMBERS = ['power', 'disc', 'daylight', 'fog'] as const;

/** Mélange les deux heures voisines dans `now`. */
function readHour(h: number): Hour {
  let i = 0;
  while (i < HOURS.length - 2 && h > HOURS[i + 1].at) i++;
  const a = HOURS[i], b = HOURS[i + 1], t = Math.min(1, Math.max(0, (h - a.at) / (b.at - a.at)));
  for (const k of COLORS) for (let c = 0; c < 3; c++) now[k][c] = a[k][c] + (b[k][c] - a[k][c]) * t;
  for (const k of NUMBERS) now[k] = a[k] + (b[k] - a[k]) * t;
  return now;
}

const color = (c: RGB): N => uniform(new THREE.Vector3(...c));

/** Direction et éclat de l'astre qui éclaire la scène : soleil le jour, lune la nuit. */
export const sunDir: N = uniform(new THREE.Vector3(-0.48, 0.2, 0.85).normalize());
export const sunColor: N = color(HOURS[4].tint);
export const hazeBase: N = color(HOURS[4].base);
export const zenith: N = color(HOURS[4].zenith);
export const daylight: N = uniform(1);
/** 1 quand la nuit est faite : ce qui luit ne luit qu'alors. */
export const dark: N = smoothstep(0.62, 0.2, daylight);
const glow: N = color(HOURS[4].glow);
const cloudLit: N = color(HOURS[4].lit);
const cloudShade: N = color(HOURS[4].shade);
const cloudRim: N = color(HOURS[4].rim);
const overcast: N = uniform(0);
const stars: N = uniform(0);
/** Taille de l'île, rapportée à la première : la montagne cache le couchant plus loin. */
const SPAN = isle.size / 240;
export const fogDensity: N = uniform(HOURS[4].fog);
/** Part de la lueur que reçoit la brume de l'île : pleine quand l'astre est côté mer. */
const behind: N = uniform(1);

/** Lumière diffusée par la brume : l'horizon, sans nuages. Sert aussi de couleur de brouillard. */
export const hazeColor: N = Fn(([dir]: N[]) => {
  const s = clamp(dir.dot(sunDir), 0, 1).toVar();
  return hazeBase.add(glow.mul(pow(s, 4).mul(0.42).add(pow(s, 24).mul(0.7))));
});

export function createSky(tex: Textures, q: Quality) {
  const clouds = q.drawn ? null : new Clouds(q, tex, sunDir, overcast);
  /** Ciel complet ; l'alpha donne la part cachée par les nuages. */
  const skyColor: N = q.drawn ? drawnSky(tex, sunDir, overcast) : Fn(([dir]: N[]) => {
    const up = max(dir.y, 0).toVar();
    const s = clamp(dir.dot(sunDir), 0, 1).toVar();
    const col = mix(hazeColor(dir), zenith, smoothstep(0.0, 0.75, pow(up, 0.75))).toVar();
    // Nuages projetés sur un plan, qui dérivent lentement ; bords dorés là où la lumière les traverse.
    const p = dir.xz.div(up.add(0.13)).mul(0.06).add(vec2(time.mul(0.0006), 0)).toVar();
    const puff = (at: N): N => texture(tex.noise, at).r.mul(0.58).add(texture(tex.noise, at.mul(vec2(2.3, 2.9)).add(0.31)).r.mul(0.28)).add(texture(tex.noise, at.mul(7.1)).r.mul(0.14));
    const n = puff(p).toVar();
    const cover = smoothstep(float(0.43).sub(overcast.mul(0.4)), float(0.62).sub(overcast.mul(0.3)), n).mul(smoothstep(float(0.015).sub(overcast.mul(0.1)), float(0.2).sub(overcast.mul(0.15)), up)).toVar();
    // Plus dense vers le soleil : ce côté du nuage est à l'ombre.
    const shade = clamp(puff(p.add(sunDir.xz.mul(0.02))).sub(n).mul(5).add(0.5), 0, 1);
    const lit = mix(cloudLit, cloudShade, shade.mul(0.6).add(cover.mul(0.4)))
      .add(cloudRim.mul(pow(s, 3)).mul(float(1.25).sub(cover.mul(0.85))));
    // Un voile d'altitude, léger par beau temps ; dessous, les cumulus, que la distance ramène à la teinte de l'horizon.
    col.assign(mix(col, lit, cover.mul(overcast.mul(0.5).add(0.3))));
    const heap = clouds!.read(dir, tex).toVar();
    col.assign(mix(col, mix(col, cloudTone(heap, cloudLit, cloudShade, cloudRim, s), smoothstep(-0.02, 0.2, up).mul(0.75).add(0.25)), heap.a));
    cover.assign(max(cover.mul(0.4), heap.a));
    // Disque voilé de l'astre.
    const disc = smoothstep(0.9993, 0.9998, s).mul(9).add(pow(s, 350).mul(1.6));
    return vec4(col.add(sunColor.mul(disc).mul(float(1).sub(cover.mul(0.75)))), cover as N);
  });

  /** Étoiles : une chance sur cent par case d'une grille traversée par le regard. */
  const starField: N = Fn(([dir]: N[]) => {
    const p: N = dir.mul(75).toVar();
    const cell: N = (floor as (x: N) => N)(p).toVar();
    const pick = (a: number, b: number, c: number): N => fract(sin(cell.dot(vec3(a, b, c))).mul(43758.5453));
    const h: N = pick(12.99, 78.23, 37.72).toVar();
    const away: N = (fract(p) as N).sub(0.5).sub(vec3(pick(39.3, 11.1, 83.2), pick(73.2, 52.2, 9.15), pick(26.7, 61.3, 47.9)).sub(0.5).mul(0.6)).length();
    const twinkle = sin(time.mul(h.mul(3).add(1)).add(h.mul(900))).mul(0.25).add(0.75);
    return smoothstep(0.15, 0.02, away).mul(smoothstep(0.97, 1, h).pow(2).mul(1.8).add(0.22)).mul(smoothstep(0.969, 0.97, h)).mul(twinkle).mul(smoothstep(0.04, 0.4, dir.y));
  });

  /** Voiles qui ondulent quand l'île penche vers le ciel : des plis serrés, hauts et flous vers le zénith. */
  const aurora: N = Fn(([dir]: N[]) => {
    const out: N = vec3(0).toVar(), much: N = force.instabilite.mul(dark);
    If(much.greaterThan(0.01), () => {
      const up: N = max(dir.y, 0).toVar(), p: N = dir.xz.div(up.add(0.22)).toVar();
      const bend: N = (texture(tex.noise, p.mul(0.045).add(vec2(time.mul(0.0011), time.mul(0.0007)))) as N).level(0).r.sub(0.5).mul(9);
      const fold = (shift: number, thin: number): N => pow(sin(p.x.mul(0.5).add(p.y.mul(0.9)).add(bend).add(shift).add(time.mul(0.03))).abs().oneMinus(), thin);
      const rays: N = (texture(tex.noise, vec2(p.x.mul(0.35).add(bend.mul(0.12)), p.y.mul(0.05).add(time.mul(0.004)))) as N).level(0).g.mul(1.1).add(0.35);
      const veil: N = fold(0, 2.6).add(fold(1.3, 4).mul(0.6)).mul(rays).mul(smoothstep(0.03, 0.22, up)).mul(smoothstep(1, 0.45, up));
      out.assign(mix(hue, hue.zxy, smoothstep(0.25, 0.75, up)).mul(veil).mul(much).mul(0.3));
    });
    return out;
  });

  // Brume : dense au ras du sol et de l'eau, légère plus haut ; elle cache le bout du monde.
  const toFrag: N = positionWorld.sub(cameraPosition), ahead: N = normalize(toFrag).toVar();
  const mist = mistTo(tex, q, fogDensity, isle.size);
  // Au couchant le soleil passe derrière la montagne : sa lueur ne doit pas baigner l'île à travers elle.
  const open: N = max(behind, smoothstep(75 * SPAN, 130 * SPAN, positionWorld.xz.length()));
  // Le soleil la traverse : la couche basse blanchit de son côté et prend sa teinte. À l'horizon, elle rejoint le ciel.
  const through: N = clamp(ahead.dot(sunDir).mul(0.5).add(0.5), 0, 1), sunlit: N = sunColor.mul(daylight).mul(pow(through, 3).mul(0.13).add(0.02)).mul(mist.ground).mul(mist.edge.oneMinus()).mul(open);
  const fogNode: N = q.drawn ? fog(airTone(ahead, sunDir, mist.edge), mist.amount) : fog(hazeBase.add(hazeColor(ahead).sub(hazeBase).mul(open)).add(sunlit), mist.amount);

  /** Ce que le sol renvoie vers le haut : une clarté chaude qui remplit le dessous des feuilles et des roches. */
  const bounce: N = vec3(0.3, 0.255, 0.165).mul(daylight.mul(0.62)).mul(overcast.mul(-0.4).add(1)).mul(sunDir.y.max(0.12).mul(0.7).add(0.4));
  // Le ciel vu par la scène est moins bleu que celui que l'on regarde : sinon, tout ce qui est à l'ombre vire au bleu nuit.
  const material = (withStars: boolean) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir: N = normalize(positionWorld.sub(cameraPosition)).toVar();
    const sky: N = skyColor(dir).toVar();
    m.colorNode = withStars ? sky.rgb.add(vec3(0.8, 0.9, 1).mul(starField(dir)).mul(stars).add(isle.id === 'grande' ? aurora(dir) : vec3(0)).mul(float(1).sub(sky.a))) : mix(saturation(sky.rgb, 0.45), bounce, smoothstep(0.02, -0.12, dir.y));
    return m;
  };
  const sphere = new THREE.SphereGeometry(1, 32, 24);
  const dome = new THREE.Mesh(sphere, material(true));
  dome.scale.setScalar(900);
  dome.frustumCulled = false;
  // En dernier des opaques : ni les étoiles ni les nuages ne se calculent derrière une colline ou un arbre.
  dome.renderOrder = 10;

  const bakeDome = new THREE.Mesh(sphere, material(false));
  bakeDome.scale.setScalar(900);
  const bakeScene = new THREE.Scene();
  bakeScene.add(bakeDome);

  return { dome, skyColor, fogNode, bakeScene, clouds };
}

/** Plus le soleil monte, plus le sable et la mer renvoient de clarté dans les ombres ; à l'aube, elles restent longues et franches. */
const AMBIENT = 0.8;
/** Secondes au moins entre deux calculs de l'éclairage d'ambiance. */
const BAKE_PAUSE = 2;

/** Fait vivre le ciel : teintes, astre éclairant, éclairs, et éclairage d'ambiance dérivé du ciel lui-même. */
export class SkyCycle {
  /** Appelé quand un éclair part, avec son éloignement (0 proche, 1 lointain). */
  onLightning: (far: number) => void = () => {};
  private readonly pmrem: THREE.PMREMGenerator;
  private target: THREE.CubeRenderTarget | null = null;
  private baked = [9, 9];
  private pause = 0;
  private seen = 9;
  private flash = 0;
  private tick = 0;
  private nextFlash = 12;

  /** `step` : écart de hauteur du soleil qui justifie de recalculer l'ambiance. */
  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly scene: THREE.Scene, private readonly bakeScene: THREE.Scene, private readonly clouds: Clouds | null, private readonly light: THREE.DirectionalLight, private readonly step: number) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  update(climate: Climate, dt: number): void {
    const sun = climate.sun, h = readHour(sun[1]), grey = climate.clouds, rain = climate.rain;
    const side = sun[1] > HANDOVER ? 1 : -1;
    sunDir.value.set(sun[0] * side, sun[1] * side, sun[2] * side);

    // Sous la dépression, tout tend vers un gris qui garde la clarté de l'heure.
    const veil = (out: THREE.Vector3, c: RGB, keep: number, dim: number) => {
      const l = (c[0] + c[1] + c[2]) / 3;
      out.set(l + (c[0] - l) * keep, l + (c[1] - l) * keep, l * 1.04 + (c[2] - l) * keep).multiplyScalar(dim);
    };
    const mist = brumes.value as number, keep = 1 - 0.65 * grey - 0.3 * mist * (1 - grey);
    veil(hazeBase.value, h.base, keep, 1 - 0.42 * grey);
    veil(zenith.value, h.zenith, keep, 1 + 0.15 * grey);
    veil(glow.value, h.glow, keep, 1 - 0.9 * grey);
    veil(cloudLit.value, h.lit, keep, 1 - 0.58 * grey);
    veil(cloudShade.value, h.shade, keep, 1 - 0.36 * grey);
    veil(cloudRim.value, h.rim, keep, 1 - 0.92 * grey);
    veil(sunColor.value, h.tint, 1, h.disc * (1 - 0.95 * grey));
    overcast.value = grey;
    behind.value = Math.min(1, Math.max(0.2, 0.6 + 2 * sunDir.value.z));
    stars.value = Math.min(1, Math.max(0, (-0.08 - sun[1]) / 0.2)) * (1 - grey);
    daylight.value = h.daylight * (1 - 0.35 * grey);
    fogDensity.value = h.fog * isle.haze * (1 + 0.5 * grey + 0.7 * rain) * (1 + 1.5 * mist + 0.25 * pluies.value);

    // Un peu plus d'ambre quand l'herbe a blondi.
    this.light.color.setRGB(h.tint[0], h.tint[1] * (1 - 0.05 * rousse.value), h.tint[2] * (1 - 0.14 * rousse.value));
    this.light.intensity = h.power * (1 - 0.93 * grey) * (1 - 0.18 * mist);

    if (!this.clouds) {
      // Style Dessin : sa propre palette, et rien d'autre à calculer que l'heure.
      const { power, daylight: clear, fog: air } = paintHour(sun[1], grey, mist, sun[0] * WEST[0] + sun[2] * WEST[1] < 0);
      driftShade(wind.x * wind.force, wind.z * wind.force, dt);
      hazeBase.value.copy(PAINT.low.value).lerp(PAINT.mid.value, 0.5);
      zenith.value.copy(PAINT.top.value);
      cloudLit.value.copy(PAINT.lit.value);
      sunColor.value.copy(PAINT.sun.value).multiplyScalar(Math.min(1, power / 2.4));
      daylight.value = clear;
      fogDensity.value = air * isle.haze * (1 + 0.8 * grey + 0.7 * rain) * (1 + 0.8 * mist);
      this.light.color.setRGB(PAINT.sun.value.x, PAINT.sun.value.y, PAINT.sun.value.z);
      this.light.intensity = power;
    }
    this.storm(climate, dt);
    // Three ne rafraîchit un matériau sans nœud (écorce, animaux) que si cette intensité change :
    // un écart invisible suffit à lui faire relire soleil, brume et ambiance.
    this.tick = (this.tick + 1) % 1000;
    this.scene.environmentIntensity = AMBIENT * (1 + 1.1 * grey + 0.6 * Math.min(1, Math.max(0, (sun[1] - 0.15) / 0.4)) * (1 - grey)) * (1 + this.flash * (sun[1] < 0 ? 9 : 1.2)) + this.tick * 1e-7;
    if (this.flash > 0.01) {
      const add = this.flash * 0.22;
      hazeBase.value.addScalar(add);
      cloudLit.value.addScalar(add * 1.6);
      if (!this.clouds) for (const k of ['top', 'mid', 'low', 'shade', 'sky'] as const) PAINT[k].value.addScalar(add * 1.4);
    }

    if (!this.clouds) return;
    // Quand l'heure saute (réveil, traversée), tout le ciel change d'un coup.
    this.clouds.update(this.renderer, Math.abs(sun[1] - this.seen) > 0.05);
    this.seen = sun[1];
    this.pause -= dt;
    const moved = Math.abs(sun[1] - this.baked[0]) + Math.abs(grey - this.baked[1]) * 0.4;
    // Près de l'horizon les teintes filent plus vite : on recalcule plus souvent.
    if (this.target && (moved < this.step * (Math.abs(sun[1]) < 0.15 ? 0.6 : 1.6) || this.pause > 0 || this.flash > 0.01)) return;
    this.baked = [sun[1], grey];
    this.pause = BAKE_PAUSE;
    // Toujours la même texture : en changer ferait recompiler tous les matériaux.
    this.target = this.pmrem.fromScene(this.bakeScene, 0.02, 0.1, 1000, { renderTarget: this.target }) as THREE.CubeRenderTarget;
    this.scene.environment = this.target.texture;
  }

  /** Éclairs rares et doux, au plus fort de la dépression. */
  private storm(climate: Climate, dt: number): void {
    this.flash = this.flash < 0.01 ? 0 : this.flash * Math.exp(-dt * 4.5);
    if (climate.rain < 0.6 || (this.nextFlash -= dt) > 0) return;
    this.nextFlash = 14 + Math.random() * 26;
    const far = Math.random();
    this.flash = 1 - far * 0.6;
    this.onLightning(far);
  }
}
