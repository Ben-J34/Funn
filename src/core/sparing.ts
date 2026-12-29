import { Object3D, type Scene } from 'three/webgpu';

let sweeping = false;
let taught = false;

/**
 * Three replace à chaque image tous les objets de la scène, même cachés : au village, trois sur quatre le sont (habitants au loin, objets
 * dessinés par lots). Ici, ce qui est caché attend d'être montré. Un appel direct, sur un objet ou avec `force`, fait toujours tout.
 */
export function sparing(scene: Scene): void {
  const proto = Object3D.prototype;
  if (!taught) {
    taught = true;
    const whole = proto.updateMatrixWorld;
    proto.updateMatrixWorld = function (this: Object3D, force?: boolean) {
      if (sweeping && !this.visible) {
        // Ce qui le porte a bougé : il faudra le replacer, même s'il ne se déplace jamais de lui-même.
        if (force) this.matrixWorldNeedsUpdate = true;
        return;
      }
      whole.call(this, force);
    };
  }
  scene.updateMatrixWorld = function (this: Scene, force?: boolean) {
    sweeping = !force;
    try {
      proto.updateMatrixWorld.call(this, force);
    } finally {
      sweeping = false;
    }
  };
}
