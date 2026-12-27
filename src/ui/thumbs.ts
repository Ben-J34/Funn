import * as THREE from 'three/webgpu';
import type { Matter } from '../craft/matter';
import type { Items } from '../world/items';

const SIZE = 128;

/**
 * Vignettes du sac : chaque objet est photographié une fois par le moteur du jeu, donc même une
 * création inattendue a son image. Au plus une photo par image affichée.
 */
export class Thumbs {
  private readonly done = new Map<string, string>();
  private readonly queue = new Map<string, Matter>();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  private readonly target = new THREE.RenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  private readonly canvas = document.createElement('canvas');
  private busy = false;

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly items: Items, private readonly flipped: boolean) {
    const key = new THREE.DirectionalLight(0xfff0dc, 3.4), rim = new THREE.DirectionalLight(0xa8c4d8, 1.5);
    key.position.set(-1.5, 3, 2);
    rim.position.set(2, 1, -2);
    this.scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0xc4d2da, 0x6a5b48, 1.5));
    // En altitude : les matériaux s'assombrissent au ras de l'eau.
    this.scene.position.y = 20;
    this.canvas.width = this.canvas.height = SIZE;
  }

  /** Pose l'image d'un objet sur `el`, tout de suite ou dès qu'elle est prête. */
  paint(el: HTMLElement, matter: Matter): void {
    el.dataset.thumb = matter.key;
    const url = this.done.get(matter.key);
    if (url) el.style.backgroundImage = `url(${url})`;
    else this.queue.set(matter.key, matter);
  }

  /** À appeler après le rendu de la scène. */
  tick(): void {
    if (this.busy) return;
    const next = this.queue.entries().next().value;
    if (!next) return;
    this.queue.delete(next[0]);
    this.busy = true;
    this.shoot(next[1])
      .then((url) => {
        this.done.set(next[0], url);
        document.querySelectorAll<HTMLElement>('[data-thumb]').forEach((el) => {
          if (el.dataset.thumb === next[0]) el.style.backgroundImage = `url(${url})`;
        });
      })
      .catch((err: unknown) => console.warn('Vignette impossible', err))
      .finally(() => (this.busy = false));
  }

  private async shoot(matter: Matter): Promise<string> {
    const { renderer, scene, camera, target } = this;
    const object = this.items.mesh(matter);
    object.traverse((o) => (o.castShadow = o.receiveShadow = false));
    // Les objets longs se présentent en diagonale.
    object.rotation.set(0, 0.5, matter.plan ? 0.62 : 0.12, 'ZYX');
    scene.add(object);
    scene.updateMatrixWorld(true);
    const ball = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
    camera.position.copy(ball.center).add(new THREE.Vector3(0, 0.5, 1).normalize().multiplyScalar(ball.radius / Math.sin((12 * Math.PI) / 180) * (matter.plan ? 0.74 : 0.86)));
    camera.lookAt(ball.center);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(before);
    scene.remove(object);

    const raw = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE)) as unknown as Uint16Array;
    const ctx = this.canvas.getContext('2d')!, image = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) {
      const from = (this.flipped ? SIZE - 1 - y : y) * SIZE;
      for (let x = 0; x < SIZE; x++) {
        const i = (from + x) * 4, o = (y * SIZE + x) * 4, a = Math.min(1, THREE.DataUtils.fromHalfFloat(raw[i + 3]));
        for (let c = 0; c < 3; c++) {
          const v = THREE.DataUtils.fromHalfFloat(raw[i + c]) / Math.max(a, 0.01);
          image.data[o + c] = 255 * Math.pow(v / (v + 0.42), 0.62) * 1.12;
        }
        image.data[o + 3] = a * 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return this.canvas.toDataURL();
  }
}
