import * as THREE from 'three/webgpu';
import {
  Fn, cameraPosition, clamp, exp, float, fog, max, mix, normalize, positionWorld, pow, smoothstep, texture, time, uniform, vec2, vec3,
} from 'three/tsl';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Petit matin : soleil bas au-dessus de la mer, voilé par la brume. */
export const SUN_DIR = new THREE.Vector3(-0.46, 0.17, 0.87).normalize();
export const SUN_COLOR = new THREE.Color(1.0, 0.72, 0.46);

export const sunDir: N = uniform(SUN_DIR);
export const sunColor: N = uniform(SUN_COLOR);
export const fogDensity: N = uniform(0.0088);

/** Lumière diffusée par la brume : l'horizon, sans nuages. Sert aussi de couleur de brouillard. */
export const hazeColor: N = Fn(([dir]: N[]) => {
  const s = clamp(dir.dot(sunDir), 0, 1).toVar();
  const base = vec3(0.235, 0.285, 0.335);
  const glow = vec3(1.0, 0.56, 0.29).mul(pow(s, 4).mul(0.42).add(pow(s, 24).mul(0.7)));
  return base.add(glow);
});

export function createSky(tex: Textures) {
  /** Ciel complet ; `detail` coupe les nuages pour les reflets lointains. */
  const skyColor: N = Fn(([dir]: N[]) => {
    const up = max(dir.y, 0).toVar();
    const s = clamp(dir.dot(sunDir), 0, 1).toVar();
    const zenith = vec3(0.075, 0.125, 0.21);
    const col = mix(hazeColor(dir), zenith, smoothstep(0.0, 0.75, pow(up, 0.75))).toVar();
    // Stratus projetés sur un plan, qui dérivent lentement.
    const p = dir.xz.div(up.add(0.16)).mul(0.055).add(vec2(time.mul(0.0006), 0));
    const n = texture(tex.noise, p).r.mul(0.65).add(texture(tex.noise, p.mul(2.7).add(0.31)).r.mul(0.35));
    const cover = smoothstep(0.44, 0.66, n).mul(smoothstep(0.02, 0.3, up));
    const lit = vec3(0.3, 0.31, 0.35).add(vec3(1.0, 0.5, 0.26).mul(pow(s, 3).mul(0.8)));
    col.assign(mix(col, lit, cover.mul(0.7)));
    // Disque solaire voilé.
    const disc = smoothstep(0.9993, 0.9998, s).mul(9).add(pow(s, 350).mul(1.6));
    return col.add(sunColor.mul(disc).mul(float(1).sub(cover.mul(0.75))));
  });

  // Brume : plus dense au ras de l'eau, avec des bancs qui passent.
  const toFrag: N = positionWorld.sub(cameraPosition);
  const dist: N = toFrag.length();
  const bank: N = texture(tex.noise, positionWorld.xz.mul(0.0045).add(vec2(time.mul(0.0016), time.mul(0.0007)))).r;
  const height: N = max(positionWorld.y.add(cameraPosition.y).mul(0.5), 0);
  const density: N = fogDensity.mul(exp(height.mul(-0.05))).mul(smoothstep(0.25, 0.8, bank).mul(1.1).add(0.5));
  const factor: N = float(1).sub(exp(dist.mul(density).negate()));
  const fogNode: N = fog(hazeColor(normalize(toFrag)), factor);

  const domeMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  domeMaterial.colorNode = skyColor(normalize(positionWorld.sub(cameraPosition)));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), domeMaterial);
  dome.scale.setScalar(900);
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  return { dome, skyColor, fogNode };
}

/** Éclairage d'ambiance dérivé du ciel lui-même, donc toujours cohérent avec lui. */
export function bakeEnvironment(renderer: THREE.WebGPURenderer, dome: THREE.Mesh): THREE.Texture {
  const scene = new THREE.Scene();
  const parent = dome.parent;
  scene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02, 0.1, 1000).texture;
  if (parent) parent.add(dome);
  return env;
}
