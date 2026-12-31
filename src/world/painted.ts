import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, float, max, mix, normalWorldGeometry, positionGeometry, positionWorld, property, select, smoothstep, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { PAINT, ink, manner, spread } from './drawn';
import { ashen, facing, soaked, stirred, submerged, toView, washed, wetness } from './materials';
import { sunDir } from './sky';
import { WORLD_SIZE } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';
import { grassy, leafing, leafy, rime } from './year';

/** Les surfaces du style Dessin. Mêmes formes et mêmes règles que les matières réalistes ; seule la main change. Les teintes sont celles que l'on voit. */

/** Lumière qui traverse feuilles et herbes, quand on regarde vers le soleil. */
export const through = (tone: N, much: N | number): N => {
  const toward: N = (positionWorld as N).sub(cameraPosition).normalize().dot(sunDir).max(0);
  return PAINT.sun.mul(tone).mul(vec3(1.1, 1, 0.5)).mul(toward.pow(2.5)).mul(much);
};

/** Teinte de la prairie : la même pour le sol et pour les brins qui en sortent. `level` : lecture au sommet. */
export function turf(tex: Textures, xz: N, level?: number): N {
  const read = (k: number, shift: number): N => { const t = texture(tex.noise, xz.mul(k).add(shift)) as N; return spread((level === undefined ? t : t.level(level)).r); };
  const a: N = read(0.026, 0.2), b: N = read(0.1, 0.7), k: N = read(0.38, 0.1);
  const c: N = mix(vec3(0.1, 0.34, 0.07), vec3(0.24, 0.5, 0.075), smoothstep(0.2, 0.8, a.mul(0.6).add(b.mul(0.4))));
  return mix(c, vec3(0.37, 0.56, 0.09), smoothstep(0.45, 0.95, a.mul(0.5).add(k.mul(0.2)).add(b.mul(0.35))).mul(0.85)).mul(0.84);
}

/** Mousse et herbe rase sous les arbres. `a` : grand bruit, 0 à 1. */
const mossy = (a: N): N => mix(vec3(0.1, 0.33, 0.1), vec3(0.24, 0.47, 0.09), a);
/** Teinte de l'herbe à cet endroit, prairie ou sous-bois, pour les brins. */
export const grassTone = (tex: Textures, xz: N): N =>
  mix(turf(tex, xz, 0), mossy(spread((texture(tex.noise, xz.mul(0.11)) as N).level(0).r)), smoothstep(0.25, 0.6, (texture(tex.height, xz.div(WORLD_SIZE).add(0.5)) as N).level(0).a));

/** Pierre peinte : larges aplats, arêtes claires, creux bleus. Rend la teinte, la clarté du coup de pinceau et la normale. */
function stone(tex: Textures, p: N, n: N): { tone: N; stroke: N; normal: N } {
  const shoot = facing(p, n), pic = tex.paint!.stone;
  // La pente est rangée dans R et B, la clarté dans V.
  const wide = shoot(pic, 0.17, undefined, (s) => vec2(s.x, s.z.oneMinus())), fine = shoot(pic, 0.55, undefined, (s) => vec2(s.x, s.z.oneMinus()));
  const near: N = smoothstep(9, 3.5, p.sub(cameraPosition).length()).toVar(), close: N = property('vec4', 'peintEclats');
  close.assign(vec4(0, 0, 0, 0.5));
  // À portée de main, une troisième lecture, resserrée : la pierre garde des traits nets sous le nez.
  If(near.greaterThan(0.01), () => {
    const shot = shoot(pic, 1.9, undefined, (s) => vec2(s.x, s.z.oneMinus()));
    close.assign(vec4(shot.normal, shot.value.g));
  });
  const stroke: N = wide.value.g.mul(1.24).add(fine.value.g.mul(0.76)).add(close.w.sub(0.5).mul(near).mul(0.55)).toVar();
  let tone: N = mix(vec3(0.12, 0.17, 0.29), vec3(0.36, 0.4, 0.47), smoothstep(0.45, 1, stroke));
  tone = mix(tone, vec3(0.74, 0.73, 0.68), smoothstep(0.88, 1.42, stroke).mul(0.8)).mul(spread((texture(tex.noise, p.xz.mul(0.08).add(p.y.mul(0.12))) as N).r).mul(0.28).add(0.86));
  return { tone, stroke, normal: n.sub(wide.normal.mul(1.5)).sub(fine.normal.mul(0.9)).sub(close.xyz.mul(near).mul(0.6)).normalize() };
}
const mossOf = (stroke: N): N => mix(vec3(0.09, 0.28, 0.08), vec3(0.32, 0.5, 0.1), smoothstep(0.7, 1.35, stroke));

export function paintedRock(tex: Textures): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial(), 'peint'), face: N = property('vec3', 'peintRoche');
  m.colorNode = Fn(() => {
    const p: N = (positionWorld as N).toVar(), n: N = (normalWorldGeometry as N).toVar(), ash = ashen(p, tex), { tone: bare, stroke, normal } = stone(tex, p, n);
    face.assign(normal);
    const tone: N = ash ? mix(bare, bare.mul(ash.tone).mul(1.5), ash.much) : bare;
    const patch: N = spread((texture(tex.noise, p.xz.mul(0.26)) as N).r), moss: N = smoothstep(0.58, 0.7, n.y.add(stroke.sub(1).mul(0.42)).add(patch.sub(0.5).mul(0.35))).mul(smoothstep(1.4, 3, p.y)).mul(ash ? ash.much.mul(-0.85).add(1) : 1);
    const wet: N = max(wetness(p, tex, 1.05).mul(0.55), soaked.mul(0.3));
    return mix(tone, mossOf(stroke), moss.mul(0.92)).mul(mix(vec3(1), vec3(0.5, 0.56, 0.62), wet)).mul(submerged(p, tex).mul(0.4).add(1));
  })() as N;
  m.normalNode = toView(face);
  return m;
}

export function paintedGround(tex: Textures): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial(), 'peint'), face: N = property('vec3', 'peintSol'), glow: N = property('vec3', 'peintLueur');
  m.colorNode = Fn(() => {
    const p: N = (positionWorld as N).toVar(), n: N = (normalWorldGeometry as N).toVar(), ash = ashen(p, tex), read = (at: N): N => spread((texture(tex.noise, at) as N).r);
    /** Herbe (V), pied des rochers (B), jungle (A). */
    const plan: N = (texture(tex.height, p.xz.div(WORLD_SIZE).add(0.5)) as N).level(0).toVar();
    const a: N = read(p.xz.mul(0.11)).toVar(), b: N = read(p.xz.mul(0.46)).toVar(), k: N = read(p.xz.mul(vec2(0.07, 0.52)).add(a.mul(0.4))).toVar();
    // Sable : pâle, à peine ondé ; la mer le fonce sur son passage.
    const sand: N = mix(vec3(0.72, 0.6, 0.4), vec3(0.86, 0.77, 0.56), smoothstep(0.2, 0.75, a.mul(0.6).add(k.mul(0.4)))).toVar();
    sand.assign(mix(sand, vec3(0.62, 0.5, 0.33), smoothstep(0.55, 0.95, k).mul(0.3)).mul(b.mul(0.1).add(0.95)));
    sand.assign(mix(sand, vec3(0.46, 0.42, 0.33), wetness(p, tex, 0.75).max(soaked.mul(0.6))));
    // Où la vague vient de passer : un sable sombre qui luit comme un miroir, et l'écume qu'elle y laisse.
    const trace = washed(p, tex, plan.g.negate().clamp(0, 1));
    sand.assign(mix(sand, vec3(0.33, 0.32, 0.3), trace.film.mul(0.6)));
    sand.assign(mix(sand, vec3(0.97, 0.96, 0.92), trace.foam));
    // La prairie mord sur le sable par une lisière d'herbe sèche.
    const base: N = plan.g.mul(1.3).max(smoothstep(1.9, 3.4, p.y).mul(1.1)).toVar(), edge: N = base.add(a.sub(0.5).mul(0.5).add(b.sub(0.5).mul(0.24)).mul(smoothstep(0.05, 0.35, base))).toVar();
    const lawn: N = turf(tex, p.xz).mul(read(p.xz.mul(vec2(1, 0.44)).add(a.mul(0.6))).mul(0.24).add(0.84)).toVar();
    const ground: N = mix(mix(sand, vec3(0.6, 0.52, 0.24), smoothstep(0.02, 0.34, edge).mul(0.75)), grassy(lawn, b, float(0)), smoothstep(0.26, 0.42, edge)).toVar();
    // Sous la jungle, une mousse sombre et des plaques de terre rousse.
    const deep: N = smoothstep(0.2, 0.65, plan.a.add(b.sub(0.5).mul(0.3))).toVar();
    const floor: N = mix(mossy(a), mix(vec3(0.3, 0.2, 0.11), vec3(0.46, 0.33, 0.17), b), smoothstep(0.55, 0.78, k.mul(0.5).add(a.oneMinus().mul(0.5))).mul(0.85));
    ground.assign(mix(ground, floor, deep));
    if (ash) ground.assign(mix(ground, mix(vec3(0.15, 0.14, 0.19), vec3(0.26, 0.22, 0.25), a).mul(ash.tone.mul(2)), ash.much.mul(smoothstep(0.35, 0.8, plan.g).mul(-0.75).add(1))));
    ground.assign(rime(ground, a, smoothstep(0.2, 0.5, edge)));
    // Modelé : de près, le sable se ride et le sous-bois se couvre de petites touches. L'herbe a ses brins.
    const near: N = smoothstep(15, 4, p.sub(cameraPosition).length()).mul(n.y.greaterThan(0.86).select(1, 0)).toVar(), lean: N = vec2(0).toVar();
    If(near.greaterThan(0.01), () => {
      const bare: N = smoothstep(0.3, 0.1, edge).mul(near).toVar();
      If(bare.greaterThan(0.01), () => {
        // Rides du vent : un côté clair, un côté d'ombre, par plaques, et jamais là où la mer lisse tout.
        const wave: N = p.x.mul(3.1).add(p.z.mul(10.2)).add(a.mul(9)).add(b.mul(2.6)).toVar(), much: N = bare.mul(smoothstep(0.2, 0.6, a.mul(0.5).add(k.oneMinus().mul(0.5)))).mul(smoothstep(0.3, 0.75, p.y)).toVar();
        const swell: N = wave.sin().add(wave.mul(2).add(1).sin().mul(0.28)).toVar();
        ground.mulAssign(swell.mul(much).mul(0.12).add(1));
        lean.addAssign(vec2(0.29, 0.957).mul(wave.cos().mul(much).mul(0.2)));
      });
      const wood: N = deep.mul(near).toVar();
      If(wood.greaterThan(0.01), () => {
        const dab: N = (texture(tex.paint!.stone, p.xz.mul(1.7).add(a.mul(0.3))) as N).toVar();
        ground.mulAssign(mix(float(1), smoothstep(0.3, 0.85, dab.g).mul(0.5).add(0.74), wood));
        lean.addAssign(vec2(dab.r.sub(0.5), float(0.5).sub(dab.b)).mul(wood).mul(1.5));
      });
    });
    face.assign(vec3(n.x.sub(lean.x), n.y, n.z.sub(lean.y)).normalize());
    // La roche perce dès que le sol penche.
    If(n.y.lessThan(0.94), () => {
      const { tone: bare, stroke, normal } = stone(tex, p, n), steep: N = smoothstep(0.86, 0.78, n.y.add(stroke.sub(1).mul(0.1)).add(b.sub(0.5).mul(0.08))).mul(smoothstep(0.94, 0.9, n.y)).toVar();
      const moss: N = smoothstep(0.56, 0.7, n.y.add(stroke.sub(1).mul(0.38)).add(a.sub(0.5).mul(0.35))).mul(smoothstep(1.6, 3, p.y)).mul(ash ? ash.much.mul(-0.85).add(1) : 1);
      const tone: N = ash ? mix(bare, bare.mul(ash.tone).mul(1.5), ash.much) : bare;
      ground.assign(mix(ground, mix(tone, mossOf(stroke), moss.mul(0.92)), steep));
      face.assign((mix(face, normal, steep) as N).normalize());
    });
    const slant: N = cameraPosition.sub(p).normalize().y.max(0).oneMinus().pow(3);
    const mirror: N = mix(PAINT.mid, PAINT.low, 0.45).mul(trace.film.mul(trace.foam.oneMinus()).mul(slant).mul(0.42)).add(PAINT.lit.mul(trace.foam).mul(0.3));
    glow.assign(ash ? stirred(p, tex, smoothstep(0.86, 0.78, n.y), ash.much).add(mirror) : mirror);
    return ground.mul(mix(vec3(1), vec3(0.5, 0.58, 0.68), plan.b.mul(0.75))).mul(submerged(p, tex).mul(0.5).add(1));
  })() as N;
  m.normalNode = toView(face);
  m.emissiveNode = glow;
  return m;
}

/** Sable que la mer vient de quitter. */
export function paintedShoal(tex: Textures): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial(), 'peint');
  m.colorNode = mix(vec3(0.46, 0.42, 0.33), vec3(0.62, 0.54, 0.4), spread((texture(tex.noise, (positionWorld as N).xz.mul(0.11)) as N).r));
  return m;
}

/** Bois travaillé ou flotté : la fibre en coups de brosse, le long de l'axe v des UV. */
export function paintedWood(tex: Textures, tint: THREE.ColorRepresentation): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), 'peint'), c = new THREE.Color(tint), at: N = attribute('uv', 'vec2');
  // La teinte demandée est réaliste : on garde ses écarts, sur un bois chaud et clair.
  const l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1, k = l ** -0.55 * 0.62, warm: N = vec3(c.r * k * 1.25, c.g * k, c.b * k * 0.8);
  const stroke: N = (texture(tex.paint!.bark, at.mul(vec2(0.55, 0.3))) as N).g.mul(2).toVar();
  m.colorNode = warm.mul(mix(vec3(0.5, 0.48, 0.62), vec3(1.2, 1.14, 1), smoothstep(0.45, 1.45, stroke)));
  return m;
}

/** Trois verts par feuillage : le creux, le jour, et la feuille qu'il éclaire. `kind` : 0 bouquets, 1 palmes et frondes, 2 grandes feuilles. */
const LEAFAGE = {
  dark: ['#15705c', '#1f7a4c', '#23834c'], light: ['#9bd548', '#a6d048', '#8fd454'], other: ['#6cc456', '#c8dc52', '#b4dc5c'],
} as const;
/** Relief d'une feuille peinte : ses versants, sa nervure. */
const veined = (r: N): N => mix(vec3(0.5, 0.66, 0.74), vec3(1.28, 1.2, 1), smoothstep(0.36, 0.76, r));

export function paintedFoliage(tex: Textures, tint: N, normal: N, shaped: (tone: N, alpha: N, cut: N) => N): THREE.MeshPhysicalNodeMaterial {
  const m = manner(new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true }), 'feuille');
  const limb: N = attribute('limb', 'vec4'), leaf: N = limb.z, cell: N = uv(), shot: N = (texture(tex.leaves, cell) as N).bias(-0.12).toVar();
  // Cases de l'atlas : bouquet, fronde ; palme, feuille ; houppe, cime.
  const middle: N = cell.y.greaterThan(1 / 3).and(cell.y.lessThan(2 / 3)), broad: N = middle.and(cell.x.greaterThan(0.5)), long: N = middle.and(cell.x.lessThan(0.5)).or(cell.y.greaterThan(2 / 3).and(cell.x.greaterThan(0.5)));
  const pick = (of: readonly [string, string, string]): N => select(broad, ink(of[2]), select(long, ink(of[1]), ink(of[0])));
  const falls: N = select(broad.or(long), float(0), float(1)), { turned, bare } = leafing(tint, falls);
  const own: N = (tint as N).mul(4.7).fract().toVertexStage(), high: N = smoothstep(0.2, 0.95, limb.y);
  const green: N = mix(pick(LEAFAGE.dark), mix(pick(LEAFAGE.light), pick(LEAFAGE.other), own), high);
  const wood: N = mix(ink('#6f4c3e'), ink('#a98868'), limb.y).mul(mix(float(0.75), float(1.1), step(1.5, limb.w)));
  const leafTone: N = mix(leafy(green, tint, turned), ink('#c08a48').mul(limb.y.mul(0.5).add(0.5)), limb.w.min(1)).mul(veined(shot.r));
  const tone: N = mix(wood, leafTone, leaf).toVar();
  m.colorNode = shaped(tone, mix(float(1), shot.a.mul(bare.oneMinus()), leaf), mix(float(1), (texture(tex.leaves, uv()) as N).a.mul(bare.toVertexStage().oneMinus()), leaf));
  m.normalNode = toView((normal as N).toVertexStage().normalize());
  m.emissiveNode = through(tone, leaf.mul(limb.y).mul(0.5));
  return m;
}

export function paintedBark(tex: Textures, tint: N, normal: N, high: N): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial(), 'peint'), limb: N = attribute('limb', 'vec4'), kind: N = limb.w;
  const cane: N = step(1.5, kind).toVar(), palm: N = step(0.8, kind).mul(cane.oneMinus()).toVar(), pale: N = step(0.3, kind).mul(palm.oneMinus()).mul(cane.oneMinus()).toVar();
  // Les palmiers ont des anneaux : les mêmes coups de brosse, en travers.
  const at: N = (uv() as N).add(vec2(tint.mul(5.3).fract(), tint.mul(3.1).fract())).toVar(), stroke: N = (texture(tex.paint!.bark, select(palm.greaterThan(0.5), at.yx.mul(vec2(1.6, 0.35)), at.mul(vec2(1, 0.5)))) as N).g.mul(2).toVar();
  const base: N = mix(mix(mix(ink('#80574a'), mix(ink('#94705a'), ink('#b09070'), tint), pale), ink('#b3895f'), palm), ink('#8fae4a'), cane);
  const tone: N = base.mul(mix(vec3(0.46, 0.5, 0.68), vec3(1.24, 1.16, 1), smoothstep(0.45, 1.45, stroke))).mul(limb.y.mul(0.45).add(0.6));
  const n: N = (normal as N).toVertexStage().normalize().toVar(), moss: N = smoothstep(1.5, 0, high.add(stroke.mul(0.45))).max(smoothstep(0.45, 0.8, n.y).mul(0.8)).mul(cane.oneMinus()).mul(palm.mul(-0.7).add(1));
  m.colorNode = mix(tone, vec3(0.16, 0.34, 0.09).mul(stroke.mul(0.5).add(0.6)), moss.mul(0.8)).mul(soaked.mul(-0.2).add(1));
  m.normalNode = toView(n);
  return m;
}

/** Bois mort scanné : sa forme, sous la même écorce peinte, et une mousse vive sur le dessus. */
export function paintedLog(tex: Textures, lying: boolean): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial(), 'peint'), q: N = positionGeometry, p: N = positionWorld, long: N = lying ? q.x : q.y, round: N = lying ? q.y.sub(q.z) : q.x.add(q.z);
  const stroke: N = (texture(tex.paint!.bark, vec2(round.mul(0.9), long.mul(0.42))) as N).g.mul(2).toVar(), patch: N = spread((texture(tex.noise, p.xz.mul(0.23).add(p.y.mul(0.19))) as N).r);
  const bark: N = ink('#99735a').mul(mix(vec3(0.46, 0.5, 0.68), vec3(1.24, 1.16, 1), smoothstep(0.45, 1.45, stroke)));
  m.colorNode = mix(bark, mossOf(stroke), smoothstep(0.62, 0.95, (normalWorldGeometry as N).y.mul(0.6).add(patch.mul(0.45)).add(stroke.sub(1).mul(0.2))).mul(0.92));
  return m;
}

/** Aiguilles des pins ; `rim` : 0 au tronc, 1 au pourtour. */
export function paintedPine(tex: Textures, rim: N, clump: N, normal: N, shaped: (tone: N, alpha: N, cut: N) => N): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }), 'feuille'), shot: N = (texture(tex.pine, uv()) as N).bias(-0.15).toVar();
  const tone: N = mix(ink('#14604f'), mix(ink('#5fae4c'), ink('#a4cc4a'), spread(clump)), rim.mul(rim)).mul(veined(shot.r)).toVar();
  m.colorNode = shaped(tone, shot.a, (texture(tex.pine, uv()) as N).a);
  m.normalNode = toView(normal);
  m.emissiveNode = through(tone, 0.4);
  return m;
}

/** Couleur d'un brin d'herbe : son pied sort de la teinte du sol, sa pointe prend le jour. `far` en mètres. */
export function bladeTone(soil: N, y: N, own: N, far: N, gust: N): N {
  const foot: N = soil.mul(mix(vec3(0.9), vec3(0.34, 0.55, 0.72), smoothstep(26, 3, far)));
  const c: N = mix(mix(foot, soil.mul(1.02), smoothstep(0.05, 0.72, y)), soil.mul(1.15).add(vec3(0.12, 0.15, 0.025)), smoothstep(0.45, 1, y).mul(own.mul(0.45).add(0.55)));
  return grassy(c, own, y).add(vec3(0.14, 0.17, 0.04).mul(gust).mul(y));
}

