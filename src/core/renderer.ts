import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Quality } from './quality';

export type Backend = 'WebGPU' | 'WebGL2';

export interface View {
  renderer: THREE.WebGPURenderer;
  backend: Backend;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
}

/** Crée le moteur de rendu. Three bascule seul en WebGL2 sans WebGPU ; ?gl=1 force ce repli. */
export async function createView(canvas: HTMLCanvasElement, q: Quality): Promise<View> {
  const forceWebGL = new URLSearchParams(location.search).has('gl');
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: q.msaa,
    forceWebGL,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  await renderer.init();

  const isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  let pipeline: THREE.RenderPipeline | null = null;

  return {
    renderer,
    backend: isWebGPU ? 'WebGPU' : 'WebGL2',
    render(scene, camera) {
      if (!q.post) {
        renderer.render(scene, camera);
        return;
      }
      if (!pipeline) {
        pipeline = new THREE.RenderPipeline(renderer);
        const color = pass(scene, camera).getTextureNode('output');
        pipeline.outputNode = color.add(bloom(color, 0.22, 0.6, 0.85));
      }
      pipeline.render();
    },
  };
}
