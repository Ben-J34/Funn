import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandRig } from './handRig';

let rig: HandRig;
beforeAll(async () => {
  const file = readFileSync(new URL('../assets/bras/bras.glb', import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, '');
  let mesh: THREE.SkinnedMesh | undefined;
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  rig = new HandRig(mesh!);
});

/** Écart (mm) de chaque point de la peau à un manche de rayon `r`, main refermée dessus. */
function gaps(r: number): number[] {
  rig.pose(rig.close(r));
  const { position, limb } = rig.geometry.attributes, c = rig.hollow(r);
  return Array.from({ length: position.count }, (_, i) => (limb.getW(i) > 0.9 ? (Math.hypot(position.getX(i) - c.x, position.getZ(i) - c.z) - r) * 1000 : Infinity)).filter(Number.isFinite);
}

describe('prise de la main', () => {
  it.each([0.008, 0.011, 0.016, 0.022, 0.03, 0.036])('touche un manche de rayon %f sans le traverser', (r) => {
    const all = gaps(r), sunk = all.filter((g) => g < -3).length / all.length;
    expect(Math.min(...all)).toBeLessThan(1);
    expect(sunk).toBeLessThan(0.02);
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
