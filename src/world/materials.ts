import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraViewMatrix, float, max, mix, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { WORLD_SIZE } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Projection sur trois axes : ni UV ni étirement sur les parois. */
function triplanar(tex: THREE.Texture, p: N, n: N, scale: number): { value: N; normal: N } {
  const w: N = n.abs().pow(4).toVar();
  const k: N = w.div(w.x.add(w.y).add(w.z)).toVar();
  const x: N = texture(tex, p.zy.mul(scale)), y: N = texture(tex, p.xz.mul(scale)), z: N = texture(tex, p.xy.mul(scale));
  // Chaque projection porte un écart de normale dans son plan ; on les additionne en espace monde.
  const dx: N = x.xy.sub(0.5), dy: N = y.xy.sub(0.5), dz: N = z.xy.sub(0.5);
  const bump: N = vec3(0, dx.y, dx.x).mul(k.x).add(vec3(dy.x, 0, dy.y).mul(k.y)).add(vec3(dz.x, dz.y, 0).mul(k.z));
  return { value: x.mul(k.x).add(y.mul(k.y)).add(z.mul(k.z)), normal: bump };
}

export const toView = (worldNormal: N): N => (cameraViewMatrix as N).mul(vec4(worldNormal, 0)).xyz.normalize();

function rockLayers(tex: Textures) {
  const p: N = positionWorld, n: N = normalWorldGeometry;
  const big = triplanar(tex.rock, p, n, 0.13);
  const fine = triplanar(tex.rock, p, n, 0.71);
  const relief: N = big.value.a.mul(0.6).add(fine.value.a.mul(0.4)).toVar();
  const stain: N = texture(tex.noise, p.xz.mul(0.021).add(p.y.mul(0.03))).r;
  // Lits de couleur dans la falaise, ondulés comme les strates du relief.
  const bed: N = texture(tex.noise, vec2(p.x.add(p.z).mul(0.006), p.y.mul(0.11).add(stain.mul(0.25)))).r;
  const albedo: N = mix(vec3(0.05, 0.049, 0.05), vec3(0.235, 0.215, 0.195), smoothstep(0.24, 0.68, relief))
    .mul(mix(vec3(0.72, 0.78, 0.88), vec3(1.18, 1.0, 0.8), smoothstep(0.35, 0.65, bed)))
    .mul(stain.mul(0.5).add(0.75));
  // Lichen clair, par plaques.
  const lichen: N = smoothstep(0.6, 0.72, texture(tex.noise, p.xz.add(p.y).mul(0.23)).g).mul(smoothstep(0.45, 0.6, relief));
  const cavity: N = smoothstep(0.14, 0.56, relief).mul(0.82).add(0.18).toVar();
  return {
    albedo: mix(albedo, vec3(0.27, 0.27, 0.215), lichen.mul(0.4)), relief, cavity,
    bump: big.normal.mul(1.9).add(fine.normal.mul(1.2)), n, p,
  };
}

/** Sol trempé par la pluie, 0 à 1. */
export const soaked: N = uniform(0);
/** Le vent forcit avec la dépression. */
export const windForce: N = uniform(1);

/** Noircit et lustre ce que la mer mouille ; renvoie 1 au ras de l'eau, 0 au sec. */
const wetness = (p: N, tex: Textures, top: number): N =>
  float(1).sub(smoothstep(top * 0.35, top, p.y.sub(texture(tex.noise, p.xz.mul(0.06)).r.sub(0.5).mul(0.7))));

export function rockMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const { albedo, bump, cavity, n, p } = rockLayers(tex);
  const wet: N = max(wetness(p, tex, 1.05), soaked.mul(0.75));
  // Mousse sur les faces tournées vers le ciel, hors de portée des embruns.
  const moss = smoothstep(0.55, 0.9, n.y.add(texture(tex.noise, p.xz.mul(0.17)).g.sub(0.5))).mul(smoothstep(2.2, 4.5, p.y));
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = mix(mix(albedo, vec3(0.075, 0.095, 0.035), moss.mul(0.8)), albedo.mul(0.42), wet).mul(cavity);
  m.aoNode = cavity;
  m.roughnessNode = mix(float(0.95), float(0.34), wet);
  m.normalNode = toView(n.add(bump).normalize());
  return m;
}

export function terrainMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const { albedo, relief, cavity, bump, n, p } = rockLayers(tex);
  const blotch: N = texture(tex.noise, p.xz.mul(0.045)).r.toVar();
  const far: N = smoothstep(9, 45, p.distance(cameraPosition)).toVar();

  // Sable : rides à l'échelle du pas, grain à l'échelle du doigt. Un second motif, tourné, casse la répétition.
  const turned: N = vec2(p.x.mul(0.93).add(p.z.mul(0.36)), p.z.mul(0.93).sub(p.x.mul(0.36)));
  const rideA: N = texture(tex.sand, p.xz.mul(0.31)), rideB: N = texture(tex.sand, turned.mul(0.19).add(0.37));
  const which: N = smoothstep(0.42, 0.58, texture(tex.noise, p.xz.mul(0.031).add(0.6)).r);
  const ride: N = mix(rideA, rideB, which).toVar();
  const grain: N = texture(tex.sand, turned.mul(1.9)).toVar();
  const speck: N = texture(tex.noise, p.xz.mul(5.3)).g;
  const sand: N = mix(vec3(0.24, 0.205, 0.16), vec3(0.4, 0.345, 0.27), blotch)
    .mul(smoothstep(0.2, 0.75, ride.a).mul(0.24).add(0.86))
    .mul(mix(grain.a.mul(0.5).add(speck.mul(0.45)).add(0.52), float(1), far))
    // Laisses de mer : débris sombres déposés en lignes par les marées.
    .mul(float(1).sub(smoothstep(0.62, 0.74, texture(tex.noise, vec2(p.x.mul(0.09), p.y.mul(1.7))).g).mul(smoothstep(2.4, 1, p.y)).mul(0.13)));
  /** Herbe et ombre portée par les rochers, relevées à l'échelle de l'île. */
  const plan: N = (texture(tex.height, p.xz.div(WORLD_SIZE).add(0.5)) as N).level(0).toVar();
  const blade: N = texture(tex.noise, p.xz.mul(1.7)).g;
  const grass: N = mix(vec3(0.05, 0.058, 0.02), vec3(0.19, 0.175, 0.07), texture(tex.noise, p.xz.mul(0.31)).g.mul(0.6).add(blade.mul(0.4)));

  // Le relief fin de la roche décide où le sable s'accumule : transitions nettes, pas de fondu mou.
  const steep: N = smoothstep(0.80, 0.90, n.y.sub(relief.sub(0.5).mul(0.3)).sub(smoothstep(3, 7, p.y).mul(0.06))).toVar();
  const green: N = smoothstep(1.9, 3.4, p.y.add(blotch.sub(0.5).mul(3)).add(blade.sub(0.5).mul(1.4))).mul(steep);
  // Sous l'herbe, un sol brun de racines et de brins morts, au bord rongé par le bruit.
  const turf: N = smoothstep(0.25, 0.75, plan.g.add(blade.sub(0.5).mul(0.7))).mul(steep).mul(float(1).sub(green)).toVar();
  const litter: N = mix(vec3(0.085, 0.07, 0.036), vec3(0.2, 0.17, 0.085), speck.mul(0.5).add(blade.mul(0.5)));
  const wet: N = max(wetness(p, tex, 0.75), soaked.mul(0.6).mul(blotch.mul(0.5).add(0.6)));

  const dry: N = mix(albedo.mul(cavity), mix(mix(sand, litter, turf.mul(0.85)), grass, green), steep).mul(float(1).sub(plan.b.mul(0.42)));
  // Les rides ne marquent que par endroits ; ailleurs le sable est lisse, piétiné par la mer.
  const ripples: N = smoothstep(0.38, 0.66, texture(tex.noise, p.xz.mul(0.052).add(0.2)).r).mul(0.42).add(0.1).toVar();
  const waves: N = ride.xy.sub(0.5).mul(ripples).add(grain.xy.sub(0.5).mul(float(0.5).mul(float(1).sub(far))));
  const softBump: N = vec3(waves.x, 0, waves.y).mul(float(1).sub(wet.mul(0.85))).mul(float(1).sub(far.mul(0.45)));

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = dry.mul(mix(float(1), float(0.4), wet));
  m.aoNode = mix(cavity, float(1), steep).mul(float(1).sub(plan.b.mul(0.6)));
  m.roughnessNode = mix(float(0.97), float(0.17), wet.mul(mix(float(0.8), float(1), steep)));
  m.normalNode = toView(n.add(mix(bump, softBump, steep)).normalize());
  return m;
}

/** Bois flotté et bordés d'épave : fibres le long de l'axe v des UV. */
export function woodMaterial(tex: Textures, tint: THREE.ColorRepresentation, wet = 0): THREE.MeshStandardNodeMaterial {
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
  const front: N = sin(at.x.mul(0.22).add(at.z.mul(0.3)).sub(time.mul(1.15))).mul(0.5).add(0.6);
  const flutter: N = sin(time.mul(3.1).add(phase.mul(7)));
  const push: N = front.add(flutter.mul(0.25).mul(windForce)).mul(amount).mul(windForce).mul(lever);
  return vec3(push.mul(0.6), push.mul(-0.15), push.mul(-0.8));
}

/**
 * Déplacement de vent commun à l'herbe, aux feuilles et aux lianes.
 * `weight` : 0 au pied, 1 au bout. `phase` : décalage propre à chaque plante.
 */
export function sway(weight: N, amount: number, phase: N): N {
  const p: N = positionGeometry;
  const gust: N = sin(time.mul(0.7).add(phase)).mul(0.5).add(0.6);
  const flutter: N = sin(time.mul(3.1).add(phase.mul(7)).add(p.x.mul(1.7)).add(p.z.mul(1.3)));
  const push: N = gust.add(flutter.mul(0.25).mul(windForce)).mul(amount).mul(windForce).mul(max(weight, 0));
  return positionLocal.add(vec3(push.mul(0.6), push.mul(-0.15), push.mul(-0.8)));
}
