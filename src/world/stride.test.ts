import { expect, it } from 'vitest';
import { Stride, type Leg, type Limbs, type Pose, type Spot } from './stride';

const limbs: Limbs = { hip: [0.9, 0], knee: [0.48, 0.02], ankle: [0.07, -0.02], ball: [0.02, 0.1], width: 0.1 };
const turn = ([y, z]: number[], a: number) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
/** Cheville, talon et plante retrouvés en suivant les os, de profil, à partir des rotations rendues. */
function joints(p: Pose, leg: Leg) {
  const { hip, knee, ankle, ball } = limbs, add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1]], sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]];
  const k = add([hip[0] - p.sink, hip[1]], turn(sub(knee, hip), leg.thigh)), a = add(k, turn(sub(ankle, knee), leg.thigh + leg.shin)), tilt = leg.thigh + leg.shin + leg.foot;
  return { ankle: a, ball: add(a, turn(sub(ball, ankle), tilt)), heel: add(a, turn([-ankle[0], -0.04], tilt)), tilt };
}
const DT = 1 / 60;
/** Marche selon une allure et un cap qui changent avec le temps. */
function walk(seconds: number, pace: (t: number) => number, yaw: (t: number) => number, each: (p: Pose, at: Spot, t: number, s: Stride) => void, floor?: (x: number, z: number) => number) {
  const s = new Stride(limbs, 1.1), at: Spot = { x: 0, z: 0, yaw: yaw(0) };
  s.stand(at);
  for (let t = 0; t < seconds; t += DT) {
    at.yaw = yaw(t);
    at.x += Math.sin(at.yaw) * pace(t) * DT;
    at.z += Math.cos(at.yaw) * pace(t) * DT;
    s.update(DT, at);
    each(s.pose(DT, floor), at, t, s);
  }
}
/** Démarre, marche, s'arrête. */
const stroll = (t: number) => Math.min(1.05, t * 1.2, Math.max(0, (6 - t) * 0.9));

it('ne fait pas glisser un pied posé, même en tournant, en partant ou en s’arrêtant', () => {
  for (const yaw of [() => 0, (t: number) => 0.7 * Math.sin(t)]) {
    const last: (Spot | null)[] = [null, null];
    walk(8, stroll, yaw, (_p, _at, _t, s) => s.feet.forEach((f, i) => {
      if (f.t === null && last[i]) expect(Math.hypot(f.x - last[i]!.x, f.z - last[i]!.z)).toBeLessThan(0.004);
      last[i] = f.t === null ? { x: f.x, z: f.z, yaw: f.yaw } : null;
    }));
  }
  // Et l'os suit : de profil, la plante reste où le pied est cloué.
  let slip = 0, before: number | null = null;
  walk(5, stroll, () => 0, (p, at, t, s) => {
    const j = joints(p, p.left), z = at.z + j.ball[1], flat = p.left.down && Math.abs(j.tilt) < 0.02 && t > 1.5 && s.feet[0].t === null;
    if (flat && before !== null) slip = Math.max(slip, Math.abs(z - before));
    before = flat ? z : null;
  });
  expect(slip).toBeLessThan(0.004);
});

it('garde toujours un pied au sol, et rien ne saute d’une image à l’autre', () => {
  let before: Pose | null = null, rate: Record<string, number> = {};
  walk(8, stroll, (t) => 0.5 * Math.sin(t * 0.8), (p) => {
    expect(p.left.down || p.right.down).toBe(true);
    expect(p.sink).toBeLessThan(0.09);
    for (const k of ['left', 'right'] as const) {
      const j = joints(p, p[k]);
      expect(j.heel[0]).toBeGreaterThan(-0.022);
      expect(j.ball[0]).toBeGreaterThan(limbs.ball[0] - 0.022);
      // Le genou ne plie jamais à l'envers.
      expect(p[k].shin).toBeGreaterThan(-0.12);
      if (before) for (const b of ['thigh', 'shin', 'foot'] as const) {
        const v = p[k][b] - before[k][b], was = rate[k + b] ?? 0;
        expect(Math.abs(v), b).toBeLessThan(0.17);
        // L'élan non plus ne change pas d'un coup : c'est cela qui paraît saccadé.
        expect(Math.abs(v - was), b).toBeLessThan(0.08);
        rate[k + b] = v;
      }
    }
    if (before) expect(Math.abs(p.sink - before.sink)).toBeLessThan(0.006);
    before = p;
  });
});

it('ramène ses pieds sous lui en s’arrêtant, et piétine pour pivoter', () => {
  let feet = 9, steps = 0, was = false;
  walk(9, stroll, (t) => (t < 7 ? 0 : Math.min(1.6, (t - 7) * 1.7)), (_p, at, t, s) => {
    feet = Math.max(...s.feet.map((f, i) => Math.hypot(f.x - at.x - (i ? -0.1 : 0.1) * Math.cos(at.yaw), f.z - at.z + (i ? -0.1 : 0.1) * Math.sin(at.yaw))));
    if (t > 6.9 && t < 7) expect(feet).toBeLessThan(0.1);
    const up = s.feet.some((f) => f.t !== null);
    if (t > 7 && up && !was) steps++;
    was = up;
  });
  expect(feet).toBeLessThan(0.1);
  expect(steps).toBeGreaterThanOrEqual(2);
});

it('fait des pas plus courts quand il va lentement', () => {
  const long = (v: number) => {
    let steps = 0, was = true;
    walk(12, () => v, () => 0, (p) => {
      if (p.left.down && !was) steps++;
      was = p.left.down;
    });
    return (12 * v) / steps;
  };
  expect(long(0.5)).toBeLessThan(long(1.1) * 0.8);
  expect(long(0.5)).toBeGreaterThan(0.5);
});

it('pose chaque pied à la hauteur du sol', () => {
  const s = new Stride(limbs, 1.1);
  s.stand({ x: 0, z: 0, yaw: 0 });
  let p = s.pose(0);
  for (let i = 0; i < 60; i++) p = s.pose(DT, (x) => (x > 0 ? 0.12 : -0.05));
  expect(Math.abs(joints(p, p.left).ankle[0] - limbs.ankle[0] - 0.12)).toBeLessThan(0.02);
  expect(Math.abs(joints(p, p.right).ankle[0] - limbs.ankle[0] + 0.05)).toBeLessThan(0.02);
});

it('se tient sur une jambe à l’arrêt, change d’appui sans glisser, et penche le bassin sans allonger la jambe', () => {
  const s = new Stride(limbs, 1.1), at: Spot = { x: 0, z: 0, yaw: 0 }, last: (Spot | null)[] = [null, null];
  s.stand(at);
  for (let t = 0; t < 8; t += DT) {
    s.ease = t < 4 ? 1 : -1;
    s.update(DT, at);
    const p = s.pose(DT, () => 0, 0, 0, s.ease * 0.03, s.ease * 0.06);
    s.feet.forEach((f, i) => {
      if (f.t === null && last[i]) expect(Math.hypot(f.x - last[i]!.x, f.z - last[i]!.z)).toBeLessThan(0.004);
      last[i] = f.t === null ? { x: f.x, z: f.z, yaw: f.yaw } : null;
    });
    for (const leg of [p.left, p.right]) expect(Object.values(leg).every((v) => typeof v === 'boolean' || Number.isFinite(v))).toBe(true);
    // Le pied libre passe devant l'autre, et s'ouvre.
    if (t > 3.5 && t < 4) expect([s.feet[1].z > s.feet[0].z + 0.04, s.feet[1].yaw < -0.1]).toEqual([true, true]);
  }
  expect(s.feet[0].z).toBeGreaterThan(s.feet[1].z + 0.04);
});

it('garde les pieds au sol quand on s’accroupit, bassin reculé', () => {
  for (const crouch of [0.1, 0.25, 0.4, 0.5]) {
    const s = new Stride(limbs, 1.1), at: Spot = { x: 0, z: 0, yaw: 0 };
    s.stand(at);
    s.update(DT, at);
    const p = s.pose(0, () => 0, crouch, crouch * 0.42), a = joints(p, p.left);
    expect(a.ankle[0], `${crouch}`).toBeCloseTo(limbs.ankle[0], 2);
    expect(a.ankle[1] - crouch * 0.42).toBeCloseTo(limbs.ankle[1], 2);
    expect(p.left.shin).toBeGreaterThan(0);
  }
});
