import * as THREE from 'three/webgpu';
import {
  BRDF_Lambert, Fn, clamp, diffuseColor, dot, exp, float, floor, fract, fwidth, max, metalness, mix, normalView, normalWorld, normalize, positionViewDirection, pow, roughness, screenUV, sin, smoothstep, step, texture, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Le style Dessin : palette, lumière, ciel, eau et image finale. Tout le rendu peint part d'ici, et rien ici ne lit une autre matière du monde.
 * Les surfaces (sol, herbes, feuillages, écorces, roche) sont dans `painted.ts`.
 *
 * Deux ou trois tons par objet au lieu d'un dégradé, des ombres bleutées et jamais noires, un ciel franc, une mer claire au bord.
 */
const TONES = ['top', 'mid', 'low', 'sun', 'sky', 'earth', 'near', 'mids', 'deep', 'lit', 'shade'] as const;
type Tone = (typeof TONES)[number];
const NUMBERS = ['power', 'fill', 'daylight', 'fog'] as const;

/** Une heure peinte, pour une hauteur de soleil : ciel du zénith à l'horizon, soleil, clarté du ciel et du sol dans les ombres, eau du bord au large, nuages. */
type Page = Record<Tone, string> & Record<(typeof NUMBERS)[number], number> & { at: number };
const PAGES: Page[] = [
  { at: -0.45, top: '#0f2a62', mid: '#1f5c9c', low: '#4b98c4', sun: '#b4d8ff', sky: '#5688dc', earth: '#33589a', near: '#64cfd4', mids: '#2b80b0', deep: '#174a8a', lit: '#8fbce6', shade: '#3a6cae', power: 1.15, fill: 1.55, daylight: 0.17, fog: 0.0019 },
  { at: -0.12, top: '#2a3a80', mid: '#6a6bb4', low: '#d59bb0', sun: '#ffc0a0', sky: '#7f8fdc', earth: '#6a6aa4', near: '#a8c6d8', mids: '#6a88bc', deep: '#36509a', lit: '#e6b8c8', shade: '#7272b2', power: 0, fill: 1.75, daylight: 0.32, fog: 0.0021 },
  { at: -0.03, top: '#454c9c', mid: '#c983a4', low: '#ffbd86', sun: '#ff9a5a', sky: '#bfa8dc', earth: '#b98a94', near: '#f2c4a8', mids: '#b68cac', deep: '#5a5cac', lit: '#ffd2b0', shade: '#b07fa8', power: 1, fill: 2.3, daylight: 0.6, fog: 0.0021 },
  { at: 0.1, top: '#5a5cae', mid: '#ec9189', low: '#ffd48c', sun: '#ffb062', sky: '#e2c4dc', earth: '#e6ac84', near: '#ffd9a6', mids: '#d79a9e', deep: '#6d6bb4', lit: '#ffe7bd', shade: '#d58fa2', power: 3.6, fill: 2.5, daylight: 0.85, fog: 0.0019 },
  { at: 0.31, top: '#3d8fe0', mid: '#86cdf4', low: '#fff0d8', sun: '#ffdf9f', sky: '#b4cbff', earth: '#c9b0a8', near: '#a5f3e2', mids: '#56c0dc', deep: '#3c92d2', lit: '#fffdf6', shade: '#a8cdea', power: 2.55, fill: 2.1, daylight: 1, fog: 0.0016 },
  { at: 0.5, top: '#1c6fd6', mid: '#4db2f4', low: '#c4f1fc', sun: '#fff3cf', sky: '#a9cbff', earth: '#a3b0b4', near: '#a2f6e4', mids: '#3dbbe2', deep: '#2583d2', lit: '#ffffff', shade: '#97cdf0', power: 2.7, fill: 2.15, daylight: 1.12, fog: 0.0011 },
];
const LEAVES = PAGES.map((p) => Object.fromEntries(TONES.map((k) => [k, new THREE.Color(p[k])])) as Record<Tone, THREE.Color>);

const DAY = LEAVES[5];
/** La palette du moment, lue par toutes les matières peintes. */
export const PAINT = Object.fromEntries(TONES.map((k) => [k, uniform(new THREE.Vector3(DAY[k].r, DAY[k].g, DAY[k].b))])) as Record<Tone, N>;
/** Clarté des ombres, et part d'étoiles. */
const fill: N = uniform(2.1);
const starry: N = uniform(0);

/** Tourne la page selon la hauteur du soleil ; sous une dépression, les couleurs se retirent sans que l'image s'éteigne. */
export function paintHour(height: number, grey: number, mist: number): { power: number; daylight: number; fog: number } {
  let i = 0;
  while (i < PAGES.length - 2 && height > PAGES[i + 1].at) i++;
  const a = PAGES[i], b = PAGES[i + 1], t = Math.min(1, Math.max(0, (height - a.at) / (b.at - a.at)));
  const keep = 1 - 0.62 * grey - 0.25 * mist * (1 - grey), dim = 1 - 0.34 * grey;
  for (const k of TONES) {
    const p = LEAVES[i][k], q = LEAVES[i + 1][k], r = p.r + (q.r - p.r) * t, g = p.g + (q.g - p.g) * t, c = p.b + (q.b - p.b) * t, l = r * 0.3 + g * 0.55 + c * 0.15;
    PAINT[k].value.set(l + (r - l) * keep, l + (g - l) * keep, l * (1 + 0.06 * grey) + (c - l) * keep).multiplyScalar(k === 'sun' ? 1 : dim);
  }
  const of = (k: (typeof NUMBERS)[number]) => a[k] + (b[k] - a[k]) * t;
  fill.value = of('fill') * (1 + 0.12 * grey);
  starry.value = Math.min(1, Math.max(0, (-0.08 - height) / 0.2)) * (1 - grey);
  return { power: of('power') * (1 - 0.88 * grey), daylight: of('daylight') * (1 - 0.25 * grey), fog: of('fog') };
}

/** Teinte écrite comme sur une palette de peintre. */
export const ink = (hex: string): N => {
  const c = new THREE.Color(hex);
  return vec3(c.r, c.g, c.b);
};

/** Deux marches adoucies entre l'ombre et la lumière. */
const ramp = (v: N, a: number, b: number, soft: number, least = 0): N =>
  smoothstep(a, a + soft, v).mul(0.55).add(smoothstep(b, b + soft, v).mul(0.45)).mul(1 - least).add(least);

/** Couleur d'une matière réaliste, ramenée dans la palette : plus claire, plus franche. */
const vivid = (c: N): N => {
  const l: N = dot(c, vec3(0.3, 0.6, 0.1)).max(0.004).toVar();
  return mix(vec3(l), c, 1.32).max(0).mul(l.pow(-0.4)).mul(vec3(1.06, 1, 0.94));
};

/** Peau photographiée : la même montée en clarté, sans forcer l'orangé. */
const tanned = (c: N): N => {
  const l: N = dot(c, vec3(0.3, 0.6, 0.1)).max(0.004).toVar();
  return mix(vec3(l), c, 0.98).max(0).mul(l.pow(-0.42)).mul(vec3(1.02, 1, 1.02));
};

/**
 * Comment une matière prend la lumière dessinée (`userData.drawn`) : `peint`, ses couleurs sont déjà celles du dessin ; `feuille`, pareil, et la lumière
 * tourne loin autour d'elle ; `peau`, un hâle plus clair et moins orangé ; `chair`, un
 * personnage peint : ombre d'un seul trait, chaude, et un liseré de lumière ; sans rien, elle est réaliste et `vivid()` la traduit.
 */
export type Manner = 'peint' | 'feuille' | 'peau' | 'chair' | undefined;
export const manner = <M extends THREE.Material>(m: M, how: Manner): M => {
  m.userData.drawn = how;
  return m;
};

interface Direct { lightDirection: N; lightColor: N; reflectedLight: { directDiffuse: N; directSpecular: N } }
interface Around { context: { ambientOcclusion: N; reflectedLight: { indirectDiffuse: N; indirectSpecular: N } } }
const Base = THREE.LightingModel as unknown as new () => { start(builder: unknown): void };
const matte = (tone: N): N => (BRDF_Lambert as unknown as (i: object) => N)({ diffuseColor: tone });

/** Lumière en aplats adoucis. Remplace celle de Three sur toutes les matières éclairées. */
class DrawnLight extends Base {
  private tone: N = null;
  constructor(private readonly how: Manner) { super(); }

  override start(builder: unknown): void {
    const c: N = (diffuseColor as N).rgb;
    this.tone = this.how === 'peau' ? tanned(c).toVar() : this.how ? c : vivid(c).toVar();
    super.start(builder);
  }

  direct({ lightDirection, lightColor, reflectedLight }: Direct): void {
    const facing: N = (normalView as N).dot(lightDirection).toVar();
    const lit: N = this.how === 'feuille' ? ramp(facing, -0.5, 0.22, 0.55, 0.1) : this.how === 'chair' ? smoothstep(-0.02, 0.2, facing) : ramp(facing, -0.12, 0.2, 0.5);
    reflectedLight.directDiffuse.addAssign(lit.mul(lightColor).mul(matte(this.tone)));
    if (this.how === 'chair') {
      const rim: N = smoothstep(0.55, 0.8, float(1).sub((normalView as N).dot(positionViewDirection).abs())).mul(smoothstep(0, 0.4, facing));
      reflectedLight.directDiffuse.addAssign(rim.mul(lightColor).mul(matte(this.tone)).mul(0.28));
    }
    if (this.how) return;
    // Ce qui est lisse ou en métal porte une touche de lumière franche ; le reste, rien.
    const half: N = (lightDirection as N).add(positionViewDirection).normalize(), smooth: N = float(1).sub(roughness).toVar();
    const touch: N = smoothstep(0.955, 0.985, (normalView as N).dot(half)).mul(smoothstep(0.35, 0.75, smooth).max(metalness.mul(0.7)));
    reflectedLight.directSpecular.addAssign(touch.mul(lightColor).mul(mix(vec3(0.16), this.tone.mul(0.5).add(0.05), metalness)));
  }

  indirect({ context: { ambientOcclusion, reflectedLight } }: Around): void {
    // Le sol renvoie toujours un peu de sa chaleur : une ombre toute au ciel vire au gris.
    const up: N = (normalWorld as N).y.mul(0.34).add(0.42);
    reflectedLight.indirectDiffuse.addAssign(mix(PAINT.earth, PAINT.sky, up).mul(fill).mul(mix(vec3(0.5, 0.56, 0.7), vec3(1), smoothstep(0.35, 0.95, ambientOcclusion))).mul(matte(this.how === 'chair' ? this.tone.mul(vec3(1.18, 0.98, 0.96)) : this.tone)));
  }
}

/** Fait dessiner toutes les matières éclairées. À appeler une fois, avant la première compilation : celles qui arrivent plus tard suivent. */
export function drawAll(skin: { prototype: THREE.MeshStandardNodeMaterial }, ...kinds: { prototype: THREE.MeshStandardNodeMaterial }[]): void {
  for (const { prototype } of [THREE.MeshStandardNodeMaterial, THREE.MeshPhysicalNodeMaterial, skin, ...kinds]) {
    prototype.setupLightingModel = function (this: THREE.Material) {
      return new DrawnLight((this.userData.drawn ?? (prototype === skin.prototype ? 'peau' : undefined)) as Manner) as unknown as THREE.PhysicalLightingModel;
    };
  }
}

/** Bruit étiré : ses valeurs couvrent vraiment 0 à 1. */
export const spread = (v: N): N => smoothstep(0.3, 0.7, v);

/** Couleur de l'air au loin, plus claire du côté du soleil. */
export const airTone = (ahead: N, sunDir: N, edge: N): N =>
  mix(mix(mix(PAINT.low, PAINT.mid, 0.5), PAINT.low, edge), mix(PAINT.low, PAINT.sun, 0.45), pow(clamp(ahead.dot(sunDir), 0, 1), 9).mul(0.42));

/** Rangées de nuages peints : hauteur du pied (en tours de regard vers le haut), nombre de places autour de l'horizon, part de places prises, vitesse. */
const ROWS = [
  { foot: -0.03, many: 9, taken: 0.92, drift: 0.00012, seed: 1.7 },
  { foot: 0.26, many: 11, taken: 0.5, drift: 0.0002, seed: 5.3 },
  { foot: 0.6, many: 8, taken: 0.42, drift: 0.0003, seed: 9.1 },
] as const;

/** Ciel peint ; l'alpha donne la part cachée par les nuages. */
export function drawnSky(tex: Textures, sunDir: N, overcast: N): (dir: N) => N {
  const { top, mid, low, sun, lit, shade } = PAINT, clouds = tex.paint!.clouds;
  return Fn(([v]: N[]) => {
    const y: N = max(v.y, 0).toVar(), a: N = clamp(v.dot(sunDir), 0, 1).toVar(), day: N = starry.oneMinus().toVar();
    const c: N = mix(mix(low, mid, smoothstep(-0.01, 0.2, y)), top, smoothstep(0.1, 0.68, y)).toVar(), cover: N = float(0).toVar();
    const across: N = max(dot(normalize(vec2(v.x, v.z).add(1e-5)), normalize(vec2(sunDir.x, sunDir.z).add(1e-5))), 0);
    c.assign(mix(c, mix(low, sun, 0.45), pow(a, 9).mul(0.42).mul(day.mul(0.6).add(0.4))));
    c.assign(mix(c, mix(low, vec3(1), day.mul(0.35)), exp(y.mul(-11)).mul(across.mul(across).mul(0.4).add(0.35)).mul(overcast.mul(-0.6).add(1))));
    // Des cirrus, en longs coups de brosse.
    const q: N = v.xz.div(y.add(0.22)).toVar(), read = (at: N): N => spread((texture(tex.noise, at) as N).level(0).r);
    const w: N = read(q.mul(vec2(0.31, 0.13)).add(vec2(time.mul(0.0008), 0.4))).toVar(), w2: N = read(q.mul(vec2(1.7, 0.25)).add(w.mul(0.6)));
    c.assign(mix(c, lit, smoothstep(0.52, 0.95, w).mul(w2.mul(0.65).add(0.35)).mul(smoothstep(0.12, 0.3, y)).mul(0.22)));
    c.addAssign(sun.mul(pow(a, 60).mul(0.32).add(pow(a, 12).mul(0.12))).mul(day.mul(0.55).add(0.45)).mul(overcast.mul(-0.9).add(1)));
    c.assign(mix(c, mix(sun, vec3(1), 0.8).mul(1.5), smoothstep(0.99915, 0.9994, a).mul(overcast.mul(-0.95).add(1))));
    // Sous la dépression, un plafond d'un seul lavis, plus sombre par nappes.
    c.assign(mix(c, mix(shade, low, 0.35).mul(w.mul(0.3).add(0.62)), overcast.mul(0.82).mul(smoothstep(-0.05, 0.25, y).mul(0.6).add(0.4))));
    // Chaque nuage est une image dressée face à nous : une place par part d'horizon, prise ou non au hasard de la rangée.
    const round: N = (v.x as N).atan(v.z).div(Math.PI * 2).add(0.5).toVar(), high: N = (v.y as N).clamp(-1, 1).asin().toVar();
    for (const { foot, many, taken, drift, seed } of ROWS) {
      const spot: N = round.mul(many).add(time.mul(drift * many)).add(seed).toVar(), cell: N = floor(spot).mod(many * 64).toVar(), pick = (k: number): N => fract(sin(cell.mod(many).mul(k).add(seed)).mul(43758.5));
      const size: N = pick(12.99).mul(0.35).add(0.78).toVar(), wide = (Math.PI * 2) / many, tall: N = size.mul(wide * 0.5 * Math.cos(Math.max(0, foot + 0.1)));
      const flip: N = (step(0.5, pick(78.23)) as N).mul(2).sub(1), at: N = vec2((fract(spot) as N).sub(0.5).mul(flip).div(size).add(0.5), high.sub(foot).sub(pick(39.4).mul(foot > 0 ? 0.14 : 0.015)).div(tall).add(0.17)).toVar();
      const inside: N = smoothstep(0, 0.02, at.x).mul(smoothstep(1, 0.98, at.x)).mul(smoothstep(0, 0.02, at.y)).mul(smoothstep(1, 0.97, at.y)).mul(step(pick(27.6), overcast.mul(0.5).add(taken)));
      const kind: N = floor(pick(53.1).mul(6)).toVar(), shot: N = (texture(clouds, vec2((kind as N).mod(2).add(at.x.clamp(0.004, 0.996)).div(2), floor(kind.div(2)).add(at.y.clamp(0.004, 0.996).oneMinus()).div(3))) as N).level(0).toVar();
      const much: N = shot.a.mul(inside).mul(mix(float(0.82), float(1), smoothstep(0, 0.1, v.y))).toVar();
      let tone: N = mix(mix(shade, mid, 0.12), lit, shot.r.mul(overcast.mul(-0.55).add(1))).add(sun.mul(shot.g).mul(pow(a, 5)).mul(0.55).mul(overcast.oneMinus()));
      tone = mix(tone, mix(low, lit, 0.4), smoothstep(0.26, -0.02, v.y).mul(0.42));
      c.assign(mix(c, mix(tone, tone.mul(mix(vec3(1), sun, 0.5)), pow(a, 3).mul(0.6)), much));
      cover.assign(max(cover, much));
    }
    return vec4(c, max(cover, overcast.mul(0.8)) as N);
  }) as unknown as (dir: N) => N;
}

/** Ce que la mer sait d'un point : position au repos, regard, distance, profondeur, colonne d'eau, normale, écume. */
interface Water { xz: N; view: N; far: N; depth: N; column: N; normal: N; foam: N; lee: N }
/** Eau peinte : claire au bord, franche au large, miroir du ciel en vue rasante, touches de clapot, écume nette. */
export function drawnWater(tex: Textures, sunDir: N, skyColor: (dir: N) => N, { xz, view, far, depth, column, normal, foam, lee }: Water): { tone: N; alpha: N } {
  const { near, mids, deep, lit, low, mid, sun } = PAINT, read = (at: N): N => spread((texture(tex.noise, at) as N).r);
  const n: N = read(xz.mul(0.07).add(vec2(time.mul(0.012), 0))).toVar(), q: N = depth.add(n.sub(0.5).mul(0.55)).toVar();
  const c: N = mix(near, mids, smoothstep(0.1, 1.7, q)).toVar();
  c.assign(mix(c, deep, smoothstep(1.4, 9, q.add(n.mul(1.2))).mul(0.85)));
  // Clapot : de longues touches de pinceau, qui s'effacent avec la distance.
  const r: N = read(vec2(xz.x.mul(0.026), xz.y.mul(0.124)).add(vec2(time.mul(0.01), time.mul(0.03)))).toVar();
  const r2: N = read(vec2(xz.x.mul(0.08).add(r.mul(0.2)), xz.y.mul(0.38)).add(vec2(time.mul(-0.012), time.mul(0.042)))).toVar(), calm: N = smoothstep(240, 16, far).toVar();
  const tilt: N = normalize(vec3(normal.x.mul(0.55).add(r2.sub(0.5).mul(0.05)), 1, normal.z.mul(0.55).add(r.sub(0.5).mul(0.16)))).toVar();
  const bounce: N = view.negate().reflect(tilt).toVar();
  bounce.y.assign(bounce.y.abs().add(0.02));
  const glaze: N = pow(view.y.max(0).oneMinus(), 4);
  c.assign(mix(c, skyColor(normalize(bounce)).rgb.min(1.2), glaze.mul(0.78).add(0.1).min(0.82).mul(smoothstep(0.05, 0.9, depth))));
  c.assign(mix(c, mix(c, lit, 0.42), smoothstep(0.58, 0.74, r2.mul(0.6).add(r.mul(0.4))).mul(calm).mul(0.7)));
  c.assign(mix(c, deep, smoothstep(0.42, 0.22, r).mul(0.16).mul(calm).mul(smoothstep(0.4, 2, depth))));
  // Les faces des vagues tournées vers nous sont plus profondes : la houle se lit sans dégradé.
  c.assign(mix(c, mix(mids, deep, 0.5), smoothstep(0.06, 0.4, normal.dot(vec3(view.x, 0, view.z))).mul(0.4).mul(smoothstep(0.6, 3, depth)).mul(calm)));
  // Le soleil danse sur l'eau : des éclats au près, un chemin au loin.
  const h: N = normalize(view.add(sunDir)), road: N = pow(max(normalize(vec3(h.x.add(r2.sub(0.5).mul(0.12)), h.y, h.z)).y, 0), 110).toVar();
  const spark: N = smoothstep(0.62, 0.68, read(vec2(xz.x.mul(0.47), xz.y.mul(1.3)).add(vec2(time.mul(0.06), time.mul(0.09)))).mul(0.55).add(r2.mul(0.45)).add(road.mul(0.12))), wide: N = smoothstep(60, 240, far).toVar();
  c.addAssign(mix(sun, vec3(1), 0.6).mul(spark.mul(wide.oneMinus()).add(wide.mul(r2.mul(0.5).add(0.35)))).mul(smoothstep(0.12, 0.75, road)).mul(1.2).mul(starry.mul(-0.4).add(1)));
  const lip: N = smoothstep(0.075, 0.05, column).mul(lee.mul(0.6).add(0.4)), froth: N = smoothstep(0.24, 0.42, foam).max(lip.mul(0.85)).toVar();
  c.assign(mix(c, lit, froth.mul(0.92)));
  c.assign(mix(c, mix(low, mid, 0.2), smoothstep(150, 700, far).mul(0.6)));
  return { tone: c, alpha: mix(float(0.42), float(1), froth.max(smoothstep(0.05, 0.8, depth))).mul(smoothstep(0, 0.05, column)) };
}

/** Image finale : hautes lumières retenues, couleurs franches, ombres teintées, bords à peine plus sombres. `halo` : lueur des parties claires. */
export function drawnFilm(image: N, halo: N): N {
  return Fn(() => {
    const c: N = image.rgb.add(halo).toVar(), most: N = max(c.r, max(c.g, c.b));
    c.assign(mix(c, exp(c.mul(-1.35)).oneMinus(), smoothstep(0.55, 1.5, most)));
    const l: N = dot(c, vec3(0.25, 0.65, 0.1)).toVar();
    c.assign(mix(vec3(l), c, 1.12).max(0));
    c.assign(mix(c.mul(c).mul(c.min(1).mul(-2).add(3)), c, 0.72));
    c.assign(mix(c, c.add(PAINT.shade.mul(0.05)), smoothstep(0.4, 0, l)));
    const v: N = screenUV.sub(0.5);
    return vec4(c.mul(dot(v, v).mul(-0.28).add(1)), 1);
  })() as N;
}

/** Langue de feu en trois aplats. `body` : 0 au bord, 1 au cœur. */
export function drawnFlame(body: N, y: N): { tone: N; alpha: N } {
  const soft: N = fwidth(body).max(0.04), cut = (a: number, k: number): N => smoothstep(float(a), float(a).add(soft.mul(2)), body.sub(y.mul(k)));
  const tone: N = mix(mix(mix(vec3(1, 0.2, 0.04), vec3(1, 0.42, 0.07), smoothstep(0.75, 0.1, y)), vec3(1.25, 0.72, 0.12), cut(0.42, 0.1)), vec3(1.6, 1.32, 0.62), cut(0.78, 0.3));
  return { tone, alpha: cut(0.02, 0).mul(smoothstep(1, 0.72, y)).mul(0.95) };
}
