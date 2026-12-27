import * as THREE from 'three/webgpu';
import {
  attribute, cameraViewMatrix, float, max, mix, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, time, vec2, vec3, vec4,
} from 'three/tsl';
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

const toView = (worldNormal: N): N => (cameraViewMatrix as N).mul(vec4(worldNormal, 0)).xyz.normalize();

function rockLayers(tex: Textures) {
  const p: N = positionWorld, n: N = normalWorldGeometry;
  const big = triplanar(tex.rock, p, n, 0.16);
  const fine = triplanar(tex.rock, p, n, 0.83);
  const relief: N = big.value.a.mul(0.6).add(fine.value.a.mul(0.4));
  const stain: N = texture(tex.noise, p.xz.mul(0.021).add(p.y.mul(0.03))).r;
  const albedo: N = mix(vec3(0.045, 0.045, 0.05), vec3(0.27, 0.255, 0.235), smoothstep(0.32, 0.72, relief))
    .mul(mix(vec3(0.8, 0.86, 0.95), vec3(1.15, 1.02, 0.86), stain));
  return { albedo, relief, bump: big.normal.mul(2.1).add(fine.normal.mul(1.3)), n, p };
}

/** Noircit et lustre ce que la mer mouille ; renvoie 1 au ras de l'eau, 0 au sec. */
const wetness = (p: N, tex: Textures, top: number): N =>
  float(1).sub(smoothstep(top * 0.35, top, p.y.sub(texture(tex.noise, p.xz.mul(0.06)).r.sub(0.5).mul(0.7))));

export function rockMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const { albedo, bump, n, p } = rockLayers(tex);
  const wet = wetness(p, tex, 1.7);
  // Mousse sur les faces tournées vers le ciel, hors de portée des embruns.
  const moss = smoothstep(0.55, 0.9, n.y.add(texture(tex.noise, p.xz.mul(0.17)).g.sub(0.5))).mul(smoothstep(2.2, 4.5, p.y));
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = mix(mix(albedo, vec3(0.075, 0.095, 0.035), moss.mul(0.8)), albedo.mul(0.38), wet);
  m.roughnessNode = mix(float(0.92), float(0.28), wet);
  m.normalNode = toView(n.add(bump).normalize());
  return m;
}

export function terrainMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const { albedo, relief, bump, n, p } = rockLayers(tex);
  const grain: N = texture(tex.noise, p.xz.mul(1.9)).g;
  const blotch: N = texture(tex.noise, p.xz.mul(0.045)).r;
  const sand: N = mix(vec3(0.27, 0.225, 0.165), vec3(0.42, 0.36, 0.275), blotch).mul(grain.mul(0.5).add(0.75));
  const grass: N = mix(vec3(0.05, 0.065, 0.022), vec3(0.15, 0.145, 0.06), texture(tex.noise, p.xz.mul(0.31)).g);

  // Le relief fin de la roche décide où le sable s'accumule : transitions nettes, pas de fondu mou.
  const steep: N = smoothstep(0.80, 0.90, n.y.sub(relief.sub(0.5).mul(0.22)).sub(smoothstep(3, 7, p.y).mul(0.06)));
  const green: N = smoothstep(1.9, 3.4, p.y.add(blotch.sub(0.5).mul(3))).mul(steep);
  const wet: N = wetness(p, tex, 0.75);

  const soil: N = mix(sand, grass, green);
  const dry: N = mix(albedo, soil, steep);
  const ripple: N = texture(tex.rock, p.xz.mul(vec2(0.22, 0.6))).xy.sub(0.5);
  const softBump: N = vec3(ripple.x, 0, ripple.y).mul(mix(float(0.45), float(0.9), green)).mul(float(1).sub(wet.mul(0.75)));

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = dry.mul(mix(float(1), float(0.42), wet));
  m.roughnessNode = mix(float(0.95), float(0.2), wet.mul(mix(float(0.8), float(1), steep)));
  m.normalNode = toView(n.add(mix(bump, softBump, steep)).normalize());
  return m;
}

/** Bois flotté et bordés d'épave : fibres le long de l'axe v des UV. */
export function woodMaterial(tex: Textures, tint: THREE.ColorRepresentation, wet = 0): THREE.MeshStandardNodeMaterial {
  const grain: N = texture(tex.noise, attribute('uv', 'vec2').yx.mul(vec2(0.25, 1))).a;
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const c = new THREE.Color(tint);
  m.colorNode = vec3(c.r, c.g, c.b).mul(smoothstep(0.25, 0.75, grain).mul(1.5).add(0.3));
  m.roughnessNode = mix(float(0.9), float(0.45), wet).sub(grain.mul(0.1));
  return m;
}

/**
 * Déplacement de vent commun à l'herbe, aux feuilles et aux lianes.
 * `weight` : 0 au pied, 1 au bout. `phase` : décalage propre à chaque plante.
 */
export function sway(weight: N, amount: number, phase: N): N {
  const p: N = positionGeometry;
  const gust: N = sin(time.mul(0.7).add(phase)).mul(0.5).add(0.6);
  const flutter: N = sin(time.mul(3.1).add(phase.mul(7)).add(p.x.mul(1.7)).add(p.z.mul(1.3)));
  const push: N = gust.add(flutter.mul(0.25)).mul(amount).mul(max(weight, 0));
  return positionLocal.add(vec3(push.mul(0.6), push.mul(-0.15), push.mul(-0.8)));
}
