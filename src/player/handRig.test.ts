import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Vector3, type BufferAttribute, type SkinnedMesh } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandRig } from './handRig';

let rig: HandRig;
beforeAll(async () => {
  const file = readFileSync(new URL('../assets/bras/bras.glb', import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, '');
  let mesh: SkinnedMesh | undefined;
  scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh; });
  rig = new HandRig(mesh!);
});

/** Écart (mm) de chaque point des doigts à un manche de rayon `r`, main refermée dessus ; `pressed` : une fois la chair écrasée contre lui. */
function gaps(r: number, pressed: boolean): number[] {
  rig.pose(rig.close(r), pressed ? { radius: r } : undefined);
  const { position, limb } = rig.geometry.attributes, p = new Vector3();
  return Array.from({ length: position.count }, (_, i) => (limb.getW(i) > 0.9 ? rig.gap(p.fromBufferAttribute(position as BufferAttribute, i), r) * 1000 : Infinity)).filter(Number.isFinite);
}
const RADII = [0.008, 0.011, 0.016, 0.022, 0.03, 0.036];

describe('prise de la main', () => {
  it.each(RADII)('serre un manche de rayon %f : la chair cède un peu, l’os n’y entre pas', (r) => {
    const all = gaps(r, false), sunk = all.filter((g) => g < -5).length / all.length;
    expect(Math.min(...all)).toBeLessThan(1);
    expect(sunk).toBeLessThan(0.02);
  });

  it.each(RADII)('ne laisse aucune peau dans un manche de rayon %f', (r) => {
    expect(gaps(r, true).filter((g) => g < -r * 1000 * 0.1 - 0.5).length / gaps(r, true).length).toBeLessThan(0.005);
  });

  it.each([0.008, 0.011, 0.016])('fait le tour d’un manche de rayon %f', (r) => {
    // Du dos de la main au bout du doigt, chaque doigt tourne de plus d’un demi-tour.
    for (const f of rig.close(r).slice(0, 3)) expect(f[0] + f[1] + f[2]).toBeGreaterThan(2);
  });

  it('plie moins les doigts sur un objet plus gros', () => {
    const bend = (r: number) => rig.close(r).slice(0, 4).flat().reduce((a, b) => a + b);
    expect(bend(0.01)).toBeGreaterThan(bend(0.02));
    expect(bend(0.02)).toBeGreaterThan(bend(0.036));
  });

  it('passe d’une pose à l’autre sans saut', () => {
    const shut = rig.close(0.015);
    expect(HandRig.between(rig.open, shut, 0)).toEqual(rig.open);
    HandRig.between(rig.open, shut, 1).flat().forEach((a, i) => expect(a).toBeCloseTo(shut.flat()[i]));
  });
});
