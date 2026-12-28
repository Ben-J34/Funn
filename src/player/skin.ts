import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, mix, normalLocal, normalMap, normalView, positionGeometry, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { manner } from '../world/drawn';
import { SkinMaterial } from '../world/flesh';
import { embossed } from '../world/surface';
import type { Textures } from '../world/textures';
import type { N } from '../world/tsl';

/** Images de la peau, faites par `tools/bras.py` : couleur ; normale (RV) et creux (B). */
export interface SkinMaps { c: THREE.Texture; d: THREE.Texture }

/**
 * Peau du naufragé. Tendons, veines, plis, lignes de la paume et poils sont dans les images ; ici s'ajoutent ongles, crasse, pores,
 * et la flexion du poignet : l'avant-bras tourne autour de lui dans le vertex shader, sans couture.
 * Attributs attendus : `limb` (place sur le doigt, voir `HandRig`), `grain` (où lire le bruit), `shade` (ombre propre), `bend` (part de la flexion).
 */
export function skinMaterial(tex: Textures, maps: SkinMaps, wrist: THREE.Vector3, bend: { axis: N; angle: N }): THREE.MeshStandardNodeMaterial {
  const limb: N = attribute('limb', 'vec4'), shade: N = attribute('shade', 'float');
  const at: N = attribute('grain', 'vec2'), noise = (scale: number): N => texture(tex.noise, at.mul(scale));
  const broad: N = noise(4).toVar(), fine: N = noise(27).toVar(), grain: N = noise(95).g;
  const digit: N = smoothstep(0.35, 0.95, limb.w), s: N = limb.z;
  const photo: N = (texture(maps.c, uv()) as N).rgb, relief: N = (texture(maps.d, uv()) as N).toVar();

  // Style Dessin : un hâle uni ; la photo, lue floue, n'y laisse que les grands creux.
  const washed: N | null = tex.paint ? mix(vec3(0.84, 0.5, 0.33), (texture(maps.c, uv()) as N).bias(3.5).rgb.mul(1.9), 0.4) : null;

  // Ongle : un carré arrondi au dos de la dernière phalange.
  const across: N = limb.x.div(0.8), along: N = s.sub(2.67).div(0.24);
  const edge: N = across.pow2().pow2().add(along.pow2().pow2()).toVar();
  const nail: N = smoothstep(1.05, 0.88, edge).mul(smoothstep(0.1, 0.3, limb.y)).mul(digit).toVar();
  const groove: N = smoothstep(0.8, 1, edge).mul(smoothstep(1.7, 1, edge)).mul(smoothstep(0.1, 0.3, limb.y)).mul(digit).toVar();
  const free: N = smoothstep(0.7, 0.85, along).mul(nail), moon: N = smoothstep(-0.5, -0.75, along.add(across.pow2().mul(0.25))).mul(nail);
  const height: N = nail.mul(0.0002).sub(groove.mul(0.0004)).add(fine.g.mul(0.00006).add(grain.mul(0.00003)).mul(float(1).sub(nail)));

  const m = new SkinMaterial();
  // De si près, et sur une peau hâlée, le rouge complet des habitants ferait un coup de soleil.
  m.glow = 0.3;
  m.positionNode = Fn(() => {
    const k: N = attribute('bend', 'float'), a: N = bend.angle.mul(k).toVar(), c: N = cos(a).toVar(), n: N = sin(a).toVar(), axis: N = bend.axis;
    const turn = (p: N): N => p.mul(c).add(axis.cross(p).mul(n)).add(axis.mul(axis.dot(p)).mul(c.oneMinus()));
    (normalLocal as N).assign(turn(normalLocal as N));
    const pivot: N = vec3(wrist.x, wrist.y, wrist.z);
    return turn((positionGeometry as N).sub(pivot)).add(pivot);
  })() as N;
  // La crasse et le sel se logent dans les creux et par plaques.
  let skin: N = photo.mul(vec3(0.84, 1.03, 1.16)).mul(fine.g.mul(0.24).add(0.7));
  const dirt: N = smoothstep(0.55, 0.8, broad.r).mul(0.16).add(smoothstep(0.42, 0.1, relief.z).mul(0.2)).add(groove.mul(0.5)).clamp(0, 0.7);
  skin = mix(skin, vec3(0.13, 0.085, 0.055), dirt);
  skin = mix(skin, vec3(0.5, 0.41, 0.31), smoothstep(0.72, 0.82, fine.r).mul(smoothstep(0.5, 0.65, broad.g)).mul(0.22));
  const plate: N = mix(mix(vec3(0.5, 0.285, 0.215), vec3(0.57, 0.39, 0.32), moon), vec3(0.44, 0.37, 0.28), free).mul(fine.g.mul(0.25).add(0.86));
  // Dans l'ombre des doigts, la lumière qui traverse la chair reste rouge.
  m.colorNode = mix(skin, plate, nail).mul(mix(vec3(0.42, 0.31, 0.27), vec3(1), shade));
  if (washed) manner(m, 'peint').colorNode = mix(washed, vec3(0.93, 0.66, 0.54), nail).mul(groove.mul(-0.35).add(1)).mul(mix(vec3(0.66, 0.42, 0.4), vec3(1), shade));
  m.aoNode = shade.mul(smoothstep(0.1, 0.5, relief.z).mul(0.45).add(0.55));
  m.roughnessNode = mix(float(0.6).sub(grain.mul(0.12)).add(smoothstep(0.5, 0.3, relief.z).mul(0.15)), float(0.46), nail.mul(float(1).sub(free)));
  const flat: N = float(1).sub(nail.max(groove));
  m.normalNode = (normalMap(vec3(relief.xy, 1), vec2(flat.mul(washed ? 0.55 : 1.5))) as N).add(embossed(washed ? height.mul(0.4) : height)).sub(normalView).normalize();
  return m;
}
