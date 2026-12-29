/** Ce qui se dresse et ne bouge pas (troncs, bois mort), rangé par carrés de 4 m : on n'interroge que les voisins. */
export class Plots<T extends { x: number; z: number; radius: number }> {
  private readonly cells = new Map<number, T[]>();
  private readonly widest: number;

  constructor(trunks: T[]) {
    this.widest = trunks.reduce((m, t) => Math.max(m, t.radius), 0);
    for (const t of trunks) {
      const key = this.key(Math.floor(t.x / 4), Math.floor(t.z / 4)), c = this.cells.get(key);
      if (c) c.push(t);
      else this.cells.set(key, [t]);
    }
  }

  private key(i: number, j: number): number {
    return i * 4099 + j;
  }

  near(x: number, z: number, reach: number): boolean {
    return this.hit(x, z, reach) !== null;
  }

  /** Le premier que touche un corps de rayon `reach`. */
  hit(x: number, z: number, reach: number): T | null {
    const r = reach + this.widest;
    for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) {
      const c = this.cells.get(this.key(i, j));
      const t = c?.find((t) => Math.hypot(t.x - x, t.z - z) < reach + t.radius);
      if (t) return t;
    }
    return null;
  }
}
