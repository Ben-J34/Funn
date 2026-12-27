import * as THREE from 'three/webgpu';
import { Fn, attribute, dFdx, dFdy, float, mix, normalView, positionView, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';

/** Relief fin déduit d'une hauteur en mètres, sans carte ni coordonnées de texture. */
export const embossed = Fn(([height]: [N]): N => {
  const n: N = (normalView as N).normalize(), sx: N = dFdx(positionView), sy: N = dFdy(positionView);
  const a: N = sy.cross(n), b: N = n.cross(sx), area: N = sx.dot(a);
  const slope: N = area.sign().mul(a.mul(dFdx(height)).add(b.mul(dFdy(height))));
  return area.abs().mul(n).sub(slope).normalize();
}) as unknown as (height: N) => N;

/**
 * Peau du naufragé, calculée : plis aux articulations, tendons, veines, pores, ongles, sel et crasse.
 * Attributs attendus : `rest` (point au repos : la peau ne glisse pas quand la main se ferme),
 * `grain` (point de la peau où lire le bruit), `limb` (place sur le doigt, voir `HandRig`), `shade` (ombre propre).
 */
export function skinMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const rest: N = attribute('rest', 'vec3'), limb: N = attribute('limb', 'vec4'), shade: N = attribute('shade', 'float');
  const at: N = attribute('grain', 'vec2'), noise = (scale: number): N => texture(tex.noise, at.mul(scale));
  const broad: N = noise(4).toVar(), fine: N = noise(27).toVar(), grain: N = noise(95).g;
  const digit: N = smoothstep(0.35, 0.95, limb.w), s: N = limb.z, back: N = smoothstep(-0.15, 0.5, limb.y).toVar();
  /** Bosse centrée sur `c`, large de `w`. */
  const near = (c: number, w: number): N => s.sub(c).div(w).pow2().negate().exp();

  // Ongle : un carré arrondi au dos de la dernière phalange.
  const across: N = limb.x.div(0.8), along: N = s.sub(2.67).div(0.24);
  const edge: N = across.pow2().pow2().add(along.pow2().pow2()).toVar();
  const nail: N = smoothstep(1.05, 0.88, edge).mul(smoothstep(0.1, 0.3, limb.y)).mul(digit).toVar();
  const groove: N = smoothstep(0.8, 1, edge).mul(smoothstep(1.7, 1, edge)).mul(smoothstep(0.1, 0.3, limb.y)).mul(digit).toVar();
  const free: N = smoothstep(0.7, 0.85, along).mul(nail), moon: N = smoothstep(-0.5, -0.75, along.add(across.pow2().mul(0.25))).mul(nail);

  // Plis : serrés et ondulés au dos des articulations, uniques et profonds dessous.
  const wavy: N = s.mul(62).add(broad.r.mul(7)).add(limb.x.mul(limb.x).mul(2.2));
  const folds: N = near(1, 0.15).add(near(2, 0.12).mul(0.7)).mul(back).mul(digit).toVar();
  const crease: N = near(0.02, 0.05).add(near(1, 0.035)).add(near(2, 0.035)).mul(float(1).sub(back)).mul(digit).toVar();

  // Dos de la main : tendons en éventail depuis le poignet, et quelques veines.
  const hand: N = float(1).sub(digit).mul(smoothstep(0.004, 0.014, rest.x)).mul(smoothstep(0.075, 0.03, rest.z)).toVar();
  const spread: N = mix(float(1), float(0.35), smoothstep(-0.02, 0.06, rest.z));
  const cord = (y: number): N => rest.y.sub(spread.mul(y)).div(0.0026).pow2().negate().exp();
  const cords: N = cord(0.024).add(cord(0.006)).add(cord(-0.0105)).add(cord(-0.026)).mul(hand).mul(smoothstep(0.055, 0.0, rest.z));
  const vein: N = smoothstep(0.045, 0, (texture(tex.noise, vec2(rest.y.mul(5.5), rest.z.mul(3.2)).add(0.31)) as N).r.sub(0.5).abs()).mul(hand).toVar();

  const height: N = sin(wavy).mul(folds).mul(0.0002)
    .sub(crease.mul(0.0006)).sub(groove.mul(0.0004)).add(nail.mul(0.0002))
    .add(cords.mul(0.0009)).add(vein.mul(0.00045))
    .add(broad.g.mul(0.0011).add(fine.g.mul(0.00009)).mul(float(1).sub(nail)));

  const m = new THREE.MeshStandardNodeMaterial();
  // Hâle rougi aux articulations et au bout des doigts, plus clair côté paume.
  const tan: N = mix(vec3(0.31, 0.168, 0.108), vec3(0.42, 0.245, 0.168), broad.g.mul(0.6).add(fine.g.mul(0.4)));
  const pale: N = mix(vec3(0.44, 0.255, 0.185), vec3(0.5, 0.3, 0.225), fine.g);
  const inside: N = mix(smoothstep(0.004, -0.006, rest.x).mul(smoothstep(0.085, 0.06, rest.z)), float(1).sub(back), digit);
  const flush: N = near(1, 0.2).add(near(2, 0.16)).mul(back).mul(0.75).add(smoothstep(2.45, 2.95, s)).mul(digit).add(near(-0.02, 0.2).mul(hand).mul(0.7)).clamp(0, 1);
  let skin: N = mix(tan, pale, inside.mul(0.75));
  skin = mix(skin, skin.mul(vec3(1.22, 0.86, 0.8)), flush.mul(0.75));
  skin = mix(skin, skin.mul(vec3(0.8, 0.93, 0.98)), vein.mul(0.55));
  // La crasse se loge dans les plis, le sable et le sel par plaques.
  const dirt: N = smoothstep(0.52, 0.78, broad.r).mul(0.3).add(crease.mul(0.5)).add(folds.mul(smoothstep(0.1, -0.9, sin(wavy))).mul(0.4)).add(groove.mul(0.55)).clamp(0, 0.8);
  skin = mix(skin, vec3(0.13, 0.09, 0.062), dirt);
  skin = mix(skin, vec3(0.5, 0.43, 0.34), smoothstep(0.7, 0.8, fine.r).mul(smoothstep(0.45, 0.6, broad.g)).mul(0.4));
  const plate: N = mix(mix(vec3(0.47, 0.275, 0.215), vec3(0.55, 0.38, 0.32), moon), vec3(0.42, 0.36, 0.28), free).mul(fine.g.mul(0.25).add(0.86));
  // Dans l'ombre des doigts, la lumière qui traverse la chair reste rouge.
  m.colorNode = mix(skin, plate, nail).mul(mix(vec3(0.42, 0.24, 0.2), vec3(1), shade));
  m.aoNode = shade;
  m.roughnessNode = mix(mix(float(0.68), float(0.5), flush.mul(0.6)).sub(grain.mul(0.1)), float(0.34), nail.mul(float(1).sub(free)));
  m.normalNode = embossed(height);
  return m;
}
