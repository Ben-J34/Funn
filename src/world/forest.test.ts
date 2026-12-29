import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SHAPES, plantJungle, rankOf } from './forest';
import { Plots } from './plots';
import { TREES } from './plants';
import { heightAt, jungle, shoreZ, slopeAt } from './terrain';

const wild = plantJungle([], []);

describe('la jungle', () => {
  it('garde les pins en tête, et pousse toujours aux mêmes endroits', () => {
    expect(wild.slice(0, TREES.length).every((t) => t.species === 'pin')).toBe(true);
    expect(plantJungle([], [])).toEqual(wild);
    expect(wild.length).toBeGreaterThan(200);
  });

  it('laisse la plage et l’endroit du réveil dégagés', () => {
    const z = shoreZ(0) - 9;
    for (const t of wild) {
      expect(heightAt(t.x, t.z)).toBeGreaterThan(1.4);
      expect(Math.hypot(t.x, t.z - z)).toBeGreaterThan(4);
    }
  });

  it('laisse passer entre les troncs', () => {
    wild.forEach((a, i) => wild.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius).toBeGreaterThan(0.8)));
  });

  it('garde des clairières où bâtir', () => {
    let clear = 0;
    for (let x = -40; x <= 40; x += 2) for (let z = -40; z <= 40; z += 2) {
      if (heightAt(x, z) > 1.5 && slopeAt(x, z) < 0.4 && jungle(x, z, heightAt(x, z)) < 0.1 && !wild.some((t) => Math.hypot(t.x - x, t.z - z) < 1.9)) clear++;
    }
    expect(clear).toBeGreaterThan(40);
  });

  it('ne pousse pas sur un abri, et ne déplace pas les autres arbres', () => {
    const t = wild[40], around = plantJungle([], [{ x: t.x, z: t.z }]);
    expect(around.some((o) => o.x === t.x && o.z === t.z)).toBe(false);
    expect(wild.filter((o) => around.some((k) => k.x === o.x && k.z === o.z)).length).toBe(around.length);
  });
});

it('trouve un tronc voisin comme si on les regardait tous', () => {
  const plots = new Plots(wild);
  for (let i = 0; i < 4000; i++) {
    const x = Math.sin(i * 1.7) * 90, z = Math.cos(i * 2.3) * 90, r = 0.1 + (i % 20) / 10;
    expect(plots.near(x, z, r)).toBe(wild.some((t) => Math.hypot(t.x - x, t.z - z) < r + t.radius));
  }
});

describe('les trois finesses d’un arbre', () => {
  /** Points des feuilles, une fois achevé le passage à la finesse `to` : même calcul que le shader. */
  const leaves = (species: keyof typeof SHAPES, level: number, to: number): THREE.Vector3[] => {
    const g = SHAPES[species].build(level).build('feuilles'), { position, root } = g.attributes, out: THREE.Vector3[] = [];
    for (const i of new Set(g.index!.array)) {
      const w = root.getW(i), rank = Math.floor(w), grow = w - rank;
      if (rank < to) continue;
      const pivot = new THREE.Vector3(root.getX(i), root.getY(i), root.getZ(i));
      out.push(new THREE.Vector3().fromBufferAttribute(position, i).sub(pivot).multiplyScalar(1 + grow * [0, 0.5, 1][to]).add(pivot));
    }
    return out;
  };

  it.each(Object.keys(SHAPES) as (keyof typeof SHAPES)[])('%s : la cime ne bouge pas quand on en change', (species) => {
    for (const to of [1, 2]) {
      const before = leaves(species, to - 1, to), after = leaves(species, to, to);
      expect(after.length).toBeGreaterThan(20);
      // Chaque pointe de la version légère a son double dans la précédente, à un pli de feuille près.
      for (const p of after) expect(Math.min(...before.map((q) => q.distanceTo(p)))).toBeLessThan(0.3);
      const a = new THREE.Box3().setFromPoints(before), b = new THREE.Box3().setFromPoints(after);
      expect(a.min.distanceTo(b.min)).toBeLessThan(0.3);
      expect(a.max.distanceTo(b.max)).toBeLessThan(0.3);
    }
  });

  it.each(Object.keys(SHAPES) as (keyof typeof SHAPES)[])('%s : le tronc est plein, son écorce regarde dehors', (species) => {
    for (const level of [0, 1, 2]) {
      const g = SHAPES[species].build(level).build('bois'), { position, normal } = g.attributes, i = g.index!, at = (k: number) => new THREE.Vector3().fromBufferAttribute(position, i.getX(k));
      let out = 0, all = 0;
      for (let k = 0; k < i.count; k += 3) {
        const a = at(k), face = at(k + 1).sub(a).cross(at(k + 2).sub(a));
        if (face.length() < 1e-7) continue;
        all++;
        if (face.dot(new THREE.Vector3().fromBufferAttribute(normal, i.getX(k))) > 0) out++;
      }
      expect(out / all).toBeGreaterThan(0.94);
    }
  });

  it('garde des lames réparties, celles de loin parmi celles de près', () => {
    for (const per of [[14, 6, 3], [10, 5, 3], [11, 6, 3]] as [number, number, number][]) {
      const ranks = Array.from({ length: per[0] }, (_, k) => rankOf(k, ...per));
      expect(ranks.filter((r) => r > 0).length).toBe(per[1]);
      expect(ranks.filter((r) => r > 1).length).toBe(per[2]);
    }
  });
});
