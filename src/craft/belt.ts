/** Ceinture : quelques objets à portée de main, désignés par leur clé d'empilement. */
export const BELT_SIZE = 5;
/** Avec un panier dans le sac. */
export const BELT_WIDE = 7;

export class Belt {
  readonly slots: (string | null)[] = Array(BELT_SIZE).fill(null);
  /** Ordre d'usage : le plus ancien cède sa place. */
  private readonly used: number[] = Array(BELT_SIZE).fill(0);
  private clock = 0;

  /** Met à la ceinture. Sans place libre, remplace le moins utilisé de ceux que `keep` n'épargne pas. */
  place(key: string, keep: (key: string) => boolean = () => false): number {
    let i = this.slots.indexOf(key);
    if (i < 0) i = this.slots.indexOf(null);
    if (i < 0) {
      const all = this.slots.map((_, k) => k), free = all.filter((k) => !keep(this.slots[k]!));
      i = (free.length ? free : all).reduce((a, b) => (this.used[b] < this.used[a] ? b : a));
    }
    this.slots[i] = key;
    this.used[i] = ++this.clock;
    return i;
  }

  /** Plus ou moins de places ; en rétrécissant, ce qui dépasse se serre dans les trous, puis retourne au sac. */
  resize(n: number): void {
    const over = this.slots.splice(n), room = this.slots.length;
    this.used.length = Math.min(this.used.length, n);
    for (let i = room; i < n; i++) [this.slots[i], this.used[i]] = [null, 0];
    for (const k of over) if (k) this.offer(k);
  }

  /** N'ajoute que s'il reste une place : ne chasse jamais ce que le joueur a choisi. */
  offer(key: string): void {
    if (!this.slots.includes(key) && this.slots.includes(null)) this.place(key);
  }

  /** Le même objet sous une autre clé : il garde sa place. */
  rename(old: string, next: string): void {
    const i = this.slots.indexOf(old);
    if (i >= 0) this.slots[i] = this.slots.includes(next) ? null : next;
  }

  remove(key: string): void {
    const i = this.slots.indexOf(key);
    if (i >= 0) this.slots[i] = null;
  }

  /** Oublie ce qui n'est plus dans le sac. */
  prune(owned: (key: string) => boolean): void {
    this.slots.forEach((k, i) => k && !owned(k) && (this.slots[i] = null));
  }

  /** Objet suivant ou précédent, en passant une fois par les mains vides (null). */
  next(from: string | null, step: number): string | null {
    const ring = [null, ...this.slots.filter((k): k is string => k !== null)];
    const i = Math.max(0, ring.indexOf(from));
    return ring[(((i + step) % ring.length) + ring.length) % ring.length];
  }

  restore(keys: unknown): void {
    if (!Array.isArray(keys)) return;
    if (keys.length > this.slots.length) this.resize(Math.min(BELT_WIDE, keys.length));
    keys.slice(0, BELT_WIDE).forEach((k, i) => (this.slots[i] = typeof k === 'string' ? k : null));
  }
}
