/**
 * Placer une main, le bras suit. Sans Three.js.
 * On dit où va la main, vers où regarde la paume et où pointent les doigts ; épaule, coude, avant-bras et poignet s'en déduisent,
 * dans les limites d'un vrai bras. Tout est compté dans le repère du buste : x vers sa gauche, y vers le haut, z devant.
 */
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];

const { hypot, sin, cos, acos, atan2, min, max, sqrt } = Math;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const long = (a: V3) => hypot(a[0], a[1], a[2]);
export const unit = (a: V3, or: V3 = [0, 1, 0]): V3 => {
  const l = long(a);
  return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : or;
};
/** Ce qui, dans `a`, est d'équerre avec `n`. */
const square = (a: V3, n: V3, or: V3): V3 => {
  const p = add(a, n, -dot(a, n));
  return long(p) > 1e-4 ? unit(p) : unit(add(or, n, -dot(or, n)), [1, 0, 0]);
};

export const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const back = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];
export const about = (n: V3, a: number): Quat => {
  const s = sin(a / 2);
  return [n[0] * s, n[1] * s, n[2] * s, cos(a / 2)];
};
export const turned = (q: Quat, v: V3): V3 => {
  const u: V3 = [q[0], q[1], q[2]], t = cross(u, v).map((x) => x * 2) as V3;
  return add(add(v, t, q[3]), cross(u, t));
};
/** Comme `rotation.set(x, y, z)` d'un os. */
export const euler = (x: number, y: number, z: number): Quat => mul(mul(about([1, 0, 0], x), about([0, 1, 0], y)), about([0, 0, 1], z));
export function slerp(a: Quat, b: Quat, k: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
  if (d < 0) [d, s] = [-d, -1];
  const t = acos(min(1, d)), [p, q] = d > 0.9995 ? [1 - k, k * s] : [sin((1 - k) * t) / sin(t), (sin(k * t) / sin(t)) * s];
  const r = a.map((v, i) => v * p + b[i] * q), l = hypot(...r);
  return r.map((v) => v / l) as Quat;
}
/** La rotation qui mène un couple (axe, côté) à un autre ; axe et côté d'équerre. */
function between(a: V3, h: V3, a2: V3, h2: V3): Quat {
  const c = cross(a, h), c2 = cross(a2, h2), m = (i: number, j: number) => a2[i] * a[j] + h2[i] * h[j] + c2[i] * c[j];
  const [m00, m11, m22] = [m(0, 0), m(1, 1), m(2, 2)], w = sqrt(max(0, 1 + m00 + m11 + m22)) / 2, x = sqrt(max(0, 1 + m00 - m11 - m22)) / 2, y = sqrt(max(0, 1 - m00 + m11 - m22)) / 2, z = sqrt(max(0, 1 - m00 - m11 + m22)) / 2;
  const sign = (v: number, by: number) => (by < 0 ? -v : v);
  // Le plus grand des quatre donne le signe des autres.
  if (w >= max(x, y, z)) return [sign(x, m(2, 1) - m(1, 2)), sign(y, m(0, 2) - m(2, 0)), sign(z, m(1, 0) - m(0, 1)), w];
  if (x >= max(y, z)) return [x, sign(y, m(1, 0) + m(0, 1)), sign(z, m(0, 2) + m(2, 0)), sign(w, m(2, 1) - m(1, 2))];
  if (y >= z) return [sign(x, m(1, 0) + m(0, 1)), y, sign(z, m(2, 1) + m(1, 2)), sign(w, m(0, 2) - m(2, 0))];
  return [sign(x, m(0, 2) + m(2, 0)), sign(y, m(2, 1) + m(1, 2)), z, sign(w, m(1, 0) - m(0, 1))];
}

/** Un bras au repos, mesuré sur le corps : où sont ses articulations, vers où regardent la paume et les doigts. */
export interface Rig { side: 1 | -1; collar: V3; shoulder: V3; elbow: V3; wrist: V3; /** De la base des doigts à leur bout, depuis le poignet. */ knuckles: V3; tip: V3; palm: V3 }
/** Ce que l'on demande : la main (paume à 0, bout des doigts à 1) en un point, la paume, les doigts et le coude dans une direction. */
export interface Goal { at: V3; touch: number; palm: V3; tip: V3; elbow: V3 }
/** Rotations locales des os : clavicule, bras, avant-bras, torsion de l'avant-bras, poignet. */
export interface Bent { collar: Quat; upper: Quat; fore: Quat; roll: Quat; wrist: Quat }

/** Un poignet ne plie pas au-delà, et un avant-bras ne tourne pas plus. */
const FOLD = 1.15, TWIST = 1.75;

export function reach(rig: Rig, goal: Goal, shrug = 0): Bent {
  const b = solve(rig, goal, shrug, null);
  // Le poignet a refusé de plier autant : la main garde sa place, c'est le bras qui se décale.
  return b.eased ? solve(rig, goal, shrug, b.hand) : b;
}
/** L'orientation de la main qui tourne ainsi sa paume et ses doigts. */
export const facing = ({ tip, palm }: Rig, goal: { palm: V3; tip: V3 }): Quat => between(unit(tip), square(palm, unit(tip), [1, 0, 0]), unit(goal.tip), square(goal.palm, unit(goal.tip), [0, 0, 1]));
/** À mi-chemin (`k`, de 0 à 1) entre une pose et ce que l'on demande : la main y va tout droit, en passant devant le corps, et le bras se plie en route. */
export function toward(rig: Rig, from: Bent, goal: Goal, k: number): Goal {
  const f = follow(rig, from, goal.touch), q = slerp(f.hand, facing(rig, goal), k), at = add(f.at, add(goal.at, f.at, -1), k);
  return { ...goal, at: [at[0], at[1], at[2] + Math.sin(Math.PI * k) * 0.07], palm: turned(q, rig.palm), tip: turned(q, rig.tip) };
}
function solve(rig: Rig, goal: Goal, shrug: number, settled: Quat | null): Bent & { hand: Quat; eased: boolean } {
  const { side, collar, shoulder, elbow, wrist, tip } = rig;
  const upperRest = add(elbow, shoulder, -1), foreRest = add(wrist, elbow, -1), l1 = long(upperRest), l2 = long(foreRest);
  const hand = facing(rig, goal);
  // Ce qui touche la cible : le creux de la paume, ou le bout des doigts.
  const touch = add(add([0, 0, 0], rig.knuckles, 0.75 * (1 - goal.touch)), tip, goal.touch), aim = add(goal.at, turned(settled ?? hand, touch), -1);
  // L'épaule accompagne : elle monte quand la main passe au-dessus d'elle, avance quand on tend le bras.
  const way = add(aim, shoulder, -1), far = min(1, long(way) / (l1 + l2)), dir0 = unit(way);
  const rise = max(0, dir0[1] + 0.25) * 0.36 * far + shrug * 0.3, front = (dir0[2] * 0.2 + max(0, -dir0[0] * side) * 0.12) * far;
  const lift = mul(about([0, 0, 1], rise * side), about([0, 1, 0], -front * side)), joint = add(collar, turned(lift, add(shoulder, collar, -1)));
  const to = add(aim, joint, -1), dir = unit(to, [0, -1, 0]), d = min((l1 + l2) * 0.995, max(Math.abs(l1 - l2) + 0.05, long(to)));
  const bulge = square(goal.elbow, dir, [side, 0, -1]), a = acos(max(-1, min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const upper = add(dir.map((v) => v * cos(a)) as V3, bulge, sin(a)), fore = unit(add(dir.map((v) => v * d) as V3, upper, -l1)), hinge = cross(dir, bulge);
  const X: V3 = [1, 0, 0], u0 = unit(upperRest), f0 = unit(foreRest);
  const qUpper = between(u0, square(X, u0, X), upper, square(hinge, upper, X)), qFore = between(f0, square(X, f0, X), fore, square(hinge, fore, X));
  // Le poignet : la torsion se fait dans l'avant-bras, le reste plie, sans jamais se casser.
  let q = mul(back(qFore), hand);
  // À un demi-tour, on ne sait plus de quel côté tordre : on y renonce peu à peu, plutôt que de sauter d'un côté à l'autre.
  if (q[3] < 0) q = q.map((v) => -v) as Quat;
  const twist = 2 * atan2(dot([q[0], q[1], q[2]], f0), q[3]), held = max(-TWIST, min(TWIST, twist)) * min(1, (Math.PI - Math.abs(twist)) / 0.75), swing = mul(q, about(f0, -twist)), bent = 2 * acos(min(1, Math.abs(swing[3])));
  const ease = bent > FOLD ? slerp([0, 0, 0, 1], swing, FOLD / bent) : swing, roll = about(f0, held * 0.6);
  const wrung = mul(ease, about(f0, held));
  return { collar: lift, upper: mul(back(lift), qUpper), fore: mul(back(qUpper), qFore), roll, wrist: mul(back(roll), wrung), hand: mul(qFore, wrung), eased: bent > FOLD || held !== twist };
}
/** Où est la main, en suivant les os. */
export function follow(rig: Rig, b: Bent, touch: number): { at: V3; elbow: V3; palm: V3; tip: V3; hand: Quat } {
  const s = add(rig.collar, turned(b.collar, add(rig.shoulder, rig.collar, -1))), q1 = mul(b.collar, b.upper), e = add(s, turned(q1, add(rig.elbow, rig.shoulder, -1))), q2 = mul(q1, b.fore), w = add(e, turned(q2, add(rig.wrist, rig.elbow, -1))), q3 = mul(mul(q2, b.roll), b.wrist);
  return { at: add(w, turned(q3, add(add([0, 0, 0], rig.knuckles, 0.75 * (1 - touch)), rig.tip, touch))), elbow: e, palm: turned(q3, rig.palm), tip: turned(q3, rig.tip), hand: q3 };
}
