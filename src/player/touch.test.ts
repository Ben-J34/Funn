import { expect, it } from 'vitest';
import { roomTo, strides } from './touch';

it('laisse courir d’où que le pouce parte', () => {
  // Posé au milieu, puis à trois centimètres, puis au ras du bord gauche d'un téléphone de 390 sur 844.
  for (const x of [120, 60, 38]) for (const [dx, dy] of [[-1, 0], [0, -1], [1, 0], [-1, -1], [0, 1]]) {
    const y = 780, room = roomTo(x, y, dx, dy, 390, 844), reach = Math.min(room, 90);
    expect(strides(reach, room, false), `${x} ${dx},${dy}`).toBe(true);
  }
});

it('ne court pas pour un petit geste, et ne lâche pas la course pour un tremblement', () => {
  expect(strides(30, 300, false)).toBe(false);
  expect(strides(56, 300, false)).toBe(true);
  expect(strides(44, 300, true)).toBe(true);
  expect(strides(30, 300, true)).toBe(false);
});
