/**
 * Corps durs, sans Three.js : ce que ni le joueur, ni les bêtes, ni un objet lancé ne traverse.
 * Deux formes suffisent : le fuseau (perche, bûche, dôme) et la planche orientée (mur, pan de toit, coffre).
 */
export type Vec = [number, number, number];
export type Solid = { kind: 'fuseau'; a: Vec; b: Vec; r: number } | { kind: 'planche'; at: Vec; /** Axes unitaires et demi-tailles. */ axes: [Vec, Vec, Vec]; half: Vec };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const rod = (a: Vec, b: Vec, r: number): Solid => ({ kind: 'fuseau', a, b, r });

/** Planche tendue de `a` à `b` (milieux de deux bords opposés), large de `wide` selon `across`. */
export function board(a: Vec, b: Vec, across: Vec, wide: number, thick: number): Solid {
  const down = sub(b, a), u = unit(down), w = unit(across);
  return { kind: 'planche', at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], axes: [u, w, unit(cross(u, w))], half: [Math.hypot(...down) / 2, wide / 2, thick / 2] };
}

/** Passe un corps du repère d'un ouvrage à celui du monde. */
export function moved(s: Solid, x: number, y: number, z: number, yaw: number): Solid {
  const c = Math.cos(yaw), n = Math.sin(yaw), turn = (p: Vec): Vec => [p[0] * c + p[2] * n, p[1], p[2] * c - p[0] * n], put = (p: Vec): Vec => {
    const q = turn(p);
    return [q[0] + x, q[1] + y, q[2] + z];
  };
  return s.kind === 'fuseau' ? { ...s, a: put(s.a), b: put(s.b) } : { ...s, at: put(s.at), axes: [turn(s.axes[0]), turn(s.axes[1]), turn(s.axes[2])] };
}

export interface Touch { /** Distance à la surface, négative dedans. */ gap: number; /** Vers le dehors. */ n: Vec }

/** Le point de la surface le plus proche de `p`. `aside` : de l'intérieur, sortir par le côté, ni par le haut ni par le bas. */
export function touch(p: Vec, s: Solid, aside = false): Touch {
  if (s.kind === 'fuseau') {
    const ab = sub(s.b, s.a), t = Math.min(1, Math.max(0, dot(sub(p, s.a), ab) / (dot(ab, ab) || 1)));
    const off = sub(p, [s.a[0] + ab[0] * t, s.a[1] + ab[1] * t, s.a[2] + ab[2] * t]), d = Math.hypot(...off), flat = Math.hypot(off[0], off[2]);
    if (aside && d < s.r && flat < 0.4 * d) return { gap: flat - s.r, n: flat > 1e-3 ? unit([off[0], 0, off[2]]) : [1, 0, 0] };
    return { gap: d - s.r, n: d > 1e-6 ? unit(off) : [0, 1, 0] };
  }
  const rel = sub(p, s.at), at = s.axes.map((a) => dot(rel, a)), over = at.map((v, i) => Math.max(0, Math.abs(v) - s.half[i])), far = Math.hypot(...over);
  const mix = (k: number[]): Vec => unit([0, 1, 2].map((c) => s.axes[0][c] * k[0] + s.axes[1][c] * k[1] + s.axes[2][c] * k[2]) as Vec);
  if (far > 1e-9) return { gap: far, n: mix(over.map((o, i) => o * Math.sign(at[i]))) };
  // Dedans : on ressort par la face la plus proche.
  const deep = at.map((v, i) => (aside && Math.abs(s.axes[i][1]) > 0.95 ? Infinity : s.half[i] - Math.abs(v))), i = deep.indexOf(Math.min(...deep));
  return { gap: -deep[i], n: mix([0, 1, 2].map((k) => (k === i ? Math.sign(at[k]) || 1 : 0))) };
}

/** Hauteur jusqu'où un corps debout se cogne : au-dessus, on baisse la tête. */
const HEAD = 1.42;
/** Repousse à l'horizontale un corps debout, les pieds à `feet`. Renvoie le déplacement, ou `null` si rien ne gêne. */
export function shove(x: number, z: number, feet: number, solids: readonly Solid[], radius: number, high = HEAD): [number, number] | null {
  let dx = 0, dz = 0, any = false;
  for (let round = 0; round < 3; round++) {
    let calm = true;
    for (const s of solids) for (let y = feet + radius; ; y += 0.22) {
      const at = Math.min(y, feet + Math.max(radius, high - radius)), { gap, n } = touch([x + dx, at, z + dz], s, true), flat = Math.hypot(n[0], n[2]);
      // Ce qui passe presque à plat au-dessus ou sous les pieds ne retient pas.
      if (gap < radius - 1e-4 && flat > 0.3) {
        const k = Math.min(0.5, (radius - gap) / flat) / flat;
        dx += n[0] * k;
        dz += n[2] * k;
        any = true;
        calm = false;
      }
      if (at < y || at >= feet + high - radius) break;
    }
    if (calm) break;
  }
  return any ? [dx, dz] : null;
}

/** Rebond : `spring` rend une part du choc, `rub` mange la glissade. Modifie `v`. */
export function bounce(v: Vec, n: Vec, spring: number, rub: number): void {
  const into = dot(v, n);
  if (into >= 0) return;
  // Un choc faible ne rebondit plus : l'objet se pose.
  const back = -into > 0.7 ? -into * spring : 0;
  for (let c = 0; c < 3; c++) v[c] = (v[c] - n[c] * into) * (1 - rub) + n[c] * back;
}
