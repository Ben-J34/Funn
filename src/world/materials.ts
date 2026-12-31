import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraPosition, cameraViewMatrix, dFdx, dFdy, float, max, mix, modelWorldMatrix, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, property, sin, smoothstep, texture, time, uniform, vec2, vec3, vec4, normalGeometry, select,
} from 'three/tsl';
import { shoreTrace } from '../ocean/shore';
import { force, hue } from './awake';
import { blown, gustAt, windForce } from './gusts';
import { dark, daylight, sunColor, sunDir } from './sky';
import { RUINS, VOLCANO } from './grande';
import { paintedGround, paintedRock, paintedShoal, paintedWood } from './painted';
import { WORLD_SIZE, layOf } from './terrain';
import { REEFS, SOILS, type Textures } from './textures';
import { ebb, lapping, seaLevel } from './tide';
import type { N } from './tsl';
import { grassy, rime, rousse } from './year';

/**
 * Projection sur trois axes : ni UV ni étirement sur les parois. À créer une fois par matériau, puis à appeler par texture.
 * À n'appeler que dans une `Fn` : un axe qui ne compte presque pas n'est pas lu du tout, et presque partout il n'en reste qu'un ou deux.
 */
export function facing(p: N, n: N): (tex: THREE.Texture, scale: number, layer?: number, slope?: (shot: N) => N) => { value: N; normal: N } {
  const w: N = n.abs().pow(6).toVar(), part: N = w.div(w.x.add(w.y).add(w.z)).sub(0.03).max(0).toVar();
  const k: N = part.div(part.x.add(part.y).add(part.z)).toVar();
  return (tex, scale, layer, slope = (shot) => shot.xy) => {
    const value: N = vec4(0).toVar(), normal: N = vec3(0).toVar();
    // Chaque projection porte un écart de normale dans son plan ; on les additionne en espace monde.
    const axis = (much: N, at: N, turn: (d: N) => N): void => void If(much.greaterThan(0), () => {
      const shot: N = (layer === undefined ? texture(tex, at.mul(scale)) : (texture(tex, at.mul(scale)) as N).depth(layer) as N).toVar();
      value.addAssign(shot.mul(much));
      normal.addAssign(turn(slope(shot).sub(0.5)).mul(much));
    });
    axis(k.x, p.zy, (d) => vec3(0, d.y, d.x));
    axis(k.y, p.xz, (d) => vec3(d.x, 0, d.y));
    axis(k.z, p.xy, (d) => vec3(d.x, d.y, 0));
    return { value, normal };
  };
}

/** Résultats d'une matière calculée d'un seul tenant (dans `colorNode`), relus ensuite par les autres entrées. */
const slots = (name: string) => ({
  normal: property('vec3', `${name}Normal`) as N, glow: property('vec3', `${name}Glow`) as N, open: property('float', `${name}Open`) as N, rough: property('float', `${name}Rough`) as N,
});
function plug(m: THREE.MeshStandardNodeMaterial, out: ReturnType<typeof slots>, tone: () => N): THREE.MeshStandardNodeMaterial {
  m.colorNode = Fn(tone)() as N;
  m.normalNode = toView(out.normal);
  m.emissiveNode = out.glow;
  m.aoNode = out.open;
  m.roughnessNode = out.rough;
  return m;
}

/** Coordonnées en mètres qui épousent un pan d'ouvrage : `v` suit la pente, `u` la croise. À plat, le plan du sol. */
export function drape(): N {
  const p: N = positionGeometry, n: N = normalGeometry, a: N = n.abs().toVar();
  const slope: N = select(a.x.greaterThan(a.z), vec2(p.z, p.y.sub(p.x.mul(n.x.sign()).mul(0.6))), vec2(p.x, p.y.sub(p.z.mul(n.z.sign()).mul(0.6))));
  return select(a.y.greaterThan(0.94), p.xz, slope);
}

/** Couleur photographiée, centrée sur 1 : à multiplier par une teinte. */
export const gain = (c: N): N => c.mul(2).pow(1.7);

export const toView = (worldNormal: N): N => (cameraViewMatrix as N).mul(vec4(worldNormal, 0)).xyz.normalize();

/**
 * Roche : une vraie paroi fracturée, lue à deux échelles (les blocs, puis les fissures), et le grain d'une vraie roche à lichens.
 * Les photos portent la forme ; le bruit ne fait que varier la teinte d'un pan à l'autre.
 * `cliff` : la roche du sol, vue en plus grand que celle des blocs.
 */
function rockLayers(tex: Textures, cliff = false) {
  const p: N = (positionWorld as N).toVar(), n: N = (normalWorldGeometry as N).toVar(), shoot = facing(p, n);
  const { falaise, roche } = tex.photo, wide = cliff ? 0.15 : 0.23;
  const wall = shoot(falaise.d, wide), tone: N = shoot(falaise.c, wide).value.rgb;
  // À un pas de la pierre, son grain : sans lui, la photo s'étale et la paroi paraît floue.
  const close: N = smoothstep(11, 2, p.distance(cameraPosition)).toVar(), grain: N = float(0).toVar(), dents: N = vec3(0).toVar();
  If(close.greaterThan(0), () => {
    const pores = shoot(roche.d, cliff ? 2.3 : 2.6);
    grain.assign(pores.value.b.sub(0.5).mul(close));
    dents.assign(pores.normal.mul(close));
  });
  const far = tex.rich ? shoot(falaise.d, cliff ? 0.037 : 0.07) : null;
  const shot: N = shoot(roche.c, cliff ? 0.47 : 0.62).value.rgb.toVar(), fine = shoot(roche.d, cliff ? 0.47 : 0.62), grit: N = fine.value.b;
  const relief: N = wall.value.b.mul(far ? 0.5 : 0.66).add(grit.mul(far ? 0.24 : 0.34)).add(far ? far.value.b.mul(0.26) : 0).toVar();
  const stain: N = texture(tex.noise, p.xz.mul(0.021).add(p.y.mul(0.03))).r;
  // Lits de couleur dans la falaise, ondulés comme les strates du relief.
  const bed: N = texture(tex.noise, vec2(p.x.add(p.z).mul(0.006), p.y.mul(0.11).add(stain.mul(0.25)))).r;
  const albedo: N = mix(vec3(0.15, 0.147, 0.142), vec3(0.245, 0.225, 0.195), smoothstep(0.35, 0.65, bed))
    .mul(stain.mul(0.6).add(0.7)).mul(gain(tone)).mul(gain(shot).mul(0.7).add(0.3)).mul(grain.mul(1.5).add(1).clamp(0.45, 1.6)).toVar();
  // Le fond des fissures ne voit presque plus le ciel.
  const cavity: N = smoothstep(0.2, 0.56, relief).mul(0.78).add(0.22).toVar();
  const bump: N = wall.normal.mul(2.7).add(fine.normal.mul(2.3)).add(far ? far.normal.mul(1.1) : 0).add(dents.mul(1.8)).toVar();
  return { albedo, relief, cavity, bump, n, p };
}

/** Sol trempé par la pluie, 0 à 1. */
export const soaked: N = uniform(0);
/** Lumière qui filtre sous la jungle : verte le jour, un reste de bleu la nuit pour s'y retrouver. */
export const filtered: N = vec3(0.17, 0.2, 0.09).mul(daylight).add(vec3(0.07, 0.1, 0.13));

/** Lumière qui traverse une feuille quand on regarde vers le soleil ; `tip` : finesse, 0 à 1. */
export function throughLight(tone: N, tip: N): N {
  const toward: N = (cameraPosition as N).sub(positionWorld).normalize().negate().dot(sunDir).max(0);
  return tone.mul(sunColor).mul(toward.pow(3).mul(0.9).add(0.06)).mul(tip);
}

/**
 * Relief d'une feuille photographiée (`tools/feuillage.py`), posé sur la normale `n` de sa lame. Le sens de la lame se lit dans l'image
 * qu'elle porte : aucun attribut de plus. `under` : 1 si on la regarde par-dessous ; `facing` : 0 si on la voit de biais.
 */
export function carved(n: N, relief: N, at: N, strength: N): { normal: N; open: N; under: N; facing: N } {
  const p: N = positionWorld, px: N = dFdx(p).toVar(), py: N = dFdy(p).toVar(), ax: N = dFdx(at).toVar(), ay: N = dFdy(at).toVar();
  const turn: N = ax.x.mul(ay.y).sub(ay.x.mul(ax.y)).sign();
  const across: N = px.mul(ay.y).sub(py.mul(ax.y)).mul(turn).add(vec3(1e-9, 0, 0)).normalize(), along: N = py.mul(ax.x).sub(px.mul(ay.x)).mul(turn).add(vec3(0, 1e-9, 0)).normalize();
  const slope: N = relief.xy.mul(2).sub(1).mul(strength), face: N = across.cross(along).toVar();
  // La face du dessus est celle que montre la normale de la lame.
  const up: N = face.mul(face.dot(n).sign()), look: N = (cameraPosition as N).sub(p).normalize();
  const normal: N = n.add(across.mul(slope.x)).add(along.mul(slope.y)).normalize().toVar();
  return { normal, open: relief.z, facing: smoothstep(0.2, 0.7, look.dot(normal)).mul(smoothstep(0.1, 0.45, look.dot(up).abs())), under: smoothstep(0.12, -0.12, look.dot(up)) };
}

/** Réseau de lumière dansant au fond de l'eau : deux dentelles qui se croisent, effacées avec la profondeur. */
function caustics(p: N, tex: Textures): N {
  const y: N = p.y.add(ebb), drift: N = time.mul(0.018), lace = (at: N): N => texture(tex.noise, at).g;
  const net: N = lace(p.xz.mul(0.16).add(vec2(drift, drift.mul(0.6)))).sub(lace(p.zx.mul(0.13).sub(vec2(drift.mul(0.7), drift)))).abs();
  return smoothstep(0.17, 0, net).pow(2.4).mul(smoothstep(-0.02, -0.3, y)).mul(smoothstep(-4.5, -0.6, y)).mul(daylight);
}

/** Les mêmes, calculées seulement sous l'eau. */
export const submerged = (p: N, tex: Textures): N => Fn(() => {
  const out: N = float(0).toVar();
  If(p.y.lessThan(1).and(p.y.greaterThan(-6)), () => void out.assign(caustics(p, tex)));
  return out;
})() as N;

/** Trace de la dernière vague sur le sable, calculée au bord de l'eau seulement : `film` luit, `foam` est blanche. `calm` : eau abritée. */
export function washed(p: N, tex: Textures, calm: N): { film: N; foam: N } {
  const film: N = float(0).toVar(), foam: N = float(0).toVar(), above: N = p.y.sub(seaLevel(p.xz, calm)).toVar();
  If(above.greaterThan(-0.12).and(above.lessThan(0.34)), () => {
    const t = shoreTrace(tex, p.xz, above, lapping(p.xz, calm));
    film.assign(t.film);
    foam.assign(t.foam);
  });
  return { film, foam };
}

/** Noircit et lustre ce que la mer mouille ; renvoie 1 au ras de l'eau, 0 au sec. */
export const wetness = (p: N, tex: Textures, top: number): N =>
  float(1).sub(smoothstep(top * 0.35, top, p.y.sub(texture(tex.noise, p.xz.mul(0.06)).r.sub(0.5).mul(0.7))));

/** Ce qui luit dans le sol d'une île éveillée : veines dans la roche, braise sous la cendre, mousse autour du cercle. */
export const stirred = (p: N, tex: Textures, bare: N, volcanic: N): N => Fn(() => {
  const out: N = vec3(0).toVar(), most: N = force.durete.max(force.inflammabilite).max(force.vivant);
  // De jour, ou sur une île endormie, rien n'est calculé.
  If(dark.mul(most).greaterThan(0.005), () => void out.assign(embers(p, tex, bare, volcanic)));
  return out;
})() as N;
function embers(p: N, tex: Textures, bare: N, volcanic: N): N {
  const at = (k: number, shift = 0): N => (texture(tex.noise, p.xz.mul(k).add(p.y.mul(k * 0.8)).add(shift)) as N).r;
  const thin = (v: N, wide: number): N => smoothstep(wide, 0, v.sub(0.5).abs());
  // Un filon de quartz : pâle, haché, qui ne se devine que la nuit et de près.
  const near: N = smoothstep(60, 12, p.distance(cameraPosition)), broken: N = smoothstep(0.5, 0.62, (texture(tex.noise, p.xz.mul(0.7).add(p.y.mul(0.9))) as N).g);
  const net: N = thin(at(0.31), 0.016).mul(smoothstep(0.5, 0.62, at(0.09, 0.4))).mul(broken).mul(bare).mul(near).mul(volcanic.oneMinus()).mul(force.durete);
  const quartz: N = mix(vec3(0.5, 0.55, 0.6), hue, 0.45).mul(net).mul(dark.mul(0.6));
  const high: N = smoothstep(44, 10, p.xz.distance(vec2(VOLCANO.x, VOLCANO.z)).add(at(0.05, 0.2).sub(0.5).mul(40)));
  // Un cœur vif dans une bordure sombre : des braises sous une croûte, pas un trait.
  const v: N = at(0.13, 0.7).sub(0.5).abs(), crack: N = smoothstep(0.03, 0, v).mul(0.25).add(smoothstep(0.011, 0, v)).mul(smoothstep(0.35, 0.75, (texture(tex.noise, p.xz.mul(0.9).add(p.y)) as N).g)).mul(high);
  const lava: N = vec3(1.3, 0.24, 0.03).mul(crack).mul(sin(time.mul(0.6).add(p.x.mul(0.2))).mul(0.2).add(0.8)).mul(force.inflammabilite).mul(dark);
  const reach: N = force.vivant.mul(190).add(1), patch: N = smoothstep(0.5, 0.8, at(0.16, 0.1)).mul(smoothstep(0.45, 0.8, (texture(tex.noise, p.xz.mul(2.1)) as N).g));
  return quartz.add(lava).add(hue.mul(patch).mul(bare.oneMinus()).mul(smoothstep(reach, reach.mul(0.4), p.xz.distance(vec2(RUINS.x, RUINS.z)))).mul(smoothstep(1.2, 2.2, p.y)).mul(dark).mul(force.vivant).mul(0.12));
}

/** Autour du volcan, tout vire au noir et à la rouille ; null là où il n'y en a pas. */
export function ashen(p: N, tex: Textures): { much: N; tone: N } | null {
  const { ash } = layOf();
  if (!ash) return null;
  const patch: N = (texture(tex.noise, p.xz.mul(0.019).add(p.y.mul(0.012))) as N).r, away: N = p.xz.distance(vec2(ash.x, ash.z));
  // Scories rouges par plaques, vers le cratère surtout.
  const rust: N = smoothstep(0.52, 0.66, patch).mul(smoothstep(ash.to + 10, ash.to * 0.4, away));
  return { much: smoothstep(ash.from, ash.to, away.add(patch.sub(0.5).mul(34))).toVar(), tone: mix(vec3(0.3, 0.29, 0.31), vec3(0.62, 0.3, 0.2), rust) };
}

export function rockMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  if (tex.paint) return paintedRock(tex);
  const out = slots('roche');
  return plug(new THREE.MeshStandardNodeMaterial({ metalness: 0 }), out, () => {
    const { albedo: bare, bump, cavity, n, p } = rockLayers(tex), ash = ashen(p, tex);
    const albedo: N = (ash ? bare.mul(mix(vec3(1), ash.tone, ash.much)) : bare).toVar();
    const wet: N = max(wetness(p, tex, 1.05), soaked.mul(0.75)).toVar();
    // Mousse sur les faces tournées vers le ciel, hors de portée des embruns ; sous la jungle, elle gagne les flancs.
    const shade: N = (texture(tex.height, p.xz.div(WORLD_SIZE).add(0.5)) as N).level(0).a.toVar();
    const moss: N = smoothstep(0.55, 0.9, n.y.add(texture(tex.noise, p.xz.mul(0.17).add(p.y.mul(0.13))).g.sub(0.5).mul(shade.mul(0.7).add(1))).add(shade.mul(0.3))).mul(smoothstep(2.2, 4.5, p.y)).mul(ash ? float(1).sub(ash.much.mul(0.85)) : 1);
    out.glow.assign(albedo.mul(mix(vec3(0.115, 0.1, 0.075).mul(daylight), filtered.mul(0.7), shade)).mul(cavity));
    out.open.assign(cavity);
    out.rough.assign(mix(float(0.95), float(0.34), wet));
    out.normal.assign(n.add(bump).normalize());
    return mix(mix(albedo, vec3(0.075, 0.095, 0.035), moss.mul(shade.mul(0.2).add(0.6))), albedo.mul(0.42), wet).mul(cavity.mul(0.6).add(0.4)).mul(mix(vec3(1), vec3(0.7, 0.63, 0.5), shade)).mul(submerged(p, tex).add(1));
  });
}

/**
 * Bruit superposé du sol, à trois échelles : la trentaine de mètres, les cinq mètres, le demi-mètre. Chacune croise deux lectures
 * tournées, de tailles sans rapport simple : ensemble, elles ne se répètent pas sur l'île. Valeurs autour de 0, à peu près de -1 à 1.
 */
function strata(tex: Textures, p: N): { wide: N; mid: N; near: N } {
  const at: N = p.xz.add(p.y.mul(vec2(0.37, 0.53))).toVar(), turned: N = vec2(at.x.mul(0.62).add(at.y.mul(0.785)), at.y.mul(0.62).sub(at.x.mul(0.785))).toVar();
  const read = (uv: N, k: number, shift: number): N => (texture(tex.noise, uv.mul(k).add(shift)) as N).r.sub(0.5);
  return {
    wide: read(at, 0.0083, 0.13).mul(0.6).add(read(turned, 0.0137, 0.41)).mul(2.6).toVar(),
    mid: read(at, 0.0531, 0.27).mul(0.8).add(read(turned, 0.0817, 0.63)).mul(2.3).toVar(),
    near: (tex.rich ? read(at, 0.47, 0.09).mul(0.8).add(read(turned, 0.713, 0.55)) : read(turned, 0.53, 0.55).mul(1.6)).mul(2.1).toVar(),
  };
}

/** Pente (x, z) d'une hauteur en mètres posée sur le sol, déduite de ses variations à l'écran : aucune lecture de plus. */
function slopeOf(height: N, p: N): N {
  const a: N = (dFdx(p) as N).xz, b: N = (dFdy(p) as N).xz, area: N = a.x.mul(b.y).sub(a.y.mul(b.x)), ha: N = dFdx(height), hb: N = dFdy(height);
  const g: N = vec2(ha.mul(b.y).sub(hb.mul(a.y)), hb.mul(a.x).sub(ha.mul(b.x))).mul(area.sign()).div(area.abs().max(1e-7));
  return g.clamp(-0.3, 0.3);
}

/**
 * Teinte de la prairie en un point : la même pour le sol et pour les touffes qui y poussent (`herbs.ts`), sans quoi chaque touffe
 * se découpe. Vert olive ici, blond là, par grandes nappes.
 */
export const prairie = (tex: Textures, xz: N, level?: number): N => {
  const read = (k: number, shift: number): N => { const t = texture(tex.noise, xz.mul(k).add(shift)) as N; return (level === undefined ? t : t.level(level)).r; };
  const wide: N = read(0.0171, 0.2).mul(0.62).add(read(0.061, 0.7).mul(0.38));
  return mix(vec3(0.066, 0.083, 0.024), vec3(0.148, 0.132, 0.05), smoothstep(0.34, 0.68, wide));
};

/**
 * Le sol. Chaque point n'est fait que d'une ou deux matières : roche, sable, prairie et sous-bois ne sont lus que là où ils se voient.
 * Leur poids est nul au bord de chaque branche : aucune couture.
 */
export function terrainMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  if (tex.paint) return paintedGround(tex);
  const out = slots('sol');
  return plug(new THREE.MeshStandardNodeMaterial({ metalness: 0 }), out, () => {
    const p: N = (positionWorld as N).toVar(), n: N = (normalWorldGeometry as N).toVar(), ash = ashen(p, tex);
    // Le bruit superposé décide aussi de tout ce qui va par plaques : une tache lue une seule fois reviendrait tous les vingt mètres.
    const { wide, mid, near } = strata(tex, p), blotch: N = mid.mul(0.24).add(wide.mul(0.12)).add(0.5).clamp(0, 1).toVar();
    const far: N = smoothstep(9, 45, p.distance(cameraPosition)).toVar();
    /** Herbe, ombre au pied des rochers et jungle, relevées à l'échelle de l'île. */
    const plan: N = (texture(tex.height, p.xz.div(WORLD_SIZE).add(0.5)) as N).level(0).toVar();
    const blade: N = texture(tex.noise, p.xz.mul(1.7)).g.toVar(), speck: N = texture(tex.noise, p.xz.mul(5.3)).g.toVar();
    const turned: N = vec2(p.x.mul(0.93).add(p.z.mul(0.36)), p.z.mul(0.93).sub(p.x.mul(0.36))).toVar();
    const soil = (name: (typeof SOILS)[number], at: N): N => (texture(tex.soil, at) as N).depth(SOILS.indexOf(name)).rgb, reef = (name: (typeof REEFS)[number], at: N): N => (texture(tex.reef, at) as N).depth(REEFS.indexOf(name));
    // Sur trois axes : l'herbe et la mousse montent les talus sans s'étirer.
    const sod: N = gain(facing(p, n)(tex.soil, 0.55, SOILS.indexOf('herbe')).value.rgb).toVar();
    const trace = washed(p, tex, plan.g.negate().clamp(0, 1));
    const wet: N = max(wetness(p, tex, 0.75), soaked.mul(0.6).mul(blotch.mul(0.5).add(0.6))).toVar();
    const velvet: N = mix(vec3(0.03, 0.044, 0.012), vec3(0.082, 0.11, 0.03), blade).mul(sod).toVar();

    // --- Roche : dès que le sol penche. Son relief fin décide où le sable s'accumule : transitions nettes, pas de fondu mou.
    const cliff: N = vec3(0).toVar(), steep: N = float(1).toVar(), hollow: N = float(1).toVar(), crags: N = vec3(0).toVar(), runs: N = float(0).toVar();
    If(n.y.lessThan(0.97), () => {
      const { albedo: bare, relief, cavity, bump } = rockLayers(tex, true);
      const albedo: N = ash ? bare.mul(mix(vec3(1), ash.tone, ash.much)) : bare;
      steep.assign(smoothstep(0.8, 0.9, n.y.sub(relief.sub(0.5).mul(0.3).mul(smoothstep(0.97, 0.93, n.y))).sub(smoothstep(3, 7, p.y).mul(0.06))));
      hollow.assign(mix(cavity, float(1), steep));
      crags.assign(bump);
      // La mousse gagne les replats et les creux de la falaise ; l'eau y laisse des coulures sombres.
      const moss: N = smoothstep(0.42, 0.74, n.y.add(texture(tex.noise, p.xz.mul(0.17).add(p.y.mul(0.11))).g.sub(0.5).mul(0.9)).sub(relief.sub(0.4).mul(0.5)).add(plan.a.mul(0.12))).mul(smoothstep(2.4, 5, p.y)).mul(ash ? float(1).sub(ash.much.mul(0.8)) : 1);
      runs.assign(smoothstep(0.5, 0.66, texture(tex.noise, vec2(p.x.add(p.z).mul(0.11), p.y.mul(0.012))).r).mul(smoothstep(0.75, 0.45, n.y)).mul(smoothstep(2, 4, p.y)));
      // Par petits coussins : elle laisse voir le grain et les fissures.
      const cushion: N = moss.mul(smoothstep(0.3, 0.62, speck.mul(0.5).add(blade.mul(0.5)))).mul(0.8);
      cliff.assign(mix(albedo.mul(runs.mul(-0.5).add(1)), velvet.mul(0.95), cushion).mul(cavity.mul(0.6).add(0.4)));
    });

    // --- Part de chacun.
    const high: N = smoothstep(1.9, 3.4, p.y.add(blotch.sub(0.5).mul(3)).add(blade.sub(0.5).mul(1.4))).toVar(), green: N = high.mul(steep).toVar();
    const deep: N = smoothstep(0.2, 0.7, plan.a.add(blade.sub(0.5).mul(0.5))).toVar();
    const strewn: N = turned.mul(0.36).toVar(), gritty: N = p.xz.mul(0.31).toVar();
    const torn: N = blade.sub(0.5).mul(0.22).toVar(), bed: N = float(0).toVar(), stony: N = float(0).toVar();
    // Couleur du sol, et ses petits reliefs (pentes en x et z).
    const ground: N = vec3(0).toVar(), dents: N = vec2(0).toVar(), grain: N = float(0.5).toVar(), floor: N = vec3(0).toVar();

    // --- Tout ce qui est au jour : sable, puis prairie.
    If(deep.lessThan(1).and(steep.greaterThan(0)), () => {
      const broad: N = wide.mul(-0.1).add(texture(tex.noise, p.xz.mul(0.037).add(0.15)).r);
      bed.assign(smoothstep(0.44, 0.56, broad.add(torn)).mul(0.85));
      const fallen: N = soil('litiere', strewn).pow(2.2).mul(mix(vec3(0.6, 0.7, 0.62), vec3(0.8, 0.66, 0.48), rousse)).toVar();
      /** Sous l'herbe serrée, la teinte même de l'herbe : elle en sort au lieu d'y être posée. */
      const under: N = grassy(prairie(tex, p.xz).mul(sod.mul(0.6).add(0.4)).mul(blade.mul(0.5).add(0.72)), blade, float(0)).toVar();
      If(high.lessThan(1), () => {
        // Sable : rides à l'échelle du pas, grain à l'échelle du doigt. Un second motif, tourné, casse la répétition.
        const which: N = smoothstep(0.42, 0.58, texture(tex.noise, p.xz.mul(0.031).add(0.6)).r).toVar();
        const ride: N = mix(texture(tex.sand, p.xz.mul(0.31)), texture(tex.sand, turned.mul(0.19).add(0.37)), which).toVar();
        const at: N = p.xz.mul(0.4), shotA: N = soil('sable', at), shot: N = gain(tex.rich ? mix(shotA, soil('sable', turned.mul(0.27).add(0.21)), which) : shotA).toVar();
        const fine: N = reef('sable', at).toVar();
        // Le lagon a son sable à lui : du corail broyé, presque blanc ; la mangrove, une vase sombre.
        const shore: N = mix(vec3(0.24, 0.205, 0.16), vec3(0.4, 0.345, 0.27), blotch);
        const sand: N = mix(mix(shore, vec3(0.56, 0.52, 0.44).mul(blotch.mul(0.35).add(0.82)), coral(p)), vec3(0.17, 0.135, 0.09), mud(p, blotch))
          .mul(smoothstep(0.2, 0.75, ride.a).mul(0.24).add(0.86))
          .mul(shot)
          // Laisses de mer : débris sombres déposés en lignes par les marées.
          .mul(float(1).sub(smoothstep(0.62, 0.74, texture(tex.noise, vec2(p.x.mul(0.09), p.y.mul(1.7))).g).mul(smoothstep(2.4, 1, p.y)).mul(0.13)));
        // Sous les premières touffes, un sol brun de racines et de brins morts, au bord rongé par le bruit, qui verdit avec l'herbe.
        const turf: N = smoothstep(-0.02, 0.42, plan.g.add(blade.sub(0.5).mul(0.5)).add(speck.sub(0.5).mul(0.25))).toVar();
        const litter: N = mix(mix(vec3(0.085, 0.07, 0.036), vec3(0.2, 0.17, 0.085), speck.mul(0.5).add(blade.mul(0.5))).mul(sod), under, turf.mul(0.7));
        ground.assign(mix(sand, mix(litter, fallen, bed.mul(0.45)), turf.mul(0.85)));
        // Les rides ne marquent que par endroits ; ailleurs le sable est lisse, piétiné par la mer.
        const ripples: N = smoothstep(0.38, 0.66, texture(tex.noise, p.xz.mul(0.052).add(0.2)).r).mul(0.42).add(0.1);
        dents.assign(ride.xy.sub(0.5).mul(ripples).add(fine.xy.sub(0.5).mul(float(1.3).mul(float(1).sub(far.mul(0.7))))).mul(green.oneMinus()));
        grain.assign(fine.b);
      });
      If(high.greaterThan(0), () => {
        // Entre les touffes : brindilles, feuilles sèches et mousse, telles que photographiées, et des plaques de cailloux.
        stony.assign(smoothstep(0.6, 0.68, texture(tex.noise, p.xz.mul(0.029).add(0.7)).r.add(torn)));
        const lawn: N = mix(under, fallen, bed.mul(smoothstep(0.2, 0.8, plan.g).mul(-0.55).add(1))).toVar();
        If(stony.greaterThan(0), () => void lawn.assign(mix(lawn, gain(soil('cailloutis', gritty)).mul(mix(vec3(0.12, 0.105, 0.085), vec3(0.3, 0.265, 0.21), blotch)), stony)));
        // Près du volcan, le sol nu est une cendre noire où l'herbe reprend par touffes.
        ground.assign(mix(ground, lawn, high));
      });
      if (ash) ground.assign(mix(ground, mix(vec3(0.05, 0.047, 0.048), vec3(0.115, 0.1, 0.095), blade).mul(gain(soil('sable', p.xz.mul(0.4))).r).mul(ash.tone.mul(2.4)), ash.much.mul(float(1).sub(smoothstep(0.35, 0.8, plan.g).mul(0.75)))));
    });

    // --- Sous la jungle : un tapis de petites feuilles brunes, l'humus noir dessous, et la mousse par plaques.
    If(deep.greaterThan(0), () => {
      // Une photo à plat ferait un tapis peint : les feuilles du dessus se décalent selon d'où on les regarde, les creux s'enfoncent dans l'ombre.
      const spin = (v: N): N => vec2(v.x.mul(0.93).add(v.y.mul(0.36)), v.y.mul(0.93).sub(v.x.mul(0.36))), FINE = 0.78;
      const from: N = cameraPosition.sub(p).normalize().toVar(), slide: N = spin(from.xz.div(from.y.abs().max(0.4))).mul(FINE * 0.034).mul(smoothstep(11, 4, p.distance(cameraPosition))).toVar();
      const flat: N = turned.mul(FINE).toVar(), rough: N = reef('humus', flat).b, at: N = flat.add(slide.mul(rough.sub(0.6))).toVar();
      if (tex.rich) at.assign(flat.add(slide.mul(reef('humus', at).b.add(rough).mul(0.5).sub(0.6))));
      const lay: N = reef('humus', at).toVar(), leaves: N = gain(soil('humus', at)).toVar();
      // Par endroits le tapis s'amincit : la terre noire paraît entre les feuilles, jamais selon un bord flou.
      const worn: N = smoothstep(0.4, 0.66, (texture(tex.noise, p.xz.mul(0.19).add(0.52)) as N).r.mul(0.75).add(blade.mul(0.25))).mul(0.78).sub(0.2);
      const cover: N = smoothstep(worn.sub(0.07), worn.add(0.07), lay.b).toVar(), earth: N = mix(vec3(0.03, 0.022, 0.016), vec3(0.075, 0.053, 0.036), speck).mul(blade.mul(0.6).add(0.7));
      const brown: N = mix(vec3(0.105, 0.07, 0.042), vec3(0.235, 0.15, 0.083), blotch.mul(0.6).add(speck.mul(0.4))).mul(leaves);
      // La mousse pousse dans les creux ; les feuilles du dessus en sortent.
      const damp: N = smoothstep(0.53, 0.68, texture(tex.noise, p.xz.mul(0.085).add(0.3)).r.add(speck.sub(0.5).mul(0.3)).sub(lay.b.sub(0.45).mul(0.3)));
      floor.assign(mix(mix(earth, brown, cover), velvet, damp.mul(0.85)).mul(mix(smoothstep(0.08, 0.62, lay.b).mul(0.72).add(0.42), float(1), far)));
      ground.assign(mix(ground, floor, deep));
      const lean: N = lay.xy.sub(0.5).mul(deep).mul(damp.mul(-0.5).add(1)).mul(2.7);
      dents.addAssign(vec2(lean.x.mul(0.93).sub(lean.y.mul(0.36)), lean.x.mul(0.36).add(lean.y.mul(0.93))));
    });
    // Le relief des débris et des cailloux n'est lu qu'en qualité PC.
    if (tex.rich) If(green.mul(deep.oneMinus()).greaterThan(0), () => void dents.addAssign(mix(reef('litiere', strewn).xy.sub(0.5).mul(bed), reef('cailloutis', gritty).xy.sub(0.5), stony).mul(green).mul(deep.oneMinus()).mul(2.1)));

    const dry: N = mix(cliff, rime(ground, blade.mul(0.5).add(blotch.mul(0.5)), green.max(plan.g.mul(0.6)).mul(float(1).sub(deep.mul(0.7)))), steep).mul(float(1).sub(plan.b.mul(0.42)));
    // D'une plaque à l'autre, le sol tire vers l'ocre ou vers le gris-vert, s'éclaircit ou fonce. La roche nue bouge deux fois moins.
    const warm: N = wide.mul(0.6).add(mid.mul(0.4)).mul(0.5).add(0.5).clamp(0, 1), close: N = near.mul(float(1).sub(far.mul(0.6))).toVar();
    const hueShift: N = mix(vec3(0.9, 1, 1.06), vec3(1.1, 1, 0.88), warm), light: N = wide.mul(0.13).add(mid.mul(0.12)).add(close.mul(0.09)).add(1);
    const varied: N = dry.mul(mix(vec3(1), hueShift.mul(light), steep.mul(0.5).add(0.5)));
    const softBump: N = vec3(dents.x, 0, dents.y).mul(float(1).sub(wet.mul(0.85))).mul(float(1).sub(far.mul(0.45)));
    // De légers creux et bosses aux trois échelles, que la lumière rasante révèle.
    const heave: N = slopeOf(wide.mul(0.22).add(mid.mul(0.05)).add(close.mul(0.007)), p), swell: N = vec3(heave.x.negate(), 0, heave.y.negate()).mul(float(1).sub(wet.mul(0.5)));
    out.normal.assign(n.add(mix(crags, softBump.add(swell), steep)).normalize());
    // Le jour filtré par les feuilles : l'ombre de la jungle est verte, pas noire.
    const shade: N = floor.mul(deep).mul(filtered).mul(steep.mul(0.5).add(0.5));
    out.glow.assign(ash ? shade.add(stirred(p, tex, steep.oneMinus(), ash.much)) : shade);
    out.open.assign(hollow.mul(float(1).sub(plan.b.mul(0.6))));
    // Les creux restent mats, les grains lavés accrochent un peu la lumière.
    out.rough.assign(mix(float(0.99).sub(grain.mul(0.13)), float(0.17), wet.max(runs.mul(float(1).sub(steep)).mul(0.42).mul(float(1).sub(deep))).mul(mix(float(0.8), float(1), steep)).mul(float(1).sub(deep.mul(0.45)))).sub(trace.film.mul(0.09)).add(trace.foam.mul(0.7)));
    return mix(varied.mul(mix(float(1), float(0.4), wet)).mul(trace.film.mul(-0.22).add(1)), vec3(0.62, 0.64, 0.66), trace.foam.mul(0.8)).mul(submerged(p, tex).mul(float(1.15).sub(mud(p, blotch))).add(1));
  });
}
/** Le sable de corail et la vase, là où il y en a. */
const coral = (p: N): N => {
  const { coral: c } = layOf();
  return c ? smoothstep(2, 1.25, p.xz.sub(vec2(c.x, c.z)).div(vec2(c.wide, c.deep)).length()) : float(0);
};
const mud = (p: N, blotch: N): N => {
  const { mud: m } = layOf();
  return m ? smoothstep(m.radius + 3, m.radius - 8, p.xz.distance(vec2(m.x, m.z)).add(blotch.sub(0.5).mul(16))) : float(0);
};

/** Sable que la mer vient de quitter, pour les bosses qui s'y dressent. */
export function wetSand(tex: Textures): THREE.MeshStandardNodeMaterial {
  if (tex.paint) return paintedShoal(tex);
  const p: N = positionWorld, m = new THREE.MeshStandardNodeMaterial({ roughness: 0.42 });
  const shot: N = gain((texture(tex.soil, p.xz.mul(0.4)) as N).depth(SOILS.indexOf('sable')).rgb), blotch: N = (texture(tex.noise, p.xz.mul(0.045)) as N).r;
  const shore: N = mix(vec3(0.24, 0.205, 0.16), vec3(0.4, 0.345, 0.27), blotch);
  m.colorNode = (layOf().coral ? vec3(0.5, 0.46, 0.38) as N : shore).mul(shot).mul(0.44);
  return m;
}

/** Bois flotté et bordés d'épave : fibres le long de l'axe v des UV. */
export function woodMaterial(tex: Textures, tint: THREE.ColorRepresentation, wet = 0): THREE.MeshStandardNodeMaterial {
  if (tex.paint) return paintedWood(tex, tint);
  const at: N = attribute('uv', 'vec2').yx;
  const grain: N = texture(tex.noise, at.mul(vec2(0.25, 1))).a.mul(0.65).add(texture(tex.noise, at.mul(vec2(0.7, 3.1))).a.mul(0.35));
  // Fentes de séchage, plus rares et plus noires que la fibre.
  const split: N = smoothstep(0.3, 0.4, texture(tex.noise, at.mul(vec2(0.11, 1.7)).add(0.4)).a);
  const age: N = texture(tex.noise, at.mul(0.6)).r;
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const c = new THREE.Color(tint);
  m.colorNode = vec3(c.r, c.g, c.b).mul(smoothstep(0.25, 0.75, grain).mul(1.2).add(0.45)).mul(split.mul(0.6).add(0.4)).mul(mix(vec3(0.85, 0.95, 1.05), vec3(1.15, 1, 0.84), age));
  m.roughnessNode = mix(float(0.9), float(0.45), wet).sub(grain.mul(0.1));
  return m;
}

/** Souffle sur une plante posée en `at` : la rafale traverse le champ au lieu de le secouer d'un bloc. */
export function windSway(lever: N, amount: number, phase: N, at: N): N {
  const gust: N = gustAt(at), flutter: N = sin(time.mul(3.1).add(phase.mul(7))).mul(gust.mul(0.36));
  return blown(gust.add(flutter.mul(windForce)).mul(amount).mul(windForce).mul(lever));
}

/**
 * Déplacement de vent commun à l'herbe, aux feuilles et aux lianes.
 * `weight` : 0 au pied, 1 au bout. `phase` : décalage propre à chaque plante.
 */
export function sway(weight: N, amount: number, phase: N): N {
  const p: N = positionGeometry;
  // La place du point, et non celle de l'objet : les choses réunies en un seul dessin (`herd.ts`) n'en ont qu'une.
  const gust: N = gustAt((modelWorldMatrix as N).mul(vec4(positionLocal, 1)).xyz.add(phase)).toVar();
  const flutter: N = sin(time.mul(3.1).add(phase.mul(7)).add(p.x.mul(1.7)).add(p.z.mul(1.3)));
  return positionLocal.add(blown(gust.add(flutter.mul(0.25).mul(windForce)).mul(amount).mul(windForce).mul(max(weight, 0))));
}
