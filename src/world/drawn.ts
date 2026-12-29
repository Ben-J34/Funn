import * as THREE from 'three/webgpu';
import {
  BRDF_Lambert, Fn, clamp, diffuseColor, dot, exp, float, floor, fract, fwidth, max, metalness, mix, normalView, normalWorld, normalize, positionViewDirection, positionWorld, pow, roughness, screenUV, sin, smoothstep, step, texture, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Le style Dessin : palette, lumière, ciel, eau et image finale. Tout le rendu peint part d'ici, et rien ici ne lit une autre matière du monde.
 * Les surfaces (sol, herbes, feuillages, écorces, roche) sont dans `painted.ts`.
 *
 * Deux ou trois tons par objet au lieu d'un dégradé, des ombres bleutées et jamais noires, un ciel franc, une mer claire au bord.
 */
const TONES = ['top', 'mid', 'low', 'sun', 'edge', 'sky', 'earth', 'near', 'mids', 'deep', 'lit', 'shade'] as const;
type Tone = (typeof TONES)[number];
const NUMBERS = ['power', 'fill', 'daylight', 'fog'] as const;

/**
 * Une heure peinte, pour une hauteur de soleil : ciel du zénith à l'horizon, soleil, lisière entre l'ombre et la lumière, clarté du ciel et du sol dans les ombres,
 * eau du bord au large, nuages. L'ombre prend toujours une teinte opposée à celle du soleil : c'est de là que vient le contraste. `dawn` : ce que le matin a d'autre que le soir.
 */
type Page = Record<Tone, string> & Record<(typeof NUMBERS)[number], number> & { at: number; dawn?: Partial<Record<Tone, string>> };
const PAGES: Page[] = [
  { at: -0.45, top: '#0a1c52', mid: '#17508f', low: '#3f9cc4', sun: '#b8e2ff', edge: '#3f7dff', sky: '#3f62d2', earth: '#2c3f8c', near: '#5ad8d2', mids: '#1f74aa', deep: '#103a7c', lit: '#9ccbf0', shade: '#2c559c', power: 1.75, fill: 1.12, daylight: 0.17, fog: 0.0017 },
  { at: -0.12, top: '#232f7c', mid: '#6a5fb8', low: '#e693aa', sun: '#ffb296', edge: '#e0609a', sky: '#6472dc', earth: '#5a529e', near: '#9fc8de', mids: '#5c7cbc', deep: '#2c4596', lit: '#f0b6c6', shade: '#6462ac', power: 0, fill: 1.6, daylight: 0.32, fog: 0.002,
    dawn: { top: '#2b4a94', mid: '#6f8fd0', low: '#f3b4bc', earth: '#5f6cae' } },
  { at: -0.03, top: '#3a3f9c', mid: '#cf6f9c', low: '#ffae66', sun: '#ff8440', edge: '#ff3f5c', sky: '#8f86e6', earth: '#8a6fae', near: '#f6bf9a', mids: '#a97cb0', deep: '#4a4ca6', lit: '#ffc89a', shade: '#9a68ae', power: 1.3, fill: 2.25, daylight: 0.6, fog: 0.002,
    dawn: { top: '#3f6fb8', mid: '#e09ab6', low: '#ffc8a0', sun: '#ffa27a', edge: '#ff6f8c', sky: '#8f9fe8', earth: '#8c86c0', deep: '#4668b4', lit: '#ffdccb', shade: '#a68cc4' } },
  { at: 0.1, top: '#4a4fb4', mid: '#f0808a', low: '#ffc766', sun: '#ffa03e', edge: '#ff4f3c', sky: '#9a9af4', earth: '#c08cb4', near: '#ffd08c', mids: '#cf8a9e', deep: '#5653ae', lit: '#ffe2a6', shade: '#b873a4', power: 4.7, fill: 2.15, daylight: 0.85, fog: 0.0016,
    dawn: { top: '#4f94d8', mid: '#f3b2b4', low: '#ffe0b0', sun: '#ffbf80', edge: '#ff7a78', sky: '#98aef6', earth: '#a8a0cc', near: '#ffe0c0', mids: '#8fb4cc', deep: '#4a7cc4', lit: '#fff0dc', shade: '#b79ac8' } },
  { at: 0.31, top: '#2b7fdc', mid: '#74c4f4', low: '#ffedcc', sun: '#ffd886', edge: '#ff8f4a', sky: '#86a8fa', earth: '#a99cb4', near: '#98f3df', mids: '#42b9dc', deep: '#2a80cc', lit: '#fffbee', shade: '#92b8e2', power: 3.35, fill: 1.72, daylight: 1, fog: 0.0014 },
  { at: 0.5, top: '#0f5fd0', mid: '#3aa8f4', low: '#b8eefc', sun: '#ffedc0', edge: '#ffa04e', sky: '#7ea9ff', earth: '#939cae', near: '#93f5df', mids: '#25b1e2', deep: '#1670cc', lit: '#ffffff', shade: '#82bdec', power: 3.3, fill: 1.58, daylight: 1.12, fog: 0.001 },
];
const dyed = (dawn: boolean) => PAGES.map((p) => Object.fromEntries(TONES.map((k) => [k, new THREE.Color((dawn && p.dawn?.[k]) || p[k])])) as Record<Tone, THREE.Color>);
const MORNING = dyed(true), EVENING = dyed(false);

const DAY = EVENING.at(-1)!;
/** La palette du moment, lue par toutes les matières peintes. */
export const PAINT = Object.fromEntries(TONES.map((k) => [k, uniform(new THREE.Vector3(DAY[k].r, DAY[k].g, DAY[k].b))])) as Record<Tone, N>;
/** Clarté des ombres, éclat du soleil sans rien devant lui, et part d'étoiles. */
const fill: N = uniform(1.6), lamp: N = uniform(1);
const starry: N = uniform(0);
/** Les nuages passent devant le soleil : où en sont leurs ombres (x, z), et combien elles se voient. */
const passing: N = uniform(new THREE.Vector3());

/** Tourne la page selon la hauteur du soleil ; sous une dépression, les couleurs se retirent sans que l'image s'éteigne. `dawn` : le soleil monte. */
export function paintHour(height: number, grey: number, mist: number, dawn = false): { power: number; daylight: number; fog: number } {
  let i = 0;
  while (i < PAGES.length - 2 && height > PAGES[i + 1].at) i++;
  const a = PAGES[i], b = PAGES[i + 1], t = Math.min(1, Math.max(0, (height - a.at) / (b.at - a.at))), leaves = dawn ? MORNING : EVENING;
  const keep = 1 - 0.62 * grey - 0.25 * mist * (1 - grey), dim = 1 - 0.34 * grey;
  for (const k of TONES) {
    const p = leaves[i][k], q = leaves[i + 1][k], r = p.r + (q.r - p.r) * t, g = p.g + (q.g - p.g) * t, c = p.b + (q.b - p.b) * t, l = r * 0.3 + g * 0.55 + c * 0.15;
    PAINT[k].value.set(l + (r - l) * keep, l + (g - l) * keep, l * (1 + 0.06 * grey) + (c - l) * keep).multiplyScalar(k === 'sun' || k === 'edge' ? 1 : dim);
  }
  const of = (k: (typeof NUMBERS)[number]) => a[k] + (b[k] - a[k]) * t, power = of('power') * (1 - 0.88 * grey);
  fill.value = of('fill') * (1 + 0.3 * grey);
  lamp.value = power;
  passing.value.z = 0.62 * Math.min(1, Math.max(0, (height - 0.06) / 0.2)) * (1 - grey);
  starry.value = Math.min(1, Math.max(0, (-0.08 - height) / 0.2)) * (1 - grey);
  return { power, daylight: of('daylight') * (1 - 0.25 * grey), fog: of('fog') };
}
/** Pousse les ombres des nuages : `x`, `z`, le vent. */
export function driftShade(x: number, z: number, dt: number): void {
  const { value: v } = passing, turn = (n: number) => n % 4000;
  v.x = turn(v.x + x * dt * 1.6);
  v.y = turn(v.y + z * dt * 1.6);
}
/** Part de soleil qui passe entre les nuages : de larges nappes, sans lecture d'image. */
const between = (): N => {
  const p: N = (positionWorld as N).xz.sub(passing.xy).mul(Math.PI / 80);
  const w: N = sin(p.x.add(sin(p.y.mul(2)).mul(0.9))).add(sin(p.y.mul(2).sub(sin(p.x).mul(1.1)).add(1.3))).add(sin(p.x.mul(3).add(p.y)).mul(0.45));
  return smoothstep(0.3, 0.95, w).mul(passing.z).oneMinus();
};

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

interface Direct { lightNode: { light: THREE.Light }; lightDirection: N; lightColor: N; reflectedLight: { directDiffuse: N; directSpecular: N } }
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

  direct({ lightNode, lightDirection, lightColor, reflectedLight }: Direct): void {
    const facing: N = (normalView as N).dot(lightDirection).toVar();
    const sunny = (lightNode.light as THREE.DirectionalLight).isDirectionalLight, way: N = sunny ? between().toVertexStage().toVar() : float(1), lit: N = this.how === 'feuille' ? ramp(facing, -0.5, 0.22, 0.55, 0.1) : this.how === 'chair' ? smoothstep(-0.02, 0.2, facing) : ramp(facing, -0.12, 0.2, 0.5);
    reflectedLight.directDiffuse.addAssign(lit.mul(way).mul(lightColor).mul(matte(this.tone)));
    if (sunny) {
      // Là où l'ombre rencontre la lumière, un trait plus chaud et plus vif : au bord des ombres portées comme au tournant des formes.
      const open: N = lit.mul((lightColor as N).g.div(PAINT.sun.y.mul(lamp).max(0.05)).clamp(0, 1)).toVar();
      reflectedLight.directDiffuse.addAssign(PAINT.edge.mul(open.mul(open.oneMinus()).mul(4)).mul(lamp).mul(way).mul(this.how === 'feuille' ? 0.16 : 0.3).mul(matte(this.tone)));
    }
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
    const up: N = (normalWorld as N).y.mul(0.42).add(0.46);
    // Dans l'ombre, une couleur se resserre et se densifie ; elle ne grisonne pas.
    const own: N = this.how === 'chair' ? this.tone.mul(vec3(1.18, 0.98, 0.96)) : this.tone, dense: N = mix(vec3(dot(own, vec3(0.3, 0.6, 0.1))), own, 1.22).max(0);
    reflectedLight.indirectDiffuse.addAssign(mix(PAINT.earth, PAINT.sky, up).mul(this.how === 'feuille' ? fill.mul(1.22) : fill).mul(mix(vec3(0.36, 0.42, 0.62), vec3(1), smoothstep(0.3, 0.95, ambientOcclusion))).mul(matte(dense)));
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
    // Ce qui est déjà vif n'est pas poussé davantage : seules les teintes ternes gagnent.
    const dull: N = max(c.r, max(c.g, c.b)).sub(c.r.min(c.g).min(c.b)).oneMinus().clamp(0, 1);
    c.assign(mix(vec3(l), c, dull.mul(0.17).add(1.04)).max(0));
    c.assign(mix(c.mul(c).mul(c.min(1).mul(-2).add(3)), c, 0.52));
    // Deux tons : les creux tirent vers la couleur de l'ombre, les clartés vers celle du soleil.
    c.assign(mix(c, c.mul(0.86).add(PAINT.shade.mul(0.045)), smoothstep(0.3, 0, l)));
    c.assign(mix(c, c.mul(mix(vec3(1), PAINT.sun, 0.22)).mul(1.05), smoothstep(0.35, 0.85, l)));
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
