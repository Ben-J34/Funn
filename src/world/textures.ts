import * as THREE from 'three/webgpu';
import { fbm, noise, ridged, smoothstep } from '../core/noise';
import { WORLD_SIZE, heightAt } from './terrain';

/** Textures calculées au démarrage : aucun fichier image à télécharger. */
export interface Textures {
  /** R : fBm large, G : fBm fin, B : mousse alvéolée, A : traînées. Raccordable. */
  noise: THREE.DataTexture;
  /** RGB : normale de roche, A : relief. Raccordable. */
  rock: THREE.DataTexture;
  /** RGB : normale de sable (rides et grains), A : relief. Raccordable. */
  sand: THREE.DataTexture;
  /** R : altitude du terrain, pour la profondeur d'eau. */
  height: THREE.DataTexture;
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

function tiling(data: Uint8Array, size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Normale (RGB) et relief (A) tirés d'une fonction de hauteur raccordable. */
function reliefMap(size: number, strength: number, heightOf: (u: number, v: number) => number): THREE.DataTexture {
  const h = new Float32Array(size * size), out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = heightOf(x / size, y / size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  const k = (strength * size) / 256;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k;
      const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      out[i] = byte(dx * l * 0.5 + 0.5);
      out[i + 1] = byte(dy * l * 0.5 + 0.5);
      out[i + 2] = byte(l * 0.5 + 0.5);
      out[i + 3] = byte(at(x, y));
    }
  }
  return tiling(out, size);
}

/** Roche : masses cassées, fissures fines, grain. */
function rockHeight(u: number, v: number): number {
  const wx = fbm(u * 4, v * 4, 9, 3, 4) * 0.35, wy = fbm(u * 4, v * 4, 14, 3, 4) * 0.35;
  const mass = ridged(u * 5 + wx, v * 5 + wy, 0, 5, 5);
  const crack = smoothstep(0, 0.085, Math.abs(fbm(u * 6 + wx * 3, v * 6 + wy * 3, 23, 3, 6)));
  return (0.56 * mass + 0.36 * (0.5 + fbm(u * 20, v * 20, 3, 4, 20)) + 0.08) * (0.5 + 0.5 * crack);
}

/** Sable : rides du vent qui serpentent et se rejoignent, puis le grain. */
function sandHeight(u: number, v: number): number {
  const warp = fbm(u * 3, v * 3, 5, 3, 3) * 1.5 + fbm(u * 9, v * 9, 8, 2, 9) * 0.35;
  const wave = 0.5 + 0.5 * Math.sin((v * 22 + warp) * Math.PI * 2);
  const strength = 0.35 + 0.65 * smoothstep(-0.25, 0.3, fbm(u * 4, v * 4, 12, 2, 4));
  // Crête plus aiguë que le creux, comme une vraie ride.
  return 0.42 + 0.3 * (wave ** 1.6 - 0.4) * strength + 0.14 * fbm(u * 16, v * 16, 2, 3, 16) + 0.1 * noise(u * 128, v * 128, 6, 128);
}

/** Écume : grandes nappes déchirées et petites bulles (motif adapté de web-ocean, MIT). */
function foam(u: number, v: number): number {
  const wx = fbm(u * 5, v * 5, 1, 2, 5), wy = fbm(u * 5, v * 5, 4, 2, 5);
  const sheet = smoothstep(-0.12, 0.08, fbm(u * 10 + wx * 1.4, v * 10 + wy * 1.4, 6, 4, 10));
  const holes = smoothstep(-0.16, 0.06, fbm(u * 28 + wx, v * 28 + wy, 8, 3, 28));
  return sheet * (0.45 + 0.55 * holes);
}

export function createTextures(detail = 256): Textures {
  const S = 256;
  const n = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = y * S + x;
      n[i * 4] = byte(0.5 + 0.7 * fbm(u * 4, v * 4, 0, 6, 4));
      n[i * 4 + 1] = byte(0.5 + 0.7 * fbm(u * 24, v * 24, 2, 4, 24));
      n[i * 4 + 2] = byte(foam(u, v));
      n[i * 4 + 3] = byte(0.5 + 0.7 * fbm(u * 4, v * 32, 5, 1, 4) + 0.2 * noise(u * 64, v * 64, 3, 64));
    }
  }

  // Demi-flottants : filtrables partout, y compris en WebGL2 sur mobile.
  const H = 256;
  const h = new Uint16Array(H * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < H; x++) {
      const wx = ((x + 0.5) / H - 0.5) * WORLD_SIZE, wz = ((y + 0.5) / H - 0.5) * WORLD_SIZE;
      h[(y * H + x) * 4] = THREE.DataUtils.toHalfFloat(heightAt(wx, wz));
    }
  }
  const height = new THREE.DataTexture(h, H, H, THREE.RGBAFormat, THREE.HalfFloatType);
  height.magFilter = height.minFilter = THREE.LinearFilter;
  height.needsUpdate = true;
  return { noise: tiling(n, S), rock: reliefMap(detail, 9, rockHeight), sand: reliefMap(detail, 7, sandHeight), height };
}
