import { expect, it } from 'vitest';
import { add, dot, follow, long, reach, unit, type Bent, type Quat, type Rig, type V3 } from './reach';
import { goalOf, handAt, score, SIGNS, bodyAt, type Frame, type Gesture } from './signs';
import { MANNER, Weight, bearingOf } from './bearing';

/** Un corps ordinaire, aux mesures prises sur le pêcheur. */
const rig = (side: 1 | -1): Rig => ({ side, collar: [0.03 * side, 0.2, 0.02], shoulder: [0.17 * side, 0.21, -0.02], elbow: [0.24 * side, -0.05, -0.03], wrist: [0.28 * side, -0.31, 0.02], knuckles: [0.01 * side, -0.09, 0.01], tip: [0.02 * side, -0.17, 0.02], palm: [-side, 0, 0] });
const arm = long(add(rig(1).elbow, rig(1).shoulder, -1)) + long(add(rig(1).wrist, rig(1).elbow, -1));
const frame: Frame = { arm, marks: { epaules: [0, 0.21, -0.02], bouche: [0, 0.39, 0.13], front: [0, 0.5, 0.12], oreille: [0.085, 0.45, 0.02], coeur: [-0.035, 0.1, 0.13], ventre: [0.02, -0.14, 0.13], cou: [0.02, 0.24, 0.07], hanche: [0.17, -0.21, 0.03] } };
const angle = (a: Quat, b: Quat) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const BONES = ['collar', 'upper', 'fore', 'roll', 'wrist'] as const;

it('mène la main où on la demande, des deux côtés, coude du bon côté et poignet jamais cassé', () => {
  for (const side of [1, -1] as const) for (const x of [-0.05, 0.15, 0.35]) for (const y of [-0.2, 0.1, 0.35]) for (const z of [0.25, 0.38]) {
    const r = rig(side), at: V3 = [x * side, y, z], b = reach(r, { at, touch: 1, palm: [-side, 0, 0], tip: [0, 0.4, 1], elbow: [0.6 * side, -1, -0.3] }), f = follow(r, b, 1);
    expect(long(add(f.at, at, -1)), `${side} ${at}`).toBeLessThan(0.07);
    // Le coude pend : jamais au-dessus de la ligne qui va de l'épaule à la main.
    expect(f.elbow[1]).toBeLessThan(Math.max(r.shoulder[1], y) + 0.02);
    expect(2 * Math.acos(Math.min(1, Math.abs(b.wrist[3])))).toBeLessThan(2);
  }
  // Demandée trop loin, la main se tend vers le lieu sans se détacher du bras.
  const far: V3 = [0.3, 0.3, 4], f = follow(rig(1), reach(rig(1), { at: far, touch: 1, palm: [0, -1, 0], tip: [0, 0, 1], elbow: [0.6, -1, 0] }), 1);
  expect(long(add(f.at, rig(1).shoulder, -1))).toBeLessThan(arm + 0.26);
  expect(dot(unit(add(f.at, rig(1).shoulder, -1)), unit(add(far, rig(1).shoulder, -1)))).toBeGreaterThan(0.95);
});

it('joue chaque geste d’un trait : la main suit, et rien ne saute d’une image à l’autre', () => {
  for (const name of Object.keys(SIGNS) as Gesture[]) {
    const s = score(name, frame), { seconds, keys } = SIGNS[name];
    expect(Math.max(...keys.map((k) => k.t + (k.stay ?? 0))), name).toBeLessThanOrEqual(seconds + 0.01);
    for (const [side, tracks] of [[-1, s.r], [1, s.l]] as const) {
      let moves = bodyAt(s, 0), was: Bent | null = null, off = 0, n = 0;
      for (let t = 0; t <= seconds; t += 1 / 60) {
        const now = bodyAt(s, t);
        for (const [k, v] of Object.entries(now)) {
          expect(Number.isFinite(v), `${name} ${k}`).toBe(true);
          expect(Math.abs(v - moves[k as keyof typeof now]), `${name} ${k} à ${t.toFixed(2)}`).toBeLessThan(k === 'squint' ? 0.4 : 0.12);
        }
        moves = now;
        if (!tracks) continue;
        const goal = goalOf(handAt(tracks, t), side), b = reach(rig(side), goal);
        for (const bone of BONES) {
          expect(b[bone].every(Number.isFinite), `${name} ${bone}`).toBe(true);
          if (was) expect(angle(b[bone], was[bone]), `${name} ${bone} ${side < 0 ? 'droite' : 'gauche'} à ${t.toFixed(2)}`).toBeLessThan(0.55);
        }
        was = b;
        off += long(add(follow(rig(side), b, goal.touch).at, goal.at, -1));
        n++;
      }
      if (n) expect(off / n, `${name} ${side}`).toBeLessThan(0.02);
    }
  }
});

it('donne à chacun son allure, et aux proches un air de famille sans les confondre', () => {
  const all = Object.keys(MANNER) as (keyof typeof MANNER)[], sight = all.map((w) => { const b = bearingOf(w, 1); return [b.stoop, b.swing, b.stance, b.sway, b.tempo, b.slouch].join(); });
  expect(new Set(sight).size).toBe(all.length);
  const a = bearingOf('proche-3-semeuse', 0.31), b = bearingOf('proche-4-semeuse', 0.77);
  expect(a).not.toEqual(b);
  for (const k of [a, b]) expect(Math.abs(k.sway - bearingOf('semeuse', 0).sway)).toBeLessThan(0.4);
});

it('donne du poids au corps : il arrive sans dépasser, quelle que soit la cadence', () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const w = new Weight();
    let last = 0;
    for (let t = 0; t < 3; t += dt) {
      const now = w.to(1, 4, dt);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      expect(now).toBeLessThanOrEqual(1 + 1e-6);
      last = now;
    }
    expect(last).toBeGreaterThan(0.99);
  }
});
