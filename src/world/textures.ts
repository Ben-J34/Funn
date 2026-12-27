import * as THREE from 'three/webgpu';
import { forge } from './generate';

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

export interface Forge {
  /** Utilisables tout de suite dans un matériau ; leur contenu arrive avec `ready`. */
  tex: Textures;
  /** Altitudes des sommets du sol, rangée par rangée. */
  ground: Promise<Float32Array>;
  ready: Promise<void>;
}

const NOISE = 256, DEPTH = 256;

function tiling(size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}

/** Lance le calcul des textures et du relevé du sol dans des fils séparés. */
export function forgeTextures(detail: number, segments: number): Forge {
  const jobs = forge([
    { kind: 'ground', size: segments }, { kind: 'noise', size: NOISE }, { kind: 'rock', size: detail }, { kind: 'depth', size: DEPTH }, { kind: 'sand', size: detail },
  ]);
  // Demi-flottants : filtrables partout, y compris en WebGL2 sur mobile.
  const height = new THREE.DataTexture(new Uint16Array(DEPTH * DEPTH * 4), DEPTH, DEPTH, THREE.RGBAFormat, THREE.HalfFloatType);
  height.magFilter = height.minFilter = THREE.LinearFilter;
  const tex: Textures = { noise: tiling(NOISE), rock: tiling(detail), sand: tiling(detail), height };

  const pour = async (t: THREE.DataTexture, data: Promise<Uint8Array | Float32Array>) => {
    (t.image.data as Uint8Array).set(await data);
    t.needsUpdate = true;
  };
  const sound = async () => {
    const h = await jobs[3], half = height.image.data as unknown as Uint16Array;
    for (let i = 0; i < h.length; i++) half[i * 4] = THREE.DataUtils.toHalfFloat(h[i]);
    height.needsUpdate = true;
  };
  const ready = Promise.all([pour(tex.noise, jobs[1]), pour(tex.rock, jobs[2]), pour(tex.sand, jobs[4]), sound()]).then(() => {});
  return { tex, ground: jobs[0] as Promise<Float32Array>, ready };
}
