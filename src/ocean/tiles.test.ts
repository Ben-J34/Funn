import { expect, it } from 'vitest';
import { heightAt } from '../world/terrain';
import { selectTiles, under } from './tiles';

it('ne dessine pas la mer sous la terre, et la garde partout où elle se voit', () => {
  const all = selectTiles(0, 3, 60, 8, 24), buried = (x: number, z: number, size: number) => under(heightAt, x, z, size), some = selectTiles(0, 3, 60, 8, 24, undefined, buried);
  expect(some.count).toBeLessThan(all.count);
  // Au large, rien n'est jamais caché ; au sommet de l'île, si.
  expect(under(heightAt, 300, 300, 32)).toBe(false);
  let checked = 0;
  for (let x = -120; x <= 120; x += 8) for (let z = -120; z <= 120; z += 8) {
    if (!under(heightAt, x, z, 16)) continue;
    checked++;
    for (const [dx, dz] of [[8, 8], [1, 1], [15, 1], [1, 15], [15, 15]]) expect(heightAt(x + dx, z + dz)).toBeGreaterThan(0);
  }
  expect(checked).toBeGreaterThan(5);
});
