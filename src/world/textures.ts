import * as THREE from 'three/webgpu';
import { forge } from './generate';
import { WORLD_SIZE } from './terrain';

/** Matière photographiée (Poly Haven, CC0), raccordable. Préparée par `tools/matieres.py`. */
export interface Photo {
  /** Couleur ramenée à une moyenne neutre : elle module une teinte. */
  c: THREE.Texture;
  /** R, V : écart de normale ; B : relief. */
  d: THREE.Texture;
}
export const PHOTOS = ['roche', 'ecorce', 'lin', 'chaume', 'torchis', 'falaise'] as const;
/** Écorces, réunies elles aussi : la rugueuse d'abord. */
export const BARKS = ['ecorce', 'hetre', 'stipe'] as const;
/** Sols photographiés, réunis dans une seule image à couches : une matière ne peut lire que seize images. */
export const SOILS = ['sable', 'herbe', 'humus', 'litiere', 'cailloutis'] as const;
/** Ceux dont le relief est lu ; le mobile n'a que le premier. */
export const REEFS = ['sable', 'humus', 'litiere', 'cailloutis'] as const;

/** Images du style Dessin (`tools/peint.py`). */
export interface Paint {
  /** V : clarté du coup de pinceau ; R, B : pente du relief. */
  stone: THREE.Texture;
  bark: THREE.Texture;
  /** Six nuages : R clarté, V liseré, B hauteur, A découpe. */
  clouds: THREE.Texture;
}

export interface Textures {
  /** Présent dans le style Dessin seulement : chaque matière prend alors sa version peinte (`painted.ts`). */
  paint: Paint | null;
  photo: Record<(typeof PHOTOS)[number], Photo>;
  /** Couleur des sols, une couche par nom de `SOILS`, et leur relief, une par nom de `REEFS`. */
  soil: THREE.DataArrayTexture;
  reef: THREE.DataArrayTexture;
  /** Écorces : couleur, et relief (lu en qualité PC seulement). */
  bark: THREE.DataArrayTexture;
  rind: THREE.DataArrayTexture;
  /** Branche de pin découpée, pour les feuillages. */
  pine: THREE.Texture;
  /** Atlas des feuillages de la jungle (`tools/feuillage.py`), voir `LEAF`. */
  leaves: THREE.Texture;
  /** Leur relief, feuille par feuille : pente en travers (R) et le long (V) de la case, et le jour qui passe entre celles du dessus (B). */
  leafRelief: THREE.Texture;
  /** Planche des herbes, des fleurs et des feuilles mortes (`tools/herbes.py`), voir `HERB`. */
  herbs: THREE.Texture;
  herbRelief: THREE.Texture;
  /** Assez de puissance pour le relief photographié et les mélanges contre la répétition. */
  rich: boolean;
  /** R : fBm large, G : fBm fin, B : mousse alvéolée, A : traînées. Raccordable. */
  noise: THREE.DataTexture;
  /** RGB : normale de sable (rides et grains), A : relief. Raccordable. */
  sand: THREE.DataTexture;
  /** R : altitude du terrain, pour la profondeur d'eau. V : herbe. B : pied des rochers et des troncs, dans l'ombre. A : jungle. */
  height: THREE.DataTexture;
}

export interface Forge {
  /** Utilisables tout de suite dans un matériau ; leur contenu arrive avec `ready`. */
  tex: Textures;
  /** Altitudes des sommets du sol, rangée par rangée. */
  ground: Promise<Float32Array>;
  ready: Promise<void>;
}

/** Le relevé du relief garde la même finesse, quelle que soit la taille de l'île. */
const NOISE = 256, DEPTH = Math.round((256 * WORLD_SIZE) / 240);

function tiling(size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}

const FILES = import.meta.glob(['../assets/*.webp', '../assets/gens/*.webp', '../assets/peint/*.webp'], { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Image du dossier `assets`, à la taille du niveau de qualité (0 : elle n'en a qu'une). Son absence n'empêche pas de jouer. */
export function picture(name: string, size: number, waiting: Promise<void>[]): THREE.Texture {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.flipY = false;
  const load = async () => {
    try {
      const url = FILES[`../assets/${name}${size ? `.${size}` : ''}.webp`];
      if (!url) throw new Error(name);
      const blob = await (await fetch(url)).blob();
      t.image = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      const c = document.createElement('canvas'), g = c.getContext('2d')!;
      c.width = c.height = 4;
      // Sans la photo, un gris neutre ; et des pins nus plutôt que des cartes pleines.
      g.fillStyle = /(^|\/)(pin|feuillage|herbes|nuages)$/.test(name) ? 'transparent' : name === 'feuillage.d' || name === 'herbes.d' ? '#8080ff' : name.endsWith('meches') ? '#80c0ff' : '#808080';
      g.fillRect(0, 0, 4, 4);
      t.image = c;
    }
    t.needsUpdate = true;
  };
  waiting.push(load());
  return t;
}

/** Plusieurs images de même taille dans une seule texture, une par couche. */
function layers(names: readonly string[], size: number, waiting: Promise<void>[]): THREE.DataArrayTexture {
  const data = new Uint8Array(size * size * 4 * names.length).fill(128), t = new THREE.DataArrayTexture(data, size, size, names.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  waiting.push(Promise.all(names.map(async (name, i) => {
    try {
      const url = FILES[`../assets/${name}.${size}.webp`];
      if (!url) return;
      const im = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
      c.width = c.height = size;
      g.drawImage(im, 0, 0);
      im.close();
      data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4);
    } catch {
      /* la couche reste d'un gris neutre */
    }
  })).then(() => void (t.needsUpdate = true)));
  return t;
}

/** Lance le calcul des textures et du relevé du sol dans des fils séparés. */
export function forgeTextures(detail: number, segments: number, photoSize: number, rich: boolean, drawn = false): Forge {
  const loads: Promise<void>[] = [], art = (name: string) => picture(`peint/${name}`, 0, loads);
  const paint: Paint | null = drawn ? { stone: art('pierre'), bark: art('bois'), clouds: art('nuages') } : null;
  // En dessin, les photos laissent la place à des coups de pinceau ou à un gris neutre : rien n'est téléchargé pour rien.
  const blank = drawn ? picture('vide', 0, loads) : null, straw = drawn ? art('paille') : null, side = drawn ? 4 : photoSize;
  const shot = (name: string): THREE.Texture => (blank ? (name === 'chaume.c' ? straw! : name === 'ecorce.c' ? paint!.bark : blank) : picture(name, photoSize, loads)), plant = (name: string) => (drawn ? art(name) : picture(name, photoSize, loads));
  const photo = Object.fromEntries(PHOTOS.map((n) => [n, { c: shot(`${n}.c`), d: shot(`${n}.d`) }])) as Textures['photo'];
  const stack = (names: readonly string[]) => layers(names, side, loads);
  const soil = stack(SOILS.map((n) => `${n}.c`)), reef = stack((rich ? REEFS : REEFS.slice(0, 2)).map((n) => `${n}.d`)), bark = stack(BARKS.map((n) => `${n}.c`)), rind = rich ? stack(BARKS.map((n) => `${n}.d`)) : bark;
  const pine = plant('pin'), leaves = plant('feuillage'), herbs = plant('herbes'), leafRelief = blank ?? picture('feuillage.d', photoSize, loads), herbRelief = blank ?? picture('herbes.d', photoSize, loads);
  for (const t of drawn ? [herbs] : [pine, leaves, herbs]) t.colorSpace = THREE.SRGBColorSpace;
  for (const t of [pine, leaves, herbs, ...(paint ? [paint.clouds] : [leafRelief, herbRelief])]) {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  }
  const jobs = forge([
    { kind: 'ground', size: segments }, { kind: 'noise', size: NOISE }, { kind: 'depth', size: DEPTH }, { kind: 'sand', size: detail },
  ]);
  // Demi-flottants : filtrables partout, y compris en WebGL2 sur mobile.
  const height = new THREE.DataTexture(new Uint16Array(DEPTH * DEPTH * 4), DEPTH, DEPTH, THREE.RGBAFormat, THREE.HalfFloatType);
  height.magFilter = height.minFilter = THREE.LinearFilter;
  const tex: Textures = { paint, noise: tiling(NOISE), sand: tiling(detail), height, photo, soil, reef, bark, rind, pine, leaves, leafRelief, herbs, herbRelief, rich };

  const pour = async (t: THREE.DataTexture, data: Promise<Uint8Array | Float32Array>) => {
    (t.image.data as Uint8Array).set(await data);
    t.needsUpdate = true;
  };
  const sound = async () => {
    const h = await jobs[2], half = height.image.data as unknown as Uint16Array;
    for (let i = 0; i < h.length / 3; i++) {
      half[i * 4] = THREE.DataUtils.toHalfFloat(h[i * 3]);
      half[i * 4 + 1] = THREE.DataUtils.toHalfFloat(h[i * 3 + 1]);
      half[i * 4 + 3] = THREE.DataUtils.toHalfFloat(h[i * 3 + 2]);
    }
    height.needsUpdate = true;
  };
  const ready = Promise.all([pour(tex.noise, jobs[1]), pour(tex.sand, jobs[3]), sound(), ...loads]).then(() => {});
  return { tex, ground: jobs[0] as Promise<Float32Array>, ready };
}

/** Assombrit le sol au pied de ce qui y est posé pour toujours : `[x, z, rayon]`. Sans coût ensuite, même sur mobile. */
export function rootShade(tex: Textures, spots: readonly [number, number, number][]): void {
  const half = tex.height.image.data as unknown as Uint16Array, dark = new Float32Array(DEPTH * DEPTH), cell = WORLD_SIZE / DEPTH;
  for (const [x, z, radius] of spots) {
    const reach = radius + 1.7, to = (v: number) => (v / WORLD_SIZE + 0.5) * DEPTH - 0.5;
    for (let j = Math.max(0, Math.ceil(to(z - reach))); j <= Math.min(DEPTH - 1, to(z + reach)); j++) {
      for (let i = Math.max(0, Math.ceil(to(x - reach))); i <= Math.min(DEPTH - 1, to(x + reach)); i++) {
        const away = Math.hypot((i + 0.5) * cell - WORLD_SIZE / 2 - x, (j + 0.5) * cell - WORLD_SIZE / 2 - z) - radius;
        const k = Math.min(1, Math.max(0, 1 - away / 1.7));
        dark[j * DEPTH + i] = Math.max(dark[j * DEPTH + i], k * k);
      }
    }
  }
  for (let i = 0; i < dark.length; i++) half[i * 4 + 2] = THREE.DataUtils.toHalfFloat(dark[i]);
  tex.height.needsUpdate = true;
}
