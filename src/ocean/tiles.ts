import type { Frustum } from 'three';
import { Box3 } from 'three';

/** Demi-côté de la mer dessinée ; au-delà, la brume a tout avalé. */
export const SEA_HALF = 512;
export const MAX_TILES = 512;

/**
 * Quadtree CDLOD (principe repris de web-ocean) : tuiles fines près de l'œil, larges au loin.
 * Écrit (x, z, taille, niveau) par tuile. Le fondu entre niveaux se fait dans le vertex shader.
 */
const data = new Float32Array(MAX_TILES * 4);
const box = new Box3();

export function selectTiles(ex: number, ey: number, ez: number, minSize: number, range: number, frustum?: Frustum) {
  let count = 0;
  const visit = (x: number, z: number, size: number, level: number): void => {
    if (frustum) {
      // Marge : les vagues dépassent leur tuile au repos.
      box.min.set(x - 4, -5, z - 4);
      box.max.set(x + size + 4, 5, z + size + 4);
      if (!frustum.intersectsBox(box)) return;
    }
    const dx = Math.max(x - ex, 0, ex - x - size), dz = Math.max(z - ez, 0, ez - z - size);
    const near = Math.hypot(dx, ey, dz) < range * 2 ** (level - 1);
    if (level > 0 && near) {
      const h = size / 2;
      for (const [cx, cz] of [[x, z], [x + h, z], [x, z + h], [x + h, z + h]]) visit(cx, cz, h, level - 1);
      return;
    }
    if (count < MAX_TILES) data.set([x, z, size, level], count++ * 4);
  };
  const top = Math.log2(SEA_HALF / minSize);
  for (const [x, z] of [[-SEA_HALF, -SEA_HALF], [0, -SEA_HALF], [-SEA_HALF, 0], [0, 0]]) visit(x, z, SEA_HALF, top);
  return { data, count };
}
