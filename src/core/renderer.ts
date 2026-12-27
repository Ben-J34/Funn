import * as THREE from 'three/webgpu';
import { builtinAOContext, mix, mrt, normalView, pass, saturation, screenUV, smoothstep, vec3, vec4 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { N } from '../world/tsl';
import type { Quality } from './quality';

export type Backend = 'WebGPU' | 'WebGL2';

export interface View {
  renderer: THREE.WebGPURenderer;
  backend: Backend;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /** À appeler à chaque mesure de FPS : baisse la résolution si la machine peine durablement. */
  adapt(fps: number): void;
}

/** Calque de ce que l'occlusion ambiante ignore : herbe, feuilles, menus objets. Elle les redessinerait pour rien. */
export const DETAIL = 1;

/** Sous ce débit pendant trois secondes, on réduit la résolution, jamais en dessous du minimum. */
const COMFORT_FPS = 45;
const MIN_PIXEL_RATIO = 0.7;

/** Crée le moteur de rendu. Three bascule seul en WebGL2 sans WebGPU ; ?gl=1 force ce repli. */
export async function createView(canvas: HTMLCanvasElement, q: Quality): Promise<View> {
  const forceWebGL = new URLSearchParams(location.search).has('gl');
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: q.msaa,
    forceWebGL,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  await renderer.init();

  const isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  let pipeline: THREE.RenderPipeline | null = null;
  let slow = 0;

  return {
    renderer,
    backend: isWebGPU ? 'WebGPU' : 'WebGL2',
    adapt(fps) {
      slow = fps < COMFORT_FPS ? slow + 1 : 0;
      const ratio = renderer.getPixelRatio();
      if (slow < 6 || ratio <= MIN_PIXEL_RATIO) return;
      slow = 0;
      renderer.setPixelRatio(Math.max(MIN_PIXEL_RATIO, ratio * 0.85));
    },
    render(scene, camera) {
      if (!q.post) {
        renderer.render(scene, camera);
        return;
      }
      if (!pipeline) {
        pipeline = new THREE.RenderPipeline(renderer);
        // Occlusion ambiante : profondeur et normales des seuls objets opaques, à demi-résolution.
        const pre = pass(scene, camera, { samples: 0 });
        pre.transparent = false;
        pre.setResolutionScale(0.5);
        pre.setMRT(mrt({ output: normalView }));
        // Une seule matière pour tous, sans texture ni éclairage : seules la forme et la normale comptent.
        pre.overrideMaterial = new THREE.MeshNormalNodeMaterial({ side: THREE.DoubleSide });
        pre.setLayers(new THREE.Layers());
        const shade: N = ao(pre.getTextureNode('depth'), pre.getTextureNode(), camera);
        shade.radius.value = 0.7;
        shade.scale.value = 1.25;

        const main = pass(scene, camera);
        // Elle n'assombrit que la lumière indirecte : le soleil direct a déjà ses ombres.
        main.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
        const color: N = main.getTextureNode('output');
        const lit: N = color.rgb.add((bloom(color, 0.2, 0.6, 0.95) as N).rgb);
        const edge: N = smoothstep(0.35, 0.95, screenUV.sub(0.5).length());
        const graded: N = saturation(lit, 1.08).mul(mix(vec3(1), vec3(0.72, 0.75, 0.8), edge));
        pipeline.outputNode = vec4(graded, 1);
      }
      pipeline.render();
    },
  };
}
