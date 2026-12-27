/** Aller d'un point à un autre en contournant ce qui gêne. Sans Three.js, donc testable. */
export interface Walker { x: number; z: number; yaw: number; speed: number }
export type Blocked = (x: number, z: number) => boolean;

/** Caps essayés de part et d'autre du but, du plus direct au plus détourné. */
const FAN = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4];
/** On regarde devant soi jusqu'ici, en mètres. */
const LOOK = [0.45, 0.9, 1.5];

export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Route {
  private goal: { x: number; z: number } | null = null;
  private heading = 0;
  private side = 0;
  private think = 0;
  private best = Infinity;
  private bored = 0;

  /** Vrai tant qu'il reste du chemin. */
  get walking(): boolean {
    return this.goal !== null;
  }

  to(x: number, z: number): void {
    if (this.goal && Math.hypot(this.goal.x - x, this.goal.z - z) < 0.05) return;
    this.goal = { x, z };
    this.best = Infinity;
    this.bored = this.think = this.side = 0;
  }

  stop(): void {
    this.goal = null;
  }

  /**
   * Avance d'un pas de temps. À l'arrêt, se tourne vers `face`. Renvoie les mètres parcourus.
   * Sans progrès pendant six secondes, renonce : mieux vaut s'arrêter que marcher contre un arbre.
   */
  update(w: Walker, dt: number, pace: number, blocked: Blocked, face: number | null = null): number {
    const g = this.goal, dx = g ? g.x - w.x : 0, dz = g ? g.z - w.z : 0, far = Math.hypot(dx, dz);
    if (g) {
      if (far < this.best - 0.1) [this.best, this.bored] = [far, 0];
      else this.bored += dt;
      if (far < 0.12 || this.bored > 6) this.goal = null;
    }
    if (!this.goal) {
      w.speed = Math.max(0, w.speed - dt * 2.5);
      if (face !== null) {
        const off = wrap(face - w.yaw);
        // On ne pivote pas pour si peu : la tête suffit.
        if (Math.abs(off) > 0.5) this.side = 1;
        else if (Math.abs(off) < 0.06) this.side = 0;
        if (this.side) w.yaw += Math.max(-1, Math.min(1, off * 3)) * 1.7 * dt;
      }
    } else {
      if ((this.think -= dt) <= 0) {
        this.think = 0.16;
        this.heading = this.choose(w, Math.atan2(dx, dz), far, blocked);
      }
      const off = wrap(this.heading - w.yaw), want = pace * Math.max(0, Math.cos(off)) * Math.min(1, 0.25 + far / 0.8);
      w.yaw += Math.max(-1, Math.min(1, off * 4)) * 2.4 * dt;
      w.speed += Math.max(-3 * dt, Math.min(1.8 * dt, want - w.speed));
    }
    const step = w.speed * dt, x = w.x + Math.sin(w.yaw) * step, z = w.z + Math.cos(w.yaw) * step;
    if (step > 0 && blocked(x, z) && !blocked(w.x, w.z)) {
      w.speed = 0;
      return 0;
    }
    w.x = x;
    w.z = z;
    return step;
  }

  /** Le cap libre le plus proche du but, en restant du côté déjà choisi pour ne pas hésiter. */
  private choose(w: Walker, straight: number, far: number, blocked: Blocked): number {
    let best = straight, cost = Infinity;
    for (const turn of FAN) {
      const a = straight + turn, s = Math.sin(a), c = Math.cos(a);
      let jam = 0;
      LOOK.forEach((d, i) => (jam += d < far + 0.2 && blocked(w.x + s * d, w.z + c * d) ? [9, 5, 2][i] : 0));
      const price = Math.abs(turn) + jam + (turn && this.side && Math.sign(turn) !== this.side ? 1.2 : 0);
      if (price < cost) [cost, best] = [price, a];
    }
    const turn = wrap(best - straight);
    this.side = Math.abs(turn) > 0.1 ? Math.sign(turn) : 0;
    return best;
  }
}
