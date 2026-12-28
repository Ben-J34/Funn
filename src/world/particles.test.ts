import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Quality } from '../core/quality';
import { Particles } from './particles';
import type { Textures } from './textures';

const make = (n: number) => new Particles({ particles: n } as Quality, { noise: new THREE.Texture() } as unknown as Textures);
const shape = (p: Particles) => p.mesh.geometry as THREE.InstancedBufferGeometry;
const store = (p: Particles) => (shape(p).getAttribute('birth') as THREE.InterleavedBufferAttribute).data;
const at = new THREE.Vector3(3, 1, -2);

describe('particules', () => {
  it('reprennent toujours la même réserve : les plus anciennes cèdent leur place', () => {
    const p = make(20), kept = store(p).array;
    for (let i = 0; i < 30; i++) { p.burst('poussiere', at, 7); p.update(0.016); }
    expect(store(p).array).toBe(kept);
    expect(kept.length).toBe(20 * 24);
    expect(shape(p).instanceCount).toBe(20);
    expect([...kept].every(Number.isFinite)).toBe(true);
  });

  it('n’envoient à la carte graphique que les nouvelles venues', () => {
    const p = make(50);
    p.burst('etincelle', at, 4);
    expect(store(p).updateRanges.reduce((n, r) => n + r.count, 0)).toBe(4 * 24);
    store(p).clearUpdateRanges();
    p.update(0.016);
    expect(store(p).updateRanges.length).toBe(0);
  });

  it('diffèrent par la taille, l’angle et la rotation', () => {
    const p = make(40), form = shape(p).getAttribute('form'), air = shape(p).getAttribute('air');
    p.burst('poussiere', at, 40);
    for (const read of [(i: number) => form.getX(i), (i: number) => air.getZ(i), (i: number) => air.getW(i)]) {
      const seen = Array.from({ length: 40 }, (_, i) => read(i));
      expect(new Set(seen).size).toBeGreaterThan(35);
    }
  });

  it('ne coûtent plus rien une fois éteintes', () => {
    const p = make(30);
    p.burst('etincelle', at, 9);
    p.update(0.016);
    expect(shape(p).instanceCount).toBe(30);
    for (let i = 0; i < 90; i++) p.update(0.05);
    expect(shape(p).instanceCount).toBe(0);
  });
});
