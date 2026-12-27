import { expect, it } from 'vitest';
import { Stride, type Leg, type Limbs, type Pose } from './stride';

const limbs: Limbs = { hip: [0.9, 0], knee: [0.48, 0.02], ankle: [0.07, -0.02], ball: [0.02, 0.1] };
const turn = ([y, z]: number[], a: number) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
/** Cheville, talon et plante retrouvés en suivant les os, à partir des rotations rendues. */
function joints(p: Pose, leg: Leg) {
  const { hip, knee, ankle, ball } = limbs, add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1]], sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]];
  const k = add([hip[0] - p.sink, hip[1]], turn(sub(knee, hip), leg.thigh)), a = add(k, turn(sub(ankle, knee), leg.thigh + leg.shin)), tilt = leg.thigh + leg.shin + leg.foot;
  return { ankle: a, ball: add(a, turn(sub(ball, ankle), tilt)), heel: add(a, turn([-ankle[0], -0.04], tilt)), tilt };
}

it('ne fait pas glisser un pied posé', () => {
  const s = new Stride(limbs, 1.12);
  let x = 0, slip = 0, last: { heel: number; ball: number } | null = null;
  for (let i = 0; i < 460; i++) {
    x += 1 / 60;
    s.advance(1 / 60, 1 / 60);
    const p = s.pose(), j = joints(p, p.left);
    if (i < 90) continue;
    const at = { heel: x + j.heel[1], ball: x + j.ball[1] };
    // On regarde le point d'appui : le talon tant que la pointe est levée, la plante ensuite.
    if (p.left.down && last) slip = Math.max(slip, j.tilt < -0.01 ? Math.abs(at.heel - last.heel) : Math.abs(at.ball - last.ball));
    last = p.left.down ? at : null;
  }
  expect(slip).toBeLessThan(0.004);
});

it('garde toujours un pied au sol, sous le corps, sans saut', () => {
  const s = new Stride(limbs, 1.12);
  let before = s.pose();
  for (let i = 0; i < 500; i++) {
    s.advance(1 / 60, i < 300 ? 1 / 60 : 0);
    const p = s.pose();
    expect(p.left.down || p.right.down).toBe(true);
    for (const k of ['left', 'right'] as const) {
      const j = joints(p, p[k]);
      // Ni le talon ni la plante ne s'enfoncent.
      expect(j.heel[0]).toBeGreaterThan(-0.006);
      expect(j.ball[0]).toBeGreaterThan(limbs.ball[0] - 0.006);
      // Le genou ne plie jamais à l'envers, et rien ne saute d'une image à l'autre.
      expect(p[k].shin).toBeGreaterThan(-0.12);
      for (const b of ['thigh', 'shin', 'foot'] as const) expect(Math.abs(p[k][b] - before[k][b])).toBeLessThan(0.16);
    }
    expect(p.sink).toBeLessThan(0.09);
    before = p;
  }
  expect(s.amount).toBe(0);
});

it('pose chaque pied à la hauteur du sol', () => {
  const s = new Stride(limbs, 1.12), p = s.pose((left) => (left ? 0.12 : -0.05));
  expect(joints(p, p.left).ankle[0]).toBeCloseTo(limbs.ankle[0] + 0.12, 3);
  expect(joints(p, p.right).ankle[0]).toBeCloseTo(limbs.ankle[0] - 0.05, 3);
});
