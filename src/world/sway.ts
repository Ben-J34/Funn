/**
 * Ce qui pend et se balance : pans de pagne, cheveux longs. Sans Three.js, donc testable.
 * Une file de points attachée par le haut, qui a du poids, traîne derrière le mouvement, prend le vent et ne traverse pas le corps.
 */
export type Vec = [number, number, number];
/** Partie du corps que l'on contourne : un segment, sans épaisseur. Celle-ci se lit dans la pose de repos. */
export interface Limb { a: Vec; b: Vec }

const TICK = 1 / 60;
/** Au-delà, l'attache a sauté : on repart du repos plutôt que de fouetter l'air. */
const JUMP = 0.6;
/** Freinage de l'air, par pas. */
const AIR = 0.985;

const near = (p: Vec, { a, b }: Limb): Vec => {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / (x * x + y * y + z * z || 1)));
  return [a[0] + x * t, a[1] + y * t, a[2] + z * t];
};
const gap = (p: Vec, q: Vec) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

export class Strand {
  /** Points du monde ; le premier est l'attache. */
  readonly points: Vec[];
  private readonly before: Vec[];
  private readonly long: number[];
  /** Distance à tenir entre chaque point et chaque partie du corps. */
  private readonly room: number[][];
  private spare = 0;

  /** `rest` : la file au repos ; `body` : le corps dans la même pose. `stiff` : raideur, 0 à 1 ; `drag` : part de l'élan gardée à chaque pas, vu du corps. */
  constructor(rest: Vec[], body: Limb[], private readonly stiff: number, private readonly drag = 0.9) {
    this.points = rest.map((p) => [...p]);
    this.before = rest.map((p) => [...p]);
    this.long = rest.slice(1).map((p, i) => gap(p, rest[i]));
    // Ce qui est loin d'un membre au repos peut s'en approcher : seule compte l'épaisseur de la chair, pas l'écart du départ.
    this.room = rest.map((p) => body.map((l) => Math.min(gap(p, near(p, l)) * 0.97, 0.16)));
  }

  /** Remet la file en place, sans élan. */
  still(goal: Vec[]): void {
    goal.forEach((p, i) => {
      this.points[i] = [...p];
      this.before[i] = [...p];
    });
  }

  /** `goal` : où serait la file si elle était rigide ; `wind` : poussée de l'air, en m/s² ; `out` : le côté du dehors, s'il est connu : un pan que la jambe pousse va de ce côté, sans glisser autour. */
  update(dt: number, goal: Vec[], body: Limb[], wind: Vec, out: Vec | null = null): void {
    if (gap(goal[0], this.points[0]) > JUMP || !Number.isFinite(this.points[1][0])) this.still(goal);
    const from = [...this.points[0]] as Vec;
    this.spare = Math.min(this.spare + dt, TICK * 4);
    const steps = Math.floor(this.spare / TICK);
    this.spare -= steps * TICK;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const top = this.points[0], here = [0, 1, 2].map((c) => from[c] + (goal[0][c] - from[c]) * k) as Vec;
      this.points[0] = here;
      this.step(goal, body, wind, [here[0] - top[0], here[1] - top[1], here[2] - top[2]], out);
    }
  }

  /** `along` : chemin de l'attache pendant ce pas. L'étoffe suit le corps ; l'air ne la retient qu'un peu. */
  private step(goal: Vec[], body: Limb[], wind: Vec, along: Vec, out: Vec | null): void {
    const { points, before, long } = this, n = points.length;
    for (let i = 1; i < n; i++) {
      const p = points[i], b = before[i], loose = i / (n - 1), pull = this.stiff * (1.15 - loose);
      const next = [0, 1, 2].map((c) => p[c] + (along[c] + (p[c] - b[c] - along[c]) * this.drag) * AIR + ((c === 1 ? -9.8 : 0) + wind[c] * loose) * TICK * TICK) as Vec;
      before[i] = p;
      // L'étoffe garde un souvenir de sa coupe : elle revient vers sa forme.
      for (let c = 0; c < 3; c++) next[c] += (goal[i][c] - next[c]) * pull;
      points[i] = next;
    }
    for (let round = 0; round < 3; round++) for (let i = 1; i < n; i++) {
      const p = points[i];
      body.forEach((l, j) => {
        const q = near(p, l), d = gap(p, q), want = this.room[i][j];
        if (d < want && d > 1e-5) for (let c = 0; c < 3; c++) p[c] += (out ? out[c] : (p[c] - q[c]) / d) * (want - d);
      });
      const up = points[i - 1], d = gap(p, up) || 1e-6, k = long[i - 1] / d;
      for (let c = 0; c < 3; c++) p[c] = up[c] + (p[c] - up[c]) * k;
    }
  }
}
