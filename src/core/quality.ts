/** Deux niveaux de qualité, et un style dessiné posé sur l'un ou l'autre. Tout réglage qui dépend de la machine vit ici, nulle part ailleurs. */
export type QualityName = 'pc' | 'mobile' | 'dessin';
/** Dans l'ordre où le bouton les fait tourner. */
export const QUALITY_NAMES: Record<QualityName, string> = { pc: 'PC', mobile: 'mobile', dessin: 'dessin' };

export interface Quality {
  name: QualityName;
  /** Style dessiné : couleurs franches, ombres teintées, matières peintes (`src/world/drawn.ts`). */
  drawn: boolean;
  /** Densité de pixels maximale. */
  maxPixelRatio: number;
  /** Un écran ordinaire est dessiné plus fin qu'il n'est (rien n'adoucit mieux les herbes) : à ce point si l'image est fluide, et à celui-ci au départ (`Pace`). */
  minPixelRatio: number;
  startPixelRatio: number;
  msaa: boolean;
  /** Occlusion ambiante, bloom et étalonnage. */
  post: boolean;
  shadowSize: number;
  /** Côté des textures de roche et de sable. */
  textureSize: number;
  /** Côté des matières photographiées (deux jeux de fichiers dans `src/assets`). */
  photoSize: 1024 | 512;
  /** Galets et herbe projettent aussi une ombre. */
  smallShadows: boolean;
  /** Lumières ponctuelles en réserve (feux, lueurs). */
  glows: number;
  /** Côté de la grille FFT (WebGPU, compute). */
  oceanN: number;
  /** Tailles des cascades de houle, en mètres (de la plus grande à la plus petite). */
  oceanCascades: number[];
  /** Subdivisions d'une tuile de surface marine, et pas minimal en mètres. */
  oceanPatch: number;
  oceanMinSpacing: number;
  terrainSegments: number;
  boulderDetail: number;
  /** Part des triangles d'un bloc scanné, vu de près. */
  boulderShare: number;
  treeDetail: number;
  /** Galets et buissons par mètre carré où ils poussent, et distance où ils disparaissent. */
  pebbles: number;
  shrubs: number;
  detailRange: number;
  /** Touffes d'herbes mêlées (cartes) par mètre carré de prairie, et leur portée. */
  herbs: number;
  herbRange: number;
  /** Paquets de feuilles mortes par mètre carré de sous-bois. */
  litter: number;
  /** Image des nuages : son côté, les pas du rayon, et en combien de bandes on la recalcule. */
  cloudSize: number;
  cloudSteps: number;
  cloudBands: number;
  /** Fougères et grandes feuilles par mètre carré de jungle. */
  ferns: number;
  /** Jusqu'où un arbre de la jungle garde toute sa finesse, et jusqu'où on le dessine sans vérifier qu'une colline le cache. */
  treeRange: number;
  treeShade: number;
  /** Au-delà, le sol et les rochers passent à une version allégée ; le double, à la plus simple. */
  lodRange: number;
  /** Jusqu'où un habitant garde toute sa finesse. */
  folkRange: number;
  /** Proches du village que l'on croise en même temps, en plus des six premiers : quatre maillages chacun. */
  kin: number;
  /** Jusqu'où l'on voit les bêtes ; les oiseaux un peu plus loin. */
  lifeRange: number;
  /** Une ombre recalculée toutes les `shadowEvery` images. */
  shadowEvery: number;
  /** Particules vivantes au plus (fumée, éclats, embruns). */
  particles: number;
  /** Empreintes de pas gardées dans le sable. */
  tracks: number;
  /** Gouttes de pluie au plus fort. */
  rain: number;
  /** Relevés des bancs de brume entre l'œil et chaque point : plusieurs les font passer devant soi, un seul coûte le moins. */
  mistSteps: number;
  /** Écart de hauteur du soleil avant de recalculer l'éclairage d'ambiance. */
  skyStep: number;
}

const QUALITIES: Record<'pc' | 'mobile', Quality> = {
  pc: {
    name: 'pc',
    drawn: false,
    maxPixelRatio: 1.75,
    minPixelRatio: 1.5,
    startPixelRatio: 1.25,
    msaa: true,
    post: true,
    shadowSize: 2048,
    textureSize: 512,
    photoSize: 1024,
    smallShadows: true,
    glows: 4,
    oceanN: 256,
    oceanCascades: [211.3, 39.7, 7.43],
    oceanPatch: 32,
    oceanMinSpacing: 0.25,
    terrainSegments: 256,
    boulderDetail: 14,
    boulderShare: 1,
    treeDetail: 1,
    pebbles: 2.6,
    shrubs: 0.2,
    detailRange: 58,
    herbs: 11,
    herbRange: 70,
    litter: 2.6,
    cloudSize: 1536,
    cloudSteps: 26,
    cloudBands: 24,
    ferns: 0.62,
    treeRange: 15,
    treeShade: 26,
    lodRange: 34,
    folkRange: 9,
    kin: 4,
    lifeRange: 60,
    shadowEvery: 2,
    particles: 900,
    tracks: 90,
    rain: 5200,
    mistSteps: 4,
    skyStep: 0.012,
  },
  mobile: {
    name: 'mobile',
    drawn: false,
    maxPixelRatio: 2,
    minPixelRatio: 1,
    startPixelRatio: 1.5,
    msaa: true,
    post: false,
    shadowSize: 1536,
    textureSize: 256,
    photoSize: 512,
    smallShadows: false,
    glows: 2,
    oceanN: 128,
    oceanCascades: [151.3, 17.9],
    oceanPatch: 16,
    oceanMinSpacing: 0.5,
    terrainSegments: 160,
    boulderDetail: 9,
    boulderShare: 0.45,
    treeDetail: 0.45,
    pebbles: 1.3,
    shrubs: 0.14,
    detailRange: 34,
    herbs: 6.5,
    herbRange: 40,
    litter: 1.7,
    cloudSize: 768,
    cloudSteps: 16,
    cloudBands: 24,
    ferns: 0.34,
    treeRange: 18,
    treeShade: 18,
    lodRange: 20,
    folkRange: 4.5,
    kin: 2,
    lifeRange: 36,
    shadowEvery: 2,
    particles: 360,
    tracks: 40,
    rain: 1800,
    mistSteps: 1,
    skyStep: 0.024,
  },
};

/** Le style Dessin garde les réglages de la machine ; les brins d'herbe sont de vrais brins, plus proches et plus serrés. */
const drawing = (base: Quality): Quality => ({ ...base, name: 'dessin', drawn: true, herbs: base.smallShadows ? 11 : 8, herbRange: base.smallShadows ? 42 : 30, mistSteps: 1, litter: base.litter * 0.4 });
const qualityOf = (name: QualityName): Quality => (name === 'dessin' ? drawing(QUALITIES[isTouch ? 'mobile' : 'pc']) : QUALITIES[name]);

const STORAGE_KEY = 'funn.quality';

export const isTouch = matchMedia('(pointer: coarse)').matches;

function isQualityName(v: string | null): v is QualityName {
  return v !== null && Object.hasOwn(QUALITY_NAMES, v);
}

/** Priorité : ?q=pc|mobile|dessin, puis le choix enregistré, puis la détection. */
export function pickQuality(): Quality {
  const fromUrl = new URLSearchParams(location.search).get('q');
  if (isQualityName(fromUrl)) return qualityOf(fromUrl);
  const saved = readSaved();
  if (saved) return qualityOf(saved);
  return QUALITIES[isTouch ? 'mobile' : 'pc'];
}

function readSaved(): QualityName | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isQualityName(v) ? v : null;
  } catch {
    return null; // stockage bloqué (navigation privée)
  }
}

/** Les ressources GPU sont dimensionnées au démarrage : changer de niveau recharge la page. */
export function switchQuality(to: QualityName): void {
  try {
    localStorage.setItem(STORAGE_KEY, to);
  } catch {
    /* l'URL suffit */
  }
  const url = new URL(location.href);
  url.searchParams.set('q', to);
  location.href = url.href;
}
