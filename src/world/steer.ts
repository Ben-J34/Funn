/** Aller d'un point à un autre en contournant ce qui gêne. Sans Three.js, donc testable. */
export interface Walker { x: number; z: number; yaw: number; speed: number }
export type Blocked = (x: number, z: number) => boolean;

/** Caps essayés de part et d'autre du but, du plus direct au plus détourné. */
const FAN = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4];
/** On regarde devant soi jusqu'ici, en mètres. */
const LOOK = [0.45, 0.9, 1.5];

export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Maille du plan, en mètres, et nombre de cases que l'on accepte d'examiner. */
const CELL = 0.45, PATIENCE = 2600;

type Way = [number, number][];
/** Peut-on aller tout droit d'un point à l'autre ? Rend la main de temps en temps. */
function* straight(ax: number, az: number, bx: number, bz: number, blocked: Blocked): Generator<void, boolean> {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15);
  for (let i = 1; i < n; i++) {
    if (blocked(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    if (i % 16 === 0) yield;
  }
  return true;
}

/**
 * Les détours à suivre pour contourner ce qui ne bouge pas ; vide si l'on va tout droit, `null` si rien ne mène au but.
 * La recherche s'interrompt à chaque case : un long détour se cherche sur plusieurs images, sans jamais figer le jeu.
 */
export function* seekWay(ax: number, az: number, bx: number, bz: number, blocked: Blocked, patience = PATIENCE): Generator<void, Way | null> {
  if (yield* straight(ax, az, bx, bz, blocked)) return [];
  interface Cell { i: number; j: number; cost: number; total: number; from: Cell | null }
  const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048, at = (c: Cell): [number, number] => [ax + c.i * CELL, az + c.j * CELL];
  const left = (i: number, j: number) => Math.hypot(ax + i * CELL - bx, az + j * CELL - bz) / CELL;
  // Un tas : la case la plus prometteuse est toujours la première.
  const open: Cell[] = [], best = new Map<number, number>([[key(0, 0), 0]]), shut = new Map<number, boolean>();
  const push = (c: Cell) => {
    let k = open.push(c) - 1;
    for (let up = (k - 1) >> 1; k > 0 && open[up].total > c.total; k = up, up = (k - 1) >> 1) open[k] = open[up];
    open[k] = c;
  };
  const pull = (): Cell => {
    const top = open[0], c = open.pop()!, n = open.length;
    if (!n) return top;
    let k = 0;
    for (;;) {
      let next = 2 * k + 1;
      if (next + 1 < n && open[next + 1].total < open[next].total) next++;
      if (next >= n || open[next].total >= c.total) break;
      open[k] = open[next];
      k = next;
    }
    open[k] = c;
    return top;
  };
  push({ i: 0, j: 0, cost: 0, total: left(0, 0), from: null });
  for (let n = 0; open.length && n < patience; n++) {
    const c = pull();
    if (c.cost > best.get(key(c.i, c.j))!) continue;
    if (left(c.i, c.j) < 2 && (yield* straight(...at(c), bx, bz, blocked))) {
      const way: Way = [];
      for (let q: Cell | null = c; q?.from; q = q.from) way.unshift(at(q));
      // On tend le fil : ne restent que les vrais tournants.
      const turns: Way = [];
      let [x, z] = [ax, az];
      for (let i = 0; i < way.length; i++) {
        const next = way[i + 1] ?? [bx, bz];
        if (yield* straight(x, z, next[0], next[1], blocked)) continue;
        turns.push(way[i]);
        [x, z] = way[i];
      }
      return turns;
    }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const i = c.i + di, j = c.j + dj, id = key(i, j), cost = c.cost + Math.hypot(di, dj);
      if ((!di && !dj) || cost >= (best.get(id) ?? Infinity)) continue;
      let wall = shut.get(id);
      if (wall === undefined) shut.set(id, (wall = blocked(ax + i * CELL, az + j * CELL)));
      if (wall) continue;
      best.set(id, cost);
      push({ i, j, cost, total: cost + left(i, j), from: c });
    }
    yield;
  }
  return null;
}
/** Le même, d'une traite. */
export function findWay(ax: number, az: number, bx: number, bz: number, blocked: Blocked): Way | null {
  const seek = seekWay(ax, az, bx, bz, blocked);
  for (;;) {
    const { done, value } = seek.next();
    if (done) return value;
  }
}

export class Route {
  /** Détours restants avant le but. */
  private via: [number, number][] = [];
  private goal: { x: number; z: number } | null = null;
  private heading = 0;
  private side = 0;
  private think = 0;
  private best = Infinity;
  private bored = 0;

  /** Le chemin que l'on cherche encore : on est déjà en route, dans sa tête. */
  quest: object | null = null;

  /** Vrai tant qu'il reste du chemin. */
  get walking(): boolean {
    return this.goal !== null || this.quest !== null;
  }
  heads(x: number, z: number): boolean {
    return this.goal !== null && Math.hypot(this.goal.x - x, this.goal.z - z) < 0.05;
  }

  to(x: number, z: number, via: [number, number][] = []): void {
    this.quest = null;
    if (this.heads(x, z)) return;
    this.goal = { x, z };
    this.via = [...via];
    this.best = Infinity;
    this.bored = this.think = this.side = 0;
  }

  stop(): void {
    this.goal = this.quest = null;
  }

  /**
   * Avance d'un pas de temps. À l'arrêt, se tourne vers `face`. Renvoie les mètres parcourus.
   * Sans progrès pendant six secondes, renonce : mieux vaut s'arrêter que marcher contre un arbre.
   */
  update(w: Walker, dt: number, pace: number, blocked: Blocked, face: number | null = null): number {
    while (this.goal && this.via.length && Math.hypot(this.via[0][0] - w.x, this.via[0][1] - w.z) < 0.35) {
      this.via.shift();
      this.best = Infinity;
      this.bored = 0;
    }
    const g = this.goal && this.via.length ? { x: this.via[0][0], z: this.via[0][1] } : this.goal, dx = g ? g.x - w.x : 0, dz = g ? g.z - w.z : 0, far = Math.hypot(dx, dz);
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
      // Un coin accroché du bout du pied : on glisse le long au lieu de piétiner.
      const alongX = Math.abs(x - w.x), alongZ = Math.abs(z - w.z);
      const slide = (alongX > alongZ ? [[x, w.z], [w.x, z]] : [[w.x, z], [x, w.z]]).find(([a, b]) => Math.hypot(a - w.x, b - w.z) > step * 0.3 && !blocked(a, b));
      if (!this.goal || !slide) {
        w.speed = 0;
        return 0;
      }
      const slid = Math.hypot(slide[0] - w.x, slide[1] - w.z);
      [w.x, w.z] = slide;
      w.speed = Math.max(0.25, w.speed * 0.9);
      return slid;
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
