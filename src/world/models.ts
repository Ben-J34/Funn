import * as THREE from 'three/webgpu';
import { float, normalMap, texture, uv, vec2, vec3 } from 'three/tsl';
import type { SkinMaps } from '../player/skin';
import type { N } from './tsl';

/** Modèle scanné (Poly Haven, CC0), allégé par `tools/modeles.py`. */
export interface Model { geo: THREE.BufferGeometry; map: THREE.Texture; relief: THREE.Texture }
type Scan = 'pierre' | 'silex' | 'coquillage' | 'tronc' | 'chablis' | 'souche' | 'chicot';
/** `main` (le bras du joueur) garde ses os : `HandRig` les plie ; `peau` va avec. */
export type Models = Partial<Record<Scan, Model>> & { main?: THREE.SkinnedMesh; peau?: SkinMaps; /** Blocs scannés, forme seule. */ rochers?: THREE.BufferGeometry[] };

const FILES = import.meta.glob('../assets/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const ARM = import.meta.glob('../assets/bras/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Image de la peau du bras : deux fois plus fine que les autres photos, elle est toujours sous les yeux. */
async function skinMap(tag: 'c' | 'd', size: number): Promise<THREE.Texture> {
  const t = new THREE.Texture(await createImageBitmap(await (await fetch(ARM[`../assets/bras/peau.${tag}${size}.webp`])).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  t.colorSpace = tag === 'c' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Les attributs voyagent en entiers courts, mis à l'échelle par le nœud : on les rend en mètres, prêts à fusionner. */
function plainGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const from = mesh.geometry, geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = from.getAttribute(name);
    if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    geo.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  const index = from.getIndex()!;
  geo.setIndex(Array.from({ length: index.count }, (_, i) => index.getX(i)));
  mesh.updateWorldMatrix(true, false);
  return geo.applyMatrix4(mesh.matrixWorld);
}

/** Un modèle qui manque n'empêche pas de jouer : la forme calculée prend sa place. */
export async function loadModels(photoSize: number): Promise<Models> {
  const models: Models = {};
  try {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'),
    ]);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const arm = Promise.all([skinMap('c', photoSize * 2), skinMap('d', photoSize * 2)]).then(([c, d]) => { models.peau = { c, d }; }, (e) => console.warn('Peau absente', e));
    await Promise.all(Object.entries({ ...FILES, '../assets/main.glb': ARM['../assets/bras/bras.glb'] }).map(async ([path, url]) => {
      const name = path.match(/(\w+)\.glb$/)![1] as Scan | 'main';
      try {
        let mesh: THREE.Mesh | undefined;
        (await loader.loadAsync(url)).scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
        if (name === 'main') {
          models.main = mesh as THREE.SkinnedMesh;
          return;
        }
        if (name.startsWith('rocher')) {
          (models.rochers ??= [])[Number(name.slice(6)) - 1] = plainGeometry(mesh!);
          return;
        }
        const m = mesh!.material as THREE.MeshStandardMaterial;
        models[name] = { geo: plainGeometry(mesh!), map: m.map!, relief: m.normalMap! };
      } catch (e) {
        console.warn('Modèle absent', name, e);
      }
    }));
    await arm;
  } catch (e) {
    console.warn('Modèles absents', e);
  }
  models.rochers = models.rochers?.filter(Boolean);
  return models;
}

/** Matière d'un modèle scanné, teintée pour la palette de l'île ; `keep` : part gardée de ses couleurs ; `soft` : finesses à sauter, quand un autre grain la recouvre. */
export function scanMaterial(model: Model, tint: [number, number, number], keep: number, roughness: number, relief = 1, soft = 0, drawn = false): THREE.MeshStandardNodeMaterial {
  // En dessin, la photo n'est plus qu'un lavis : ses plus fines finesses sont sautées et son relief s'efface.
  const m = new THREE.MeshStandardNodeMaterial({ roughness }), shot: N = texture(model.map, uv()), blur = drawn ? 3 : soft, c: N = (blur ? shot.bias(blur) : shot).rgb.mul(drawn ? 1.5 : 1);
  const grey: N = c.dot(vec3(0.3, 0.59, 0.11));
  m.colorNode = vec3(grey).mul(float(1).sub(keep)).add(c.mul(keep)).mul(vec3(...tint));
  m.normalNode = normalMap(texture(model.relief, uv()), vec2(drawn ? relief * 0.45 : relief));
  return m;
}
