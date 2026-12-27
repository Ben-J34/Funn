import * as THREE from 'three/webgpu';
import { fbm, noise, ridged, smoothstep } from '../core/noise';
import { WORLD_SIZE, heightAt } from './terrain';

/** Textures calculées au démarrage : aucun fichier image à télécharger. */
export interface Textures {
  /** R : fBm large, G : fBm fin, B : mousse alvéolée, A : traînées. Raccordable. */
  noise: THREE.DataTexture;
  /** RGB : normale de roche, A : relief. Raccordable. */
  rock: THREE.DataTexture;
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
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Écume : grandes nappes déchirées et petites bulles (motif adapté de web-ocean, MIT). */
function foam(u: number, v: number): number {
  const wx = fbm(u * 5, v * 5, 1, 2, 5), wy = fbm(u * 5, v * 5, 4, 2, 5);
  const sheet = smoothstep(-0.12, 0.08, fbm(u * 10 + wx * 1.4, v * 10 + wy * 1.4, 6, 4, 10));
  const holes = smoothstep(-0.16, 0.06, fbm(u * 28 + wx, v * 28 + wy, 8, 3, 28));
  return sheet * (0.45 + 0.55 * holes);
}

export function createTextures(): Textures {
  const S = 256;
  const n = new Uint8Array(S * S * 4);
  const relief = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = y * S + x;
      n[i * 4] = byte(0.5 + 0.7 * fbm(u * 4, v * 4, 0, 6, 4));
      n[i * 4 + 1] = byte(0.5 + 0.7 * fbm(u * 24, v * 24, 2, 4, 24));
      n[i * 4 + 2] = byte(foam(u, v));
      n[i * 4 + 3] = byte(0.5 + 0.7 * fbm(u * 4, v * 32, 5, 1, 4) + 0.2 * noise(u * 64, v * 64, 3, 64));
      relief[i] = 0.62 * ridged(u * 5, v * 5, 0, 5, 5) + 0.38 * (0.5 + fbm(u * 20, v * 20, 3, 4, 20));
    }
  }
  const r = new Uint8Array(S * S * 4);
  const at = (x: number, y: number) => relief[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 9, dy = (at(x, y - 1) - at(x, y + 1)) * 9;
      const l = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
      r[i] = byte(dx * l * 0.5 + 0.5);
      r[i + 1] = byte(dy * l * 0.5 + 0.5);
      r[i + 2] = byte(l * 0.5 + 0.5);
      r[i + 3] = byte(at(x, y));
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
  return { noise: tiling(n, S), rock: tiling(r, S), height };
}
