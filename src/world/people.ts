import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, frontFacing, mix, normalMap, positionView, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DETAIL } from '../core/renderer';
import type { Garb } from '../survival/customs';
import type { Matter } from '../craft/matter';
import type { Who } from '../survival/meeting';
import type { Guest } from '../survival/village';
import type { KinId, Relative } from '../survival/kin';
import { HairMaterial, SkinMaterial, strandShift } from './flesh';
import { gain } from './materials';
import { bearingOf, Weight, type Bearing } from './bearing';
import { euler, reach, slerp, turned, toward, back as undo, facing, unit, type Quat, type Rig, type V3 } from './reach';
import { REST, SIGNS, bodyAt, goalOf, handAt, score, type Gesture, type Moves } from './signs';
import { statureOf, type Stature } from './stature';
import { paintedCloth, paintedEye, paintedHair, paintedSkin, redraw, type Paints } from './portrait';
import { bangles, girths, planted, stowed, strapped, type Girths } from './finery';
import type { Items } from './items';
import { Route, wrap, type Blocked, type Walker } from './steer';
import { Stride, type Pose } from './stride';
import { Strand, type Limb, type Vec } from './sway';
import { heightAt } from './terrain';
import { picture, type Textures } from './textures';
import { wind as breeze } from './wind';
import type { N } from './tsl';

/**
 * Les habitants : trois adultes façonnés par `tools/personnage.py`, un fichier chacun.
 * Ici, leurs matières (peau, yeux, cheveux, tissu) et ce qui les fait paraître vivants : souffle, appui, regard.
 */
const FILES = import.meta.glob('../assets/gens/*.glb', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

type Tint = [number, number, number];
interface Look { skin: Tint; hair: Tint; iris: Tint; /** Pagne, bandeau, châle, ceinture. */ dyes: [Tint, Tint, Tint, Tint]; woman?: boolean; /** De 0, jeune, à 1. */ age: number }

/** La même toile grossière pour tous, ni teinte ni blanchie ; l'ancienne porte un châle plus sombre. */
const RAW: Tint = [0.25, 0.188, 0.122], CORD: Tint = [0.085, 0.056, 0.036];
export type Soul = Who | Guest | KinId;
/** Ceux qui ont leur propre corps ; les proches empruntent le leur. */
type Body = Who | Guest;
const SAIL: Tint = [0.33, 0.29, 0.22], RUST: Tint = [0.17, 0.075, 0.04];
const LOOKS: Record<Body, Look> = {
  ancienne: { skin: [0.31, 0.155, 0.09], hair: [0.19, 0.178, 0.165], iris: [0.07, 0.035, 0.016], dyes: [RAW, RAW, [0.13, 0.075, 0.045], CORD], woman: true, age: 1 },
  pecheur: { skin: [0.355, 0.17, 0.092], hair: [0.034, 0.02, 0.013], iris: [0.075, 0.034, 0.014], dyes: [RAW, RAW, RAW, CORD], age: 0.15 },
  vanniere: { skin: [0.375, 0.182, 0.1], hair: [0.026, 0.016, 0.011], iris: [0.085, 0.04, 0.016], dyes: [RAW, RAW, RAW, CORD], woman: true, age: 0.05 },
  passeur: { skin: [0.26, 0.122, 0.066], hair: [0.022, 0.014, 0.01], iris: [0.05, 0.025, 0.012], dyes: [RUST, RUST, RAW, CORD], age: 0.25 },
  semeuse: { skin: [0.235, 0.112, 0.062], hair: [0.03, 0.02, 0.014], iris: [0.055, 0.028, 0.012], dyes: [RAW, RUST, RAW, CORD], woman: true, age: 0.45 },
  // Venu du même bord que toi : la toile de voile, le poil roux, le teint brûlé.
  charpentier: { skin: [0.45, 0.225, 0.15], hair: [0.15, 0.062, 0.028], iris: [0.05, 0.085, 0.1], dyes: [SAIL, SAIL, [0.06, 0.075, 0.09], CORD], age: 0.55 },
  potiere: { skin: [0.33, 0.165, 0.098], hair: [0.075, 0.062, 0.054], iris: [0.05, 0.026, 0.012], dyes: [[0.2, 0.1, 0.05], RAW, RAW, CORD], woman: true, age: 0.65 },
  pisteur: { skin: [0.2, 0.094, 0.052], hair: [0.02, 0.013, 0.009], iris: [0.045, 0.022, 0.011], dyes: [[0.12, 0.115, 0.06], [0.12, 0.115, 0.06], RAW, CORD], age: 0.4 },
  tisseuse: { skin: [0.39, 0.2, 0.12], hair: [0.03, 0.019, 0.013], iris: [0.06, 0.03, 0.013], dyes: [RAW, [0.07, 0.085, 0.12], [0.07, 0.085, 0.12], CORD], woman: true, age: 0.2 },
};

/** Les mêmes, à la palette du peintre (style Dessin). */
const PAINTS: Record<Body, Paints> = {
  ancienne: { skin: '#d6a184', dusk: '#8d4d42', blush: '#d47a5e', lips: '#b65f55', hair: '#d9d3dc', deep: '#8f88a6', gloss: '#ffffff', brow: [0.0022, 0.1], iris: '#7a5a34', dyes: ['#d9bd8c', '#d9bd8c', '#8a4a5e', '#5b3a2c'], trim: ['#e8c25a', '#8a3f4c'] },
  pecheur: { skin: '#e0a886', dusk: '#97503f', blush: '#dd7f5c', lips: '#bd6a58', hair: '#4d2f2a', deep: '#2a1820', gloss: '#a5674a', brow: [0.0042, 0.35], beard: true, iris: '#8a5423', dyes: ['#e0c48e', '#e0c48e', '#e0c48e', '#5b3a2c'], trim: ['#2f8f96', '#f3e3b8'] },
  vanniere: { skin: '#ebb698', dusk: '#a05746', blush: '#e88768', lips: '#cf6660', hair: '#5a3129', deep: '#311a22', gloss: '#b87350', brow: [0.0026, 0.1], iris: '#a8691f', dyes: ['#e6cd98', '#d8694a', '#e6cd98', '#5b3a2c'], trim: ['#d8694a', '#fbe9bd'] },
  passeur: { skin: '#b98062', dusk: '#6f3730', blush: '#bd6547', lips: '#98503f', hair: '#33222a', deep: '#1c121c', gloss: '#7d5560', brow: [0.0038, 0.1], beard: true, iris: '#6b4220', dyes: ['#b8503a', '#b8503a', '#d9bd8c', '#4d3228'], trim: ['#f0c869', '#5a2834'] },
  semeuse: { skin: '#ac7458', dusk: '#65312c', blush: '#b65c44', lips: '#a14e48', hair: '#3a2430', deep: '#1f1420', gloss: '#8a5a5e', brow: [0.003, 0], iris: '#74461d', dyes: ['#dcc58f', '#5d9a55', '#d9bd8c', '#4d3228'], trim: ['#5d9a55', '#f6e6b4'] },
  charpentier: { skin: '#f3c8b0', dusk: '#b06a5a', blush: '#ee8f72', lips: '#d07468', hair: '#d2632c', deep: '#8a3420', gloss: '#ffb060', brow: [0.0044, 0.5], beard: true, iris: '#3f8fb4', dyes: ['#efe4c8', '#efe4c8', '#3f6a94', '#5b3a2c'], trim: ['#e9dcb4', '#28476c'] },
  potiere: { skin: '#d49c7c', dusk: '#8a4a3e', blush: '#d6765a', lips: '#b05f50', hair: '#6d5a62', deep: '#3a2c3a', gloss: '#b39aa4', brow: [0.003, 0.05], iris: '#6e4524', dyes: ['#c0713c', '#e0c48e', '#e0c48e', '#5b3a2c'], trim: ['#7a3a24', '#f4dca4'] },
  pisteur: { skin: '#9c6448', dusk: '#5a2b28', blush: '#a8523c', lips: '#8c4238', hair: '#2c1d28', deep: '#170e18', gloss: '#6e4a5a', brow: [0.0036, 0.2], beard: true, iris: '#5e3a1c', dyes: ['#7d8a48', '#7d8a48', '#d9bd8c', '#4d3228'], trim: ['#d9c26a', '#3f4a28'] },
  tisseuse: { skin: '#ecbc9c', dusk: '#a25e4c', blush: '#ea8c6e', lips: '#cc6862', hair: '#40292c', deep: '#24161e', gloss: '#9a6258', brow: [0.0027, 0.08], iris: '#7c4f26', dyes: ['#e6d2a4', '#4a62a0', '#4a62a0', '#5b3a2c'], trim: ['#4a62a0', '#f2e2b8'] },
};

/** Ce qui distingue quelqu'un sur les matières partagées, lu personne par personne : aucun matériau de plus. Les trois premières pour les proches, les autres selon l'époque. */
interface Tinge { cloth: THREE.Vector3; hair: THREE.Vector3; skin: THREE.Vector3; /** Teinture, fil du motif, et [part teinte, motif, 0]. */ dye: THREE.Vector3; thread: THREE.Vector3; weave: THREE.Vector3 }
const plain = (): Tinge => ({ cloth: new THREE.Vector3(1, 1, 1), hair: new THREE.Vector3(1, 1, 1), skin: new THREE.Vector3(1, 1, 1), dye: new THREE.Vector3(), thread: new THREE.Vector3(), weave: new THREE.Vector3() });
const PLAIN = plain();
const tinged = (k: keyof Tinge): N => (uniform(new THREE.Vector3(1, 1, 1)) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }) => ((object.userData.tinge as Tinge | undefined) ?? PLAIN)[k]);
/** `spare` : ce que la teinte doit épargner, de 0 à 1. */
function tinge(m: THREE.MeshStandardNodeMaterial, k: keyof Tinge, spare: N | null = null): THREE.MeshStandardNodeMaterial {
  const by = tinged(k);
  m.colorNode = (m.colorNode as N).mul(spare ? mix(by, vec3(1), spare) : by);
  return m;
}
/** Les cils restent noirs, quel que soit l'âge. */
const lashes = (): N => smoothstep(0.6, 0.7, mask().y);

/** Place d'un point dans les masques du fichier : voir `pack()` dans l'outil. */
const mask = (): N => attribute('_mask', 'vec4');

/** Images partagées par tous : la peau d'un homme et d'une femme (`tools/peau.py`), son grain de près, et une nappe de cheveux (`tools/meches.py`). */
interface Flesh { homme: { c: THREE.Texture; d: THREE.Texture }; femme: { c: THREE.Texture; d: THREE.Texture }; grain: THREE.Texture; strands: THREE.Texture }
let flesh: Promise<Flesh> | null = null;
function loadFlesh(size: number, drawn: boolean): Promise<Flesh> {
  return (flesh ??= (async () => {
    const waiting: Promise<void>[] = [], pic = (name: string, side = size) => picture(drawn && name !== 'meches' ? 'vide' : `gens/${name}`, side, waiting);
    const got = { homme: { c: pic('homme.c'), d: pic('homme.d') }, femme: { c: pic('femme.c'), d: pic('femme.d') }, grain: pic('grain.d', 512), strands: pic('meches', 512) };
    got.strands.wrapT = THREE.ClampToEdgeWrapping;
    await Promise.all(waiting);
    return got;
  })());
}

/** Peau : nuances, barbe, lèvres et muscles viennent des images ; ici la teinte de chacun, le grain, la sueur et l'âge. */
function skinOf(tex: Textures, look: Look, pics: Flesh): THREE.MeshStandardNodeMaterial {
  const m = new SkinMaterial({ side: THREE.DoubleSide }), k: N = mask().toVar(), at: N = uv(), of = look.woman ? pics.femme : pics.homme, spot: N = vec2(at.x, at.y.oneMinus());
  const photo: N = (texture(of.c, spot) as N).rgb.mul(2).toVar(), relief: N = (texture(of.d, spot) as N).toVar();
  const grain: N = (texture(pics.grain, at.mul(34)) as N).toVar(), broad: N = (texture(tex.noise, at.mul(7)) as N).toVar();
  const tone: N = vec3(...look.skin), lip: N = smoothstep(0.15, 0.75, k.x).toVar();
  /** Ce que l'image montre de poil : une peau n'est jamais si sombre. */
  const pelt: N = smoothstep(0.52, 0.2, photo.r).toVar();
  let skin: N = tone.mul(photo).mul(mix(vec3(0.95, 0.93, 0.92), vec3(1.05, 1.06, 1.07), broad.g));
  // Les poils prennent la couleur des cheveux.
  skin = mix(skin, vec3(...look.hair).mul(photo.g.mul(2.2).add(0.5)), pelt.mul(0.8));
  skin = mix(skin, skin.mul(vec3(1.2, 0.88, 0.82)), k.y.mul(0.55));
  skin = mix(skin, skin.mul(vec3(1.06, 0.8, 0.82)), lip.mul(0.5));
  // Taches de soleil, plus nombreuses avec l'âge.
  skin = mix(skin, skin.mul(vec3(0.62, 0.52, 0.45)), smoothstep(0.7, 0.8, (texture(tex.noise, at.mul(61)) as N).r).mul(smoothstep(0.45, 0.7, broad.r)).mul(0.12 + look.age * 0.5));
  skin = mix(skin, vec3(...look.hair).mul(0.8), smoothstep(0.3, 0.8, k.z).mul(0.8));
  // L'envers de la peau, c'est le fond de la bouche entre des lèvres à peine ouvertes.
  m.colorNode = mix(vec3(0.035, 0.009, 0.007), skin.mul(mix(vec3(0.42, 0.22, 0.17), vec3(1), smoothstep(0, 0.42, k.w))).mul(grain.b.mul(0.16).add(0.89)), float(frontFacing as N)).mul(smoothstep(0.02, 0.2, k.x).mul(smoothstep(0.5, 0.2, k.w)).mul(0.85).oneMinus());
  m.aoNode = k.w.mul(0.6).add(0.4).mul(relief.z.mul(0.6).add(0.55).min(1));
  // Le front, le nez et les épaules luisent un peu ; les poils et les creux, non.
  const oil: N = k.y.mul(0.1).add(smoothstep(0.35, 0.7, broad.r).mul(0.07));
  m.roughnessNode = mix(float(0.57).sub(oil).add(grain.b.oneMinus().mul(0.22)).add(pelt.mul(0.2)), float(0.4), lip.mul(0.8));
  const fine: N = grain.xy.sub(0.5).mul(mix(float(0.42 + look.age * 0.35), float(0.7), lip));
  m.normalNode = normalMap(vec3(relief.xy.sub(0.5).mul(0.85 + look.age * 0.35).add(fine).add(0.5), 1), vec2(1));
  return m;
}

/** Mèches : chaque ruban est une nappe de vrais brins, qui s'éclaircit vers la pointe. */
function hairOf(tex: Textures, look: Look, pics: Flesh): THREE.MeshStandardNodeMaterial {
  const m = new HairMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), k: N = mask().toVar(), at: N = uv();
  m.alphaToCoverage = true;
  const beard: N = smoothstep(0.15, 0.22, k.y).mul(smoothstep(0.42, 0.32, k.y)).toVar(), lash: N = smoothstep(0.6, 0.7, k.y);
  /** Un sourcil laisse voir la peau : ses poils sont plus clairs que la chevelure. */
  const brow: N = smoothstep(0.35, 0.45, k.y).mul(float(1).sub(lash));
  const sheet: N = (texture(pics.strands, vec2(at.x.mul(mix(float(0.24), float(0.05), beard)).add(k.x.mul(7.31)), at.y.mul(0.94).add(0.02))) as N).toVar();
  const edge: N = at.x.sub(0.5).abs().mul(2), thin: N = (texture(tex.noise, vec2(at.x.mul(2.2), at.y.mul(0.04))) as N).g;
  m.opacityNode = mix(sheet.z.mul(1.35).sub(edge.pow(4).mul(0.75)).sub(beard.mul(at.y.mul(0.3))), thin.mul(1.3).add(0.08).sub(at.y.mul(0.75)), lash) as N;
  const own: N = vec3(...look.hair).mul(mix(vec3(0.8, 0.78, 0.76), vec3(1.5, 1.42, 1.3), k.x.mul(0.6).add(sheet.x.mul(0.4))));
  // Le soleil et le sel ont éclairci les pointes.
  const tone: N = mix(mix(own, own.mul(vec3(1.9, 1.7, 1.5)), at.y.pow(1.6).mul(0.45)), vec3(...look.hair).mul(0.55).add(vec3(...look.skin).mul(0.3)), brow);
  m.colorNode = mix(tone.mul(sheet.x.mul(0.9).add(0.5)).mul(sheet.y.mul(0.65).add(0.4)), vec3(0.012), lash).mul(smoothstep(0, 0.55, k.w).mul(0.72).add(0.28));
  m.aoNode = k.w.mul(0.8).add(0.2).mul(sheet.y.mul(0.5).add(0.5));
  // Le hasard du brin décale son reflet : la lumière se brise en fils, pas en bande lisse.
  m.roughnessNode = Fn(() => {
    strandShift.assign(sheet.x.sub(0.45).mul(0.5).add(k.x.sub(0.5).mul(0.16)));
    return mix(float(0.42), float(0.8), brow.max(lash).max(beard.mul(0.6)));
  })() as N;
  return m;
}

/** Œil : blanc veiné, iris à fibres, pupille, et le voile brillant des larmes. */
function eyeOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), at: N = uv(), angle: N = at.x.mul(1.75).toVar(), turn: N = at.y.mul(Math.PI * 2);
  const fibre: N = (texture(tex.noise, vec2(at.y.mul(3), angle.mul(0.12))) as N).g, vein: N = (texture(tex.noise, vec2(at.y.mul(1.5), angle.mul(0.3))) as N).r;
  const iris: N = vec3(...look.iris).mul(fibre.mul(1.7).add(0.25)).mul(mix(float(1.2), float(0.45), smoothstep(0.17, 0.46, angle)));
  const white: N = mix(vec3(0.36, 0.31, 0.27), vec3(0.3, 0.13, 0.09), smoothstep(0.5, 1.15, angle).mul(vein.mul(0.7).add(0.3)));
  let c: N = mix(iris, white, smoothstep(0.45, 0.55, angle));
  // Le cerne sombre de l'iris, fondu dans le blanc.
  c = mix(c, c.mul(0.22), smoothstep(0.11, 0.02, angle.sub(0.48).abs()));
  c = mix(vec3(0.003), c, smoothstep(0.17, 0.21, angle));
  // La paupière du haut porte toujours son ombre sur le globe ; les coins sont dans l'ombre des orbites.
  const lid: N = smoothstep(0.0, 0.4, sin(turn).mul(sin(angle)));
  m.colorNode = c.mul(mix(float(1), float(0.22), lid)).mul(mix(float(1), float(0.45), smoothstep(0.45, 0.95, cos(turn).mul(sin(angle)).abs())));
  m.aoNode = mix(float(0.8), float(0.25), lid);
  m.roughnessNode = mix(float(0.05), float(0.24), smoothstep(0.5, 0.8, angle));
  return m;
}

/** Teinture et motif de l'époque, par-dessus la toile brute. `at` : en mètres, en travers puis vers le bas ; `deep` assombrit la teinture ; `free` : ce qui n'est pas une corde. */
export function woven(tone: N, at: N, free: N, deep: number): N {
  const weave: N = tinged('weave').toVar(), wave = (v: N): N => v.fract().sub(0.5).abs().mul(2), x: N = at.x, y: N = at.y;
  const is = (n: number): N => smoothstep(0.5, 0.4, weave.y.sub(n).abs()), line = (v: N, a: number): N => smoothstep(a - 0.08, a + 0.08, v);
  // Rayures et chevrons vont par bandes ; carreaux et semis couvrent tout.
  const band: N = line(wave(y.div(0.26)), 0.42), eye: N = wave(x.div(0.085)).add(wave(y.div(0.12))).toVar(), row: N = y.div(0.055).floor();
  const dot: N = vec2(wave(x.div(0.06).add(row.mul(0.5))).oneMinus(), wave(y.div(0.055)).oneMinus()).length();
  const lines: N = is(1).mul(line(wave(y.div(0.045)), 0.55)).mul(band)
    .add(is(2).mul(line(wave(y.div(0.062).add(wave(x.div(0.07)).mul(0.5))), 0.56)).mul(band))
    .add(is(3).mul(smoothstep(0.26, 0.14, eye.sub(1).abs())).mul(line(wave(y.div(0.24)), 0.3)))
    .add(is(4).mul(line(wave(x.div(0.1)), 0.72).max(line(wave(y.div(0.1)), 0.72)).mul(0.6)))
    .add(is(5).mul(smoothstep(0.5, 0.36, dot)));
  const near: N = smoothstep(24, 9, (positionView as N).z.negate());
  return mix(tone, mix(tinged('dye').mul(deep), tinged('thread').mul(deep), lines.mul(near.mul(0.65).add(0.2))), weave.x.mul(free));
}

/** Tissu filé et tissé à la main : grosse trame, teinture inégale, bandes tissées, bords usés. */
function clothOf(tex: Textures, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), k: N = mask().toVar(), at: N = uv(), kind: N = k.x.mul(4);
  const weave: N = at.mul(1.9).toVar(), noise: N = (texture(tex.noise, at.mul(0.9)) as N).toVar();
  const pick = (a: N, b: N, c: N, d: N): N => mix(mix(mix(a, b, smoothstep(0.5, 0.6, kind)), c, smoothstep(1.5, 1.6, kind)), d, smoothstep(2.5, 2.6, kind));
  const [a, b, c, d] = look.dyes.map((t) => vec3(...t) as N);
  const wear: N = (texture(tex.noise, at.mul(3.7)) as N).toVar();
  // Fils inégaux, teinte passée par endroits, taches anciennes.
  const rope: N = smoothstep(2.5, 2.6, kind).toVar();
  let tone: N = woven(pick(a, b, c, d), at, rope.oneMinus(), 0.62).mul(noise.r.mul(0.75).add(0.55)).mul(mix(vec3(0.86, 0.83, 0.78), vec3(1.1, 1.08, 1.04), wear.g));
  tone = mix(tone, tone.mul(vec3(0.6, 0.53, 0.44)), smoothstep(0.35, 0.95, wear.r.add(noise.b.sub(0.5))).mul(0.6));
  const twist: N = sin(at.x.mul(900).add(at.y.mul(1200)));
  // L'ourlet s'est effiloché : des fils clairs, de plus en plus rares vers le bout.
  const loose: N = float(1).sub(k.z).mul(float(1).sub(rope)).toVar(), thread: N = (texture(tex.noise, vec2(at.x.mul(9), at.y.mul(0.35))) as N).g;
  tone = mix(tone, tone.mul(1.5), smoothstep(0.35, 0.8, loose));
  m.opacityNode = mix(float(1), thread.mul(1.7).add(0.62).sub(smoothstep(0.45, 1, loose).mul(1.15)), smoothstep(0.35, 0.5, loose)) as N;
  // La goutte du collier : une pierre polie.
  const pearl: N = rope.mul(k.z).toVar();
  const shot: N = gain((texture(tex.photo.lin.c, weave) as N).rgb).pow(1.5);
  // Le bas traîne dans l'herbe et la poussière.
  const soil: N = smoothstep(0.45, 0.05, k.y).mul(smoothstep(0.35, 0.65, noise.g)).mul(0.45);
  m.colorNode = mix(tone.mul(mix(shot, vec3(twist.mul(0.28).add(0.85)), rope)), vec3(0.13, 0.1, 0.07), soil).mul(mix(vec3(1), vec3(1.5, 1.9, 2.2), pearl)).mul(smoothstep(0, 0.7, k.w).mul(0.7).add(0.3));
  m.aoNode = k.w.mul(0.8).add(0.2);
  m.roughnessNode = mix(float(0.93), float(0.35), pearl);
  m.normalNode = normalMap(vec3((texture(tex.photo.lin.d, weave) as N).xy, 1), vec2(1.7));
  return m;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Valeur qui rejoint son but en douceur, quel que soit le débit d'images. */
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier;
/** Version lointaine : moins de triangles sur les mêmes points, bords gardés. `share` est la part visée, `error` l'écart permis (rapporté à la taille). */
function coarse(g: THREE.BufferGeometry, tool: Simplifier, [share, error]: readonly [number, number]): THREE.BufferGeometry {
  const p = g.attributes.position, at = new Float32Array(p.count * 3), index = Uint32Array.from(g.index!.array);
  for (let i = 0; i < p.count; i++) at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  const low = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g.attributes)) low.setAttribute(k, v);
  low.setIndex(new THREE.BufferAttribute(tool.simplify(index, at, 3, Math.floor((index.length * share) / 3) * 3, error)[0], 1));
  low.boundingSphere = g.boundingSphere;
  return low;
}
const ARM = /^(lowerarm|wrist|finger)/;
/** Au repos, les mains touchent les hanches : le lien de la ceinture s'y est accroché, et les bracelets tiennent un peu au bassin. Chaque pièce rejoint le corps qui la porte. */
function untangle(mesh: THREE.SkinnedMesh): void {
  const { position: p, skinIndex: bone, skinWeight: weight } = mesh.geometry.attributes, order = mesh.geometry.index!.array, names = mesh.skeleton.bones.map((b) => b.name), root = names.indexOf('root');
  const up = Array.from({ length: p.count }, (_, i) => i), top = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const same = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)} ${p.getY(i).toFixed(4)} ${p.getZ(i).toFixed(4)}`, was = same.get(k);
    if (was === undefined) same.set(k, i);
    else up[top(i)] = top(was);
  }
  for (let i = 0; i < order.length; i += 3) for (const j of [1, 2]) up[top(order[i + j])] = top(order[i]);
  // Par pièce : ce que tiennent l'avant-bras gauche, le droit, et le haut du bras (un châle).
  const held = new Map<number, [number, number, number, number]>(), each = (f: (i: number, k: number, name: string, w: number) => void) => {
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 4; k++) if (weight.getComponent(i, k) > 0) f(i, k, names[bone.getComponent(i, k)], weight.getComponent(i, k));
  };
  each((i, _, name, w) => {
    const t = top(i), h = held.get(t) ?? [0, 0, 0, 0];
    h[ARM.test(name) ? (name.endsWith('L') ? 0 : 1) : name.startsWith('upperarm') ? 2 : 3] += w;
    held.set(t, h);
  });
  each((i, k, name) => {
    const [left, right, sleeve, body] = held.get(top(i))!, arm = left + right, mine = ARM.test(name);
    if (sleeve > 1) return;
    if (mine && arm < body) bone.setComponent(i, k, root);
    else if (!mine && arm > body) bone.setComponent(i, k, names.indexOf(left > right ? 'lowerarm02L' : 'lowerarm02R'));
  });
}
/** Part des triangles gardée de loin, et écart permis. */
const FEWER: Record<string, readonly [number, number]> = { peau: [0.25, 0.01], tissu: [0.25, 0.01], cheveux: [0.35, 0.03] };

/** Ligne qui pend du bout d'une canne jusque dans l'eau. */
const LINE = new THREE.CylinderGeometry(0.004, 0.004, 3.2, 4).translate(0, -1.6, 0);

/** De quoi habiller un corps qui sort de son fichier. */
interface Wardrobe { tex: Textures; pics: Flesh; tool: Simplifier }

export class Person<S extends Soul = Soul> {
  /** Où se posent les pieds : le sol, ou un ponton. */
  static floor: (x: number, z: number) => number = heightAt;
  readonly group = new THREE.Group();
  private readonly bones: Record<string, THREE.Bone> = {};
  private yaw = 0;
  private pitch = 0;
  private wander: [number, number] = [0, 0];
  private next = 0;
  private blink = 2;
  private time: number;
  /** Où l'on se tient, et par où l'on va. */
  readonly at: Walker = { x: 0, z: 0, yaw: 0, speed: 0 };
  readonly route = new Route();
  /** Allure voulue, en mètres par seconde ; et vers quoi se tourner à l'arrêt. */
  pace = 1;
  face: number | null = null;
  /** Ce qu'il regarde ; nul : devant soi, à sa tâche. */
  gaze: THREE.Vector3 | null = null;
  /** Accroupi : de combien le bassin descend, en mètres. */
  squat = 0;
  private readonly stride: Stride;
  /** Sa façon de se tenir et de marcher. */
  private readonly manner: Bearing;
  private readonly build: Stature;
  /** Sur ses gardes (-1), ou à l'aise (1). */
  mood = 0;

  /** Le corps au repos, déjà habillé : ses proches en sont tirés. */
  private readonly mould: THREE.Object3D;
  /** Tour du cou, des poignets et de la tête : de quoi y passer un bijou. */
  private readonly fit: Girths;
  private readonly own = plain();
  /** Taille, rapportée à celle du fichier. */
  private readonly tall: number;

  /** Quelqu'un de la même famille : le même corps, d'autres teintes, une autre taille. Rien n'est chargé ni compilé de plus. */
  twin(r: Relative): Person<KinId> {
    return new Person<KinId>(r.id, clone(this.mould), this, this.seed + r.n * 1.37, this.range, r);
  }

  constructor(readonly who: S, scene: THREE.Object3D, dress: Wardrobe | Person, private readonly seed: number, private readonly range: number, kin?: Relative) {
    this.time = seed * 7;
    this.tall = kin?.tall ?? 1;
    this.manner = bearingOf(who, seed);
    if (dress instanceof Person) {
      const { cloth, hair, skin } = kin!, { own } = this;
      own.cloth.set(...cloth);
      own.hair.set(...hair);
      own.skin.setScalar(skin);
      scene.scale.multiplyScalar(this.tall);
      scene.updateMatrixWorld(true);
      scene.traverse((o) => {
        if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
        const mesh = o as THREE.SkinnedMesh, like = mesh.isSkinnedMesh && dress.levels.find((l) => l.mesh.name === mesh.name);
        if (mesh.isSkinnedMesh) mesh.userData.tinge = own;
        if (like) this.levels.push({ mesh, fine: like.fine, low: like.low });
      });
      this.mould = dress.mould;
      this.fit = dress.fit;
      this.build = dress.build;
    } else {
      this.clothe(scene, dress);
      this.fit = girths(scene, this.bones);
      this.build = statureOf(scene, this.bones);
      this.mould = clone(scene);
    }
    this.group.add(scene);
    this.group.updateMatrixWorld(true);
    this.hang();
    this.fingers = { L: this.hand('L'), R: this.hand('R') };
    const spot = (name: string) => this.bones[name].getWorldPosition(new THREE.Vector3()), flat = (p: THREE.Vector3): [number, number] => [p.y, p.z];
    const hip = spot('upperleg01L'), foot = spot('footL');
    this.stride = new Stride({ hip: flat(hip), knee: flat(spot('lowerleg01L')), ankle: flat(foot), ball: flat(spot('toesL')), width: foot.x }, (hip.y - foot.y) * 1.32 * this.manner.step);
    Object.assign(this.stride, { wide: this.manner.stance * 0.74, toes: this.manner.toes, bob: this.manner.bob });
  }

  /** Ses matières, et la version lointaine de ses maillages. */
  private clothe(scene: THREE.Object3D, { tex, pics, tool }: Wardrobe): void {
    const who = this.who as Body, look = LOOKS[who], mats: Record<string, () => THREE.Material> = { peau: () => tinge(skinOf(tex, look, pics), 'skin'), cheveux: () => tinge(hairOf(tex, look, pics), 'hair', lashes()), oeil: () => eyeOf(tex, look), tissu: () => tinge(clothOf(tex, look), 'cloth') };
    if (tex.paint) {
      const p = PAINTS[who];
      Object.assign(mats, { cheveux: () => tinge(paintedHair(p, pics.strands), 'hair', lashes()), oeil: () => paintedEye(p), tissu: () => tinge(paintedCloth(tex, p, woven), 'cloth') });
    }
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.userData.tinge = this.own;
      if (mesh.name === 'tissu') untangle(mesh);
      if (!tex.paint) mesh.material = mats[mesh.name]();
      else {
        const { bones, boneInverses } = mesh.skeleton, spot = (name: string) => new THREE.Vector3().setFromMatrixPosition(bones.find((b) => b.name === name)!.matrixWorld);
        const marks = redraw(mesh, bones[0].matrixWorld.clone().multiply(boneInverses[0]), { left: spot('eyeL'), right: spot('eyeR'), neck: spot('head'), woman: !!look.woman, age: look.age });
        mesh.material = mesh.name === 'peau' ? tinge(paintedSkin(tex, PAINTS[who], marks, !!look.woman, look.age), 'skin') : mats[mesh.name]();
      }
      mesh.receiveShadow = true;
      if (FEWER[mesh.name]) this.levels.push({ mesh, fine: mesh.geometry, low: coarse(mesh.geometry, tool, FEWER[mesh.name]) });
      mesh.castShadow = mesh.name !== 'oeil';
      // L'occlusion ne sait pas percer les mèches : elle les verrait comme des planches.
      if (mesh.name === 'cheveux' || mesh.name === 'oeil') mesh.layers.set(DETAIL);
    });
  }

  /** Époque de sa tenue ; nulle tant qu'il ne porte que la sienne. */
  garb: string | null = null;
  private readonly trinkets: THREE.Object3D[] = [];
  /** L'habille comme on s'habille à cette époque : teinture, motif, bijoux, chapeau. */
  dress(g: Garb, metal: Matter, items: Items): void {
    const { own, bones } = this;
    const rgb = (to: THREE.Vector3, hex: string) => to.setFromColor(TONE.set(hex));
    rgb(own.dye, g.dye);
    rgb(own.thread, g.thread);
    own.weave.set(g.strength, g.motif, 0);
    for (const o of this.trinkets.splice(0)) o.removeFromParent();
    for (const { bone, mesh } of bangles(this.fit, g, metal, items)) {
      bones[bone].add(mesh);
      this.trinkets.push(mesh);
    }
  }

  private gear: { matter: Matter; belt: THREE.Object3D; hand: THREE.Group } | null = null;
  /** Son outil : à la ceinture ou dans le dos, et dans la main droite quand il s'en sert. */
  equip(matter: Matter, items: Items): void {
    if (this.gear?.matter === matter) return;
    this.gear?.belt.removeFromParent();
    this.gear?.hand.removeFromParent();
    const [at, belt] = strapped(this.fit, matter, items);
    this.gear = { matter, belt, hand: stowed(matter, items) };
    this.bones[at].add(belt);
    this.bones.wristR.add(this.gear.hand);
  }
  private using = false;
  /** Prend son outil en main, ou le range. */
  wield(on: boolean): void {
    this.using = on;
  }
  /** Un signe se fait la main libre : l'outil retourne à la ceinture le temps de le faire. */
  private get armed(): boolean {
    return this.using && !!this.gear && (!this.busy || !!SIGNS[this.sign!.kind].tool);
  }

  stand(x: number, z: number, yaw: number): this {
    Object.assign(this.at, { x, z, yaw, speed: 0, spin: 0 });
    this.group.position.set(x, Person.floor(x, z), z);
    this.group.rotation.y = yaw;
    this.stride.stand(this.at);
    return this;
  }

  /** Marche, pivote, et pose les pieds. Renvoie l'ampleur du pas en cours. */
  private walk(dt: number, blocked: Blocked, crouch: number, aside: number, tilt: number): number {
    const { at, group, stride, bones: b } = this;
    this.route.update(at, dt, this.pace, blocked, this.face);
    stride.update(dt, at);
    // Le corps ne suit pas chaque bosse : les jambes s'en chargent.
    const floor = Person.floor(at.x, at.z), y = Math.abs(floor - group.position.y) > 0.4 ? floor : ease(group.position.y, floor, 7, dt);
    group.position.set(at.x, y, at.z);
    group.rotation.y = at.yaw;
    const pose = (this.gait = stride.pose(dt, (x, z) => Person.floor(x, z) - y, crouch, crouch * 0.42, aside, tilt));
    b.root.position.y = this.rest('root').y - pose.sink / this.tall;
    b.root.position.z = this.rest('root').z - (crouch * 0.42) / this.tall;
    for (const [k, leg] of [['L', pose.left], ['R', pose.right]] as const) {
      // Le genou prend la moitié du virage, la cheville le reste ; elle garde aussi le pied à plat quand la jambe s'écarte.
      b[`upperleg01${k}`].rotation.set(leg.thigh, leg.turn * 0.5, leg.spread);
      b[`lowerleg01${k}`].rotation.x = leg.shin;
      b[`foot${k}`].rotation.set(leg.foot, leg.turn * 0.5, -leg.spread);
      b[`toes${k}`].rotation.x = leg.toes;
    }
    return stride.amount;
  }
  private gait: Pose | null = null;
  /** Élan des bras : il traîne un peu derrière les jambes, l'avant-bras derrière le bras. */
  private arms = 0;
  private forearms = 0;

  private readonly levels: { mesh: THREE.SkinnedMesh; fine: THREE.BufferGeometry; low: THREE.BufferGeometry }[] = [];
  private plain = false;
  /** De loin, un maillage allégé, et des cheveux sans ombre. */
  private detail(far: number): void {
    // Bijoux et outils se perdent de vue bien après les détails du visage.
    const lost = far > this.range * 2.4;
    for (const o of this.trinkets) o.visible = !lost;
    if (this.gear) [this.gear.belt.visible, this.gear.hand.visible] = [!lost && !this.armed, !lost && this.armed];
    const plain = far > this.range + (this.plain ? -0.5 : 0.5);
    if (plain === this.plain) return;
    this.plain = plain;
    for (const { mesh, fine, low } of this.levels) {
      mesh.geometry = plain ? low : fine;
      if (mesh.name === 'cheveux') mesh.castShadow = !plain;
    }
  }

  /** Geste en cours, ou le dernier fait : ses mains restent en place le temps de retomber. */
  private sign: { kind: Gesture; t: number; seconds: number; tempo: number; score: ReturnType<typeof score>; aim: THREE.Vector3 | null; live: boolean } | null = null;
  private readonly scores = new Map<Gesture, ReturnType<typeof score>>();
  /** Ce que fait le corps, d'où il venait, et où l'on en est du passage de l'un à l'autre. */
  private moves: Moves = STILL;
  private before: Moves = STILL;
  private blend = 1;
  private readonly arm = { L: new Arm(), R: new Arm() };
  /** Jambe qui porte, jusqu'à quand, et de combien le bassin s'y appuie. */
  private leg = 0;
  private shiftAt = 0;
  private readonly aside = new Weight();
  private readonly settle = new Weight();
  private readonly guard = new Weight();
  /** Un tirage stable : ses manies varient sans que rien d'autre n'en dépende. */
  private some(n: number): number {
    const v = Math.sin((this.time + n) * 12.9898 + this.seed * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }
  private carried: THREE.Object3D | null = null;

  /** Commence un geste, vers un lieu s'il en désigne un. Renvoie sa durée. */
  play(kind: Gesture, aim: { x: number; y?: number; z: number } | null = null): number {
    const { seconds } = SIGNS[kind], tempo = this.manner.tempo * (0.94 + this.some(1) * 0.14);
    let on = this.scores.get(kind);
    if (!on) this.scores.set(kind, (on = score(kind, this.build.frame)));
    let to = aim && new THREE.Vector3(aim.x, aim.y ?? Person.floor(aim.x, aim.z) + 0.6, aim.z);
    if (!to && kind === 'designe') {
      // Personne ne montre du doigt celui à qui il parle : quelque part au loin, sur le côté.
      const a = this.at.yaw - 0.45 - this.some(2) * 0.7, p = this.group.position;
      to = new THREE.Vector3(p.x + Math.sin(a) * 30, p.y + 3, p.z + Math.cos(a) * 30);
    }
    this.sign = { kind, t: 0, seconds, tempo, score: on, aim: to, live: true };
    this.pass();
    for (const s of ['L', 'R'] as const) this.arm[s].pass();
    return seconds / tempo;
  }
  private pass(): void {
    this.before = this.moves;
    this.blend = 0;
  }
  get busy(): boolean {
    return !!this.sign?.live;
  }

  /** Porte un objet dans la main gauche, à sa taille ; `null` pour la libérer. */
  /** Phalanges et axe qui les redresse, pris sur la main au repos : la première phalange y est déjà un peu repliée vers la paume. */
  private readonly fingers: Record<'L' | 'R', { bone: THREE.Bone; axis: THREE.Vector3; n: number; bend: number; open: number }[]>;
  private hand(s: 'L' | 'R'): { bone: THREE.Bone; axis: THREE.Vector3; n: number; bend: number; open: number }[] {
    return [1, 2, 3, 4, 5].flatMap((n) => {
      const root = this.bones[`finger${n}-1${s}`], tip = this.bones[`finger${n}-2${s}`];
      if (!root || !tip) return [];
      if (n === 1) {
        // Le pouce ne se replie pas comme les autres : il passe devant la paume et vient barrer les doigts.
        const first = this.bones[`finger2-1${s}`].position, last = this.bones[`finger5-1${s}`].position, along = tip.position.clone().normalize();
        const over = last.clone().sub(first).normalize().multiplyScalar(0.7).add(new THREE.Vector3(s === 'L' ? -0.45 : 0.45, -0.55, 0)).normalize();
        const axis = over.clone().cross(along).normalize(), most = over.angleTo(along);
        return [{ bone: root, axis, n: 0, bend: most * 0.62, open: most * 0.18 }, { bone: tip, axis, n: 0, bend: most * 0.6, open: most * 0.18 }];
      }
      const axis = tip.position.clone().cross(root.position).normalize();
      return [{ bone: root, axis, n: n - 1, bend: 1.6, open: 0.42 }, { bone: tip, axis, n: n - 1, bend: 1.85, open: 0.42 }];
    });
  }
  carry(object: THREE.Object3D | null): void {
    this.carried?.removeFromParent();
    this.carried = object;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), [thin, mid, long] = size.toArray().sort((a, b) => a - b), k = Math.min(1, 0.5 / long, 0.15 / mid);
    const holder = new THREE.Group();
    object.position.sub(box.getCenter(new THREE.Vector3()));
    holder.add(object);
    holder.scale.setScalar(k);
    holder.position.set(-0.03 - thin * k * 0.6, -0.09, 0.015);
    this.bones.wristL.add(holder);
    this.carried = holder;
  }

  private pole: THREE.Group | null = null;
  /** Tient une canne à sa vraie taille, le bout levé devant soi, la ligne à l'eau ; `null` pour la ranger. */
  hold(object: THREE.Object3D | null): void {
    this.pole?.removeFromParent();
    this.pole = null;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object);
    object.position.x -= box.min.x + 0.28;
    object.position.y -= 0.02;
    this.pole = new THREE.Group();
    this.pole.add(object);
    // Le manche est couché sur x : on le tourne vers l'avant, puis on le lève.
    this.pole.rotation.set(0, -Math.PI / 2 - 0.12, 0.5, 'YXZ');
    let look: THREE.Material | undefined;
    object.traverse((o) => (look ??= (o as THREE.Mesh).material as THREE.Material | undefined));
    if (look) {
      const line = new THREE.Mesh(LINE, look);
      line.position.x = box.max.x - box.min.x - 0.32;
      line.quaternion.setFromEuler(this.pole.rotation).invert();
      this.pole.add(line);
    }
    this.pole.traverse((o) => (o.castShadow = true));
    this.group.add(this.pole);
  }

  /** `eye` : où regarde le joueur ; on ne le suit des yeux que s'il est assez près, et devant. */
  update(dt: number, eye: THREE.Vector3, blocked: Blocked = () => false): void {
    const { sign, manner: own, build } = this, t = (this.time += dt), b = this.bones, p = this.group.position;
    if (sign?.live && (sign.t += dt * sign.tempo) > sign.seconds) {
      sign.live = false;
      this.pass();
    }
    // Le corps passe d'un geste à l'autre, ou au repos, sans jamais sauter.
    this.blend = Math.min(1, this.blend + dt / 0.38);
    const goal = sign?.live ? bodyAt(sign.score, sign.t) : STILL, k = this.blend * this.blend * (3 - 2 * this.blend), m = (this.moves = {} as Moves);
    for (const c of PARTS) m[c] = this.before[c] * (1 - k) + goal[c] * k * (c === 'heed' ? 1 : own.big);

    // À l'arrêt, on se repose sur une jambe, puis sur l'autre. Accroupi ou en marche, sur les deux.
    const walking = this.route.walking || this.at.speed > 0.08;
    if (walking || this.squat) this.leg = 0;
    else if (t > this.shiftAt || !this.leg) {
      if (!this.leg || t > this.shiftAt) this.leg = this.leg ? -this.leg : this.some(3) < 0.5 ? 1 : -1;
      this.shiftAt = t + own.rest * (0.5 + this.some(4) * 1.1);
    }
    const guard = this.guard.to(Math.max(0, -this.mood), 2, dt), slouch = own.slouch * (1 - guard * 0.7);
    this.stride.ease = this.leg * Math.min(1, slouch);
    const aside = this.aside.to(clamp(this.leg * slouch + m.hip * 0.8, -1.4, 1.4) * 0.042 + (this.gait?.shift ?? 0) * (walking ? (own.roll - 1) * 0.6 : 0), walking ? 9 : 3.6, dt);
    const crouch = Math.max(m.crouch, this.settle.to(this.squat, 3.4, dt)), tilt = aside * 1.75;
    const step = this.walk(dt, blocked, crouch, aside, tilt), still = 1 - step, swing = this.gait!.swing, { surge } = this.stride;
    this.arms = ease(this.arms, swing * Math.min(1.15, 0.45 + this.stride.speed * 0.6), 11, dt);
    this.forearms = ease(this.forearms, this.arms, 9, dt);
    const headY = p.y + b.head.getWorldPosition(new THREE.Vector3()).y - p.y;
    this.detail(Math.hypot(eye.x - p.x, eye.z - p.z));

    // Qui désigne une chose la regarde d'abord, puis revient à l'autre.
    const shown = sign?.live && sign.aim && sign.t > 0.12 && sign.t < 1.75 ? sign.aim : null, aim = shown ?? this.gaze ?? eye, dx = aim.x - p.x, dz = aim.z - p.z, far = Math.hypot(dx, dz);
    const side = wrap(Math.atan2(dx, dz) - this.group.rotation.y);
    const heed = !!shown || (!!this.gaze && far < 30 && Math.abs(side) < 1.75);
    // Le regard va d'un point à l'autre par petits sauts, la tête suit avec retard.
    if (t > this.next) {
      this.next = t + 0.7 + Math.abs(Math.sin(t * 91.7 + this.seed)) * (heed ? 2.4 : 4);
      const s = heed ? 0.05 : 0.55;
      this.wander = [Math.sin(t * 37.1 + this.seed) * s, Math.sin(t * 53.3) * s * 0.3];
    }
    // Avant de tourner, on regarde où l'on va.
    let wantYaw = (heed ? side : clamp((this.at.spin ?? 0) * 0.4, -0.6, 0.6)) + this.wander[0], wantPitch = (heed ? Math.atan2(headY + 0.06 - aim.y, far) : 0.08 + Math.min(0.25, this.squat * 0.5)) + this.wander[1];
    if (m.heed > 0.01 && (this.arm.L.at.length || this.arm.R.at.length)) {
      // Les yeux suivent ce que font les mains.
      const spots = (['L', 'R'] as const).filter((s) => sign?.score[s === 'L' ? 'l' : 'r'] && this.arm[s].at.length).map((s) => goalOf(this.arm[s].at, s === 'L' ? 1 : -1).at), n = spots.length || 1, [x, y, z] = [0, 1, 2].map((i) => spots.reduce((sum, v) => sum + v[i], 0) / n - build.eyes[i]);
      wantYaw += (clamp(Math.atan2(x, z), -0.9, 0.9) - wantYaw) * m.heed;
      wantPitch += (clamp(Math.atan2(-y, Math.hypot(x, z)) * 0.62, -0.7, 0.5) - wantPitch) * m.heed;
    }
    this.yaw = ease(this.yaw, clamp(wantYaw * 0.82, -1.1, 1.1), 4.2, dt);
    this.pitch = ease(this.pitch, clamp(wantPitch * 0.8, -0.5, 0.62), 4.2, dt);
    const turn = (name: string, x: number, y: number, z: number) => b[name].rotation.set(x, y, z);

    // Souffle : la poitrine se soulève, les épaules suivent, les bras accompagnent.
    const breath = Math.sin(t * 1.45 + this.seed), drift = Math.sin(t * 0.31 + this.seed * 2);
    // En marche, le bassin passe d'une jambe à l'autre et tourne avec elle ; le buste compense. À l'arrêt, les épaules penchent à l'opposé des hanches.
    const { shift } = this.gait!, tip = (shift - aside) * 1.5 * step * own.sway, veer = clamp(this.at.speed * (this.at.spin ?? 0) * 0.035, -0.06, 0.06), hips = swing * 0.09 * own.sway + clamp(aside / 0.042, -1.4, 1.4) * 0.09 * still;
    const pelvis = m.bow * 0.3, load = !!(this.carried || this.pole), stoop = own.stoop + guard * 0.07, lean = m.lean + (load ? -0.045 : 0);
    b.root.position.x = this.rest('root').x + shift / this.tall;
    turn('root', pelvis, -hips, tilt + tip);
    for (const s of ['L', 'R']) {
      b[`upperleg01${s}`].rotation.x -= pelvis;
      b[`upperleg01${s}`].rotation.y += hips;
      b[`upperleg01${s}`].rotation.z -= tilt + tip;
    }
    turn('spine04', 0.012 + step * 0.035 + clamp(surge * 0.05, -0.05, 0.07) + m.bow * 0.3 + crouch * 0.75, this.arms * 0.07 + hips * 0.5 * still + m.twist * 0.35, -tilt * 1.05 - tip * 0.8 - veer - lean * 0.4);
    turn('spine02', -0.012 + breath * 0.011 + m.bow * 0.25 + stoop * 0.5, this.yaw * 0.08 + this.arms * 0.09 * own.sway + m.twist * 0.35, -tilt * 0.5 - tip * 0.5 - veer - lean * 0.35);
    turn('spine01', breath * -0.008 + m.bow * 0.15 + stoop * 0.5, this.yaw * 0.08 + this.arms * 0.05 + m.twist * 0.3, -lean * 0.25);
    // Le cou défait ce que le buste tourne : le regard reste droit.
    turn('neck01', this.pitch * 0.25 - stoop * 0.4 - m.bow * 0.15, this.yaw * 0.24 - this.arms * 0.07 - m.twist * 0.35, tilt * 0.35 + tip * 0.3 + veer + m.tilt * 0.3);
    turn('neck03', this.pitch * 0.25 - stoop * 0.3 + m.nod * 0.3, this.yaw * 0.24 - this.arms * 0.05 - m.twist * 0.25 + m.turn * 0.35, veer * 0.6 + lean * 0.5 + m.tilt * 0.3);
    turn('head', this.pitch * 0.5 + breath * 0.006 + own.chin + m.nod * 0.7 - m.bow * 0.2 - stoop * 0.15, this.yaw * 0.36 + m.turn * 0.65, -this.yaw * 0.04 + drift * 0.02 + m.tilt * 0.4);
    turn('jaw', m.jaw * 0.26, 0, 0);

    for (const [s, k] of [['L', 1], ['R', -1]] as const) {
      const a = this.arm[s], holds = s === 'L' && load, track = sign?.live ? sign.score[s === 'L' ? 'l' : 'r'] : null, w = a.weight.to(track ? 1 : 0, track ? 9 : 6.5, dt), l = a.load.to(holds && !track ? 1 : 0, 7, dt);
      // Le bras part avec la jambe opposée ; il traîne, le coude se plie quand il revient devant.
      const wide = 0.36 * own.swing * (holds ? 0.3 : 1), arm = k * this.arms * wide, late = k * this.forearms * wide, bend = own.elbow * (0.5 + step * 0.7) + Math.max(0, -late) * 1.1 + guard * 0.12;
      let pose: Quat[] = [
        euler(0, k * this.arms * 0.07, k * (breath * 0.012 + (m.shrug + guard * 0.35) * 0.26 + lean * 0.2)),
        euler(arm + 0.05 * step + own.elbow * 0.22 + Math.sin(t * 0.43 + k) * 0.018, arm * -0.12 - k * own.elbow * 0.5, k * (own.wide + breath * 0.008) - (tilt * 0.3) * still),
        euler(-bend + Math.sin(t * 0.37 + k * 2) * 0.03, 0, 0), euler(0, k * (0.12 + own.wide), 0), euler(0, 0, k * -0.05),
      ];
      let form: readonly number[] = s === 'R' && this.armed ? GRASP : REST;
      // Accroupi, l'avant-bras se pose sur le genou et la main pend devant.
      const low = clamp((this.settle.now - 0.12) / 0.3, 0, 1) * still * (1 - l), knee = low > 0.001 ? b.spine01.worldToLocal(b[`lowerleg01${s}`].getWorldPosition(SPOT)).clone() : SPOT;
      if (low > 0.001 && w < 0.999) {
        const r = reach(build.rigs[s], { at: [knee.x - k * 0.02, knee.y + 0.075, knee.z + 0.05], palm: [k * -0.25, -1, 0], tip: [k * -0.35, -0.45, 0.8], elbow: [k * 0.7, -0.6, -0.2], touch: 0 }, 0), soft = low * low * (3 - 2 * low);
        pose = pose.map((q, i) => slerp(q, [r.collar, r.upper, r.fore, r.roll, r.wrist][i], soft));
      }
      if (l > 0.001) pose = pose.map((q, i) => slerp(q, CARRY[i], l));
      if (l > 0.5) form = HOLDS;
      if (w > 0.001) {
        if (track) a.follow(handAt(track, sign!.t), dt, build.rigs[s]);
        const { form: shape, ...want } = goalOf(a.at, k), sigh = 0.004 * this.build.frame.arm;
        want.at = [want.at[0] + Math.sin(t * 1.9 + k) * sigh, want.at[1] + (breath + Math.sin(t * 2.7 + k * 2) * 0.6) * sigh, want.at[2]];
        if (low > 0.001) {
          // Accroupi, on travaille au-dessus des genoux, pas au travers ; et ce que l'on prend par terre, on le prend à côté d'eux.
          const { arm: span, marks } = build.frame, [x, y, z] = want.at, over = clamp((0.95 - (marks.epaules[1] - y) / span) * 4, 0, 1), under = Math.max(0, knee.y + 0.19 - y), out = (1 - over) * low;
          want.at = [x + (k * (Math.abs(knee.x) + 0.13) - x) * out, y + (under ** 2 / (under + 0.06)) * over * low, z + Math.max(0, knee.z * 0.8 - z) * clamp(under * 8, 0, 1) * over * low + Math.max(0, knee.z + 0.1 - z) * out];
        }
        if (sign?.aim && s === 'R') {
          // Le bras pointe pour de bon vers la chose.
          const rig = build.rigs.R, q = b.spine01.getWorldQuaternion(new THREE.Quaternion()), d = unit(turned(undo([q.x, q.y, q.z, q.w]), [sign.aim.x - p.x, sign.aim.y - (p.y + rig.shoulder[1] + 1.1), sign.aim.z - p.z])), out = want.at[2] - build.frame.marks.epaules[2];
          want.at = [0, 1, 2].map((i) => rig.shoulder[i] + d[i] * out) as V3;
          want.tip = d;
        }
        // D'une pose à l'autre, c'est la main qui fait le trajet : le bras ne balaie pas l'air tout droit.
        const [collar, upper, fore, roll, wrist] = pose, r = reach(build.rigs[s], w < 0.995 ? toward(build.rigs[s], { collar, upper, fore, roll, wrist }, want, w) : want, m.shrug), reached = Math.min(1, w * 3), join = reached * reached * (3 - 2 * reached);
        pose = pose.map((q, i) => slerp(q, [r.collar, r.upper, r.fore, r.roll, r.wrist][i], join));
        if (track && !(s === 'R' && this.armed)) form = shape;
      }
      // L'avant-bras et le poignet ne tournent jamais d'un coup, même si l'on change de geste en plein élan.
      a.wring(pose, dt);
      ['clavicle', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist'].forEach((n, i) => b[n + s].quaternion.set(...pose[i]));
      a.form.forEach((v, i) => (a.form[i] = ease(v, form[i], 13, dt)));
      for (const { bone, axis, n, bend: most, open } of this.fingers[s]) bone.quaternion.setFromAxisAngle(axis, open - a.form[n] * most);
      turn(`eye${s}`, clamp(wantPitch - this.pitch, -0.35, 0.35), clamp(wantYaw - this.yaw, -0.55, 0.55), 0);
    }
    // Clignement, parfois double ; la paupière suit aussi le regard vers le bas.
    if (t > this.blink + 0.16) this.blink = t + (Math.sin(t * 77) > 0.75 ? 0.22 : 2.2 + Math.abs(Math.sin(t * 13.7)) * 3.2);
    const shut = Math.max(0, 1 - Math.abs(t - this.blink - 0.08) / 0.08), down = clamp(wantPitch - this.pitch, 0, 0.3) * 0.7;
    for (const s of ['L', 'R']) turn(`orbicularis03${s}`, Math.min(LID, Math.max(down + m.squint * 0.16, shut * LID)), 0, 0);
    if (this.gear && this.armed) planted(this.gear.hand, p.y, this.group.rotation.y, step);
    if (this.pole) {
      this.group.updateWorldMatrix(true, true);
      this.bones.wristL.localToWorld(this.pole.position.set(-0.03, -0.085, 0.015));
      this.group.worldToLocal(this.pole.position);
    }
    this.sway(dt);
  }

  /** Pans du pagne et cheveux longs : des files d'os que la simulation oriente (`sway.ts`). */
  private readonly hung: { bones: THREE.Bone[]; up: THREE.Object3D; at: THREE.Vector3[]; body: [string, string][]; strand: Strand; /** Pour un pan : la cuisse qu'il couvre, sa place par rapport à elle, et le côté du dehors. */ thigh?: { bone: THREE.Bone; at: THREE.Vector3[]; out: THREE.Vector3 } }[] = [];
  private readonly spotOf = (name: string): Vec => new THREE.Vector3().setFromMatrixPosition(this.bones[name].matrixWorld).toArray();
  private limbsOf(names: [string, string][]): Limb[] {
    return names.map(([a, b]) => ({ a: this.spotOf(a), b: this.spotOf(b) }));
  }
  private hang(): void {
    for (const tag of ['pagneA', 'pagneB', 'pagneC', 'pagneD', 'pagneE', 'pagneF', 'mecheF', 'mecheG', 'mecheB']) {
      const bones = [1, 2, 3, 4].map((j) => this.bones[tag + j]);
      if (!bones.every(Boolean)) continue;
      const hair = tag.startsWith('meche'), sum = new THREE.Vector3(), at = bones.map((o) => sum.add(o.position).clone());
      const body: [string, string][] = hair ? [['spine04', 'neck01'], ['neck01', 'head'], ['clavicleL', 'upperarm01L'], ['clavicleR', 'upperarm01R'], ['spine01', 'clavicleL'], ['spine01', 'clavicleR']] : [['upperleg01L', 'lowerleg01L'], ['upperleg01R', 'lowerleg01R'], ['lowerleg01L', 'footL'], ['lowerleg01R', 'footR']];
      const leg = this.bones[at[0].x > 0 ? 'upperleg01L' : 'upperleg01R'], hip = new THREE.Vector3(...this.spotOf(leg.name)), spots = bones.map((o) => new THREE.Vector3(...this.spotOf(o.name)));
      const thigh = hair ? undefined : { bone: leg, at: spots.map((p) => p.clone().sub(hip).divideScalar(this.tall)), out: new THREE.Vector3(spots[0].x, 0, spots[0].z - hip.z).normalize() };
      this.hung.push({ bones, up: bones[0].parent!, at, body, thigh, strand: new Strand(bones.map((o) => this.spotOf(o.name)), this.limbsOf(body), hair ? 0.05 : 0.06) });
    }
  }
  private sway(dt: number): void {
    if (this.plain) {
      for (const h of this.hung) for (const o of h.bones) o.quaternion.identity();
      return;
    }
    this.group.updateWorldMatrix(true, true);
    // Le même vent que l'herbe d'à côté, et ses petits remous.
    const { x, z } = this.group.position, [ax, az] = breeze.at(x, z), stir = 0.5 + 0.2 * Math.sin(this.time * 1.7 + this.seed) * Math.sin(this.time * 0.63), wind: Vec = [ax * stir, 0, az * stir];
    const turn = new THREE.Quaternion(), back = new THREE.Quaternion(), want = new THREE.Vector3(), rest = new THREE.Vector3(), held = new THREE.Vector3();
    for (const { bones, up, at, body, strand, thigh } of this.hung) {
      up.getWorldQuaternion(turn);
      // La cuisse emporte le pan qu'elle pousse, et laisse pendre celui dont elle s'éloigne.
      const follow = thigh ? 0.5 + 0.4 * clamp(-thigh.bone.rotation.x * 4 * thigh.out.z, -1, 1) : 0;
      const goal = at.map((p, i) => {
        rest.copy(p).applyMatrix4(up.matrixWorld);
        return (thigh && i ? rest.lerp(held.copy(thigh.at[i]).applyMatrix4(thigh.bone.matrixWorld), follow) : rest).toArray();
      });
      strand.update(dt, goal, this.limbsOf(body), wind, thigh ? held.copy(thigh.out).applyQuaternion(turn).toArray() : null);
      for (let j = 0; j < 3; j++) {
        const [a, b] = [strand.points[j], strand.points[j + 1]];
        want.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize().applyQuaternion(back.copy(turn).invert());
        bones[j].quaternion.setFromUnitVectors(rest.copy(at[j + 1]).sub(at[j]).normalize(), want);
        turn.multiply(bones[j].quaternion);
      }
    }
  }

  private readonly rests: Record<string, THREE.Vector3> = {};
  private rest(name: string): THREE.Vector3 {
    return (this.rests[name] ??= this.bones[name].position.clone());
  }
}

const TONE = new THREE.Color(), SPOT = new THREE.Vector3();
/** Le bras gauche qui tient bien en vue ce qu'il porte : clavicule, bras, avant-bras, torsion, poignet. */
const CARRY: Quat[] = [euler(0, 0, 0), euler(-0.18, -0.15, 0.1), euler(-1.2, 0, 0), euler(0, 0.72, 0), euler(0, 0.48, 0)];
/** Doigts autour d'un objet, autour d'un manche. */
const HOLDS = [0.35, 0.44, 0.44, 0.44, 0.44], GRASP = [0.6, 0.74, 0.78, 0.8, 0.82];
const STILL: Moves = { bow: 0, lean: 0, twist: 0, hip: 0, crouch: 0, nod: 0, turn: 0, tilt: 0, shrug: 0, jaw: 0, squint: 0, heed: 0 };
const PARTS = Object.keys(STILL) as (keyof Moves)[];

/** Un bras : combien le geste le tient, où est sa main, et d'où elle vient. */
class Arm {
  readonly weight = new Weight();
  readonly load = new Weight();
  readonly form: number[] = [...REST];
  at: number[] = [];
  private from: number[] | null = null;
  private blend = 1;
  /** Un nouveau geste commence : si la main était déjà en l'air, elle y va de là où elle est. */
  pass(): void {
    this.from = this.weight.now > 0.12 ? this.at : null;
    this.blend = 0;
  }
  private readonly wrung: { q: Quat; speed: number }[] = [];
  wring(pose: Quat[], dt: number): void {
    for (const i of [3, 4]) {
      const was = (this.wrung[i - 3] ??= { q: pose[i], speed: 0 }), far = 2 * Math.acos(Math.min(1, Math.abs(was.q.reduce((s, v, j) => s + v * pose[i][j], 0))));
      if (dt <= 0 || far < 1e-4) continue;
      was.speed = Math.min((far * (1 - Math.exp(-26 * dt))) / dt, was.speed + 70 * dt, 11);
      pose[i] = was.q = slerp(was.q, pose[i], Math.min(1, (was.speed * dt) / far));
    }
  }
  follow(goal: number[], dt: number, rig: Rig): void {
    this.blend = Math.min(1, this.blend + dt / 0.46);
    const k = this.blend * this.blend * (3 - 2 * this.blend), { from } = this;
    if (!from || k >= 1) return void (this.at = goal);
    this.at = goal.map((v, i) => from[i] + (v - from[i]) * k);
    // La main tourne d'un bloc : paume et doigts restent d'équerre.
    const out = rig.side, [a, b] = [goalOf(from, out), goalOf(goal, out)], q = slerp(facing(rig, a), facing(rig, b), k), [p, t] = [turned(q, rig.palm), turned(q, rig.tip)];
    this.at.splice(3, 6, p[0] * out, p[1], p[2], t[0] * out, t[1], t[2]);
  }
}
/** Course de la paupière, en radians autour de l'œil. */
const LID = 0.5;

/** Charge les personnes demandées ; celle dont le fichier manque reste absente. */
export async function loadPeople<S extends Body>(who: readonly S[], tex: Textures, range: number): Promise<Person<S>[]> {
  const [{ GLTFLoader }, { MeshoptDecoder }, { MeshoptSimplifier: tool }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('meshoptimizer/simplifier')]);
  await tool.ready;
  const pics = await loadFlesh(tex.rich && !tex.paint ? 1024 : 512, !!tex.paint);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const got = await Promise.all(who.map(async (name, i) => {
    try {
      return new Person(name, (await loader.loadAsync(await FILES[`../assets/gens/${name}.glb`]())).scene, { tex, pics, tool }, i + 1, range);
    } catch (e) {
      console.warn('Personne absente', name, e);
      return null;
    }
  }));
  return got.filter((p) => p !== null);
}
