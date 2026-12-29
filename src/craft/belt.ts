/** Ceinture : quelques outils à portée de main, et deux places pour les vivres, désignés par leur clé d'empilement. */
export const BELT_SIZE = 5;
/** Avec un panier dans le sac. */
export const BELT_WIDE = 7;
export const MEALS = 2;
/** Ce qui se mange dans le sac : `ready` si c'est cuit, fumé ou cuisiné, et combien cela nourrit. */
export interface Food { key: string; ready: boolean; feeds: number }

export class Belt {
  readonly slots: (string | null)[] = Array(BELT_SIZE).fill(null);
  /** Ordre d'usage : le plus ancien cède sa place. */
  private readonly used: number[] = Array(BELT_SIZE).fill(0);
  private clock = 0;
  /** Les vivres, à part : ils ne prennent jamais la place d'un outil. */
  readonly meals: (string | null)[] = Array(MEALS).fill(null);
  /** Ceux que le joueur a choisis lui-même : ils restent tant qu'il y en a. */
  private readonly picked = new Set<string>();

  /** Tout ce qui se voit à la ceinture, outils d'abord. */
  get all(): (string | null)[] {
    return [...this.slots, ...this.meals];
  }

  has(key: string): boolean {
    return this.all.includes(key);
  }

  /**
   * Remplit les places de vivres : ce que le joueur a choisi, puis ce qui est prêt à manger, puis le plus nourrissant.
   * Une chose qui reste garde sa place, pour que le doigt la retrouve.
   */
  feed(foods: readonly Food[]): void {
    for (const k of this.picked) if (!foods.some((f) => f.key === k)) this.picked.delete(k);
    const best = [...foods].sort((a, b) => +this.picked.has(b.key) - +this.picked.has(a.key) || +b.ready - +a.ready || b.feeds - a.feeds || (a.key < b.key ? -1 : 1)).slice(0, MEALS).map((f) => f.key);
    this.meals.forEach((k, i) => k && !best.includes(k) && (this.meals[i] = null));
    for (const k of best) if (!this.meals.includes(k)) this.meals[this.meals.indexOf(null)] = k;
  }

  /** Choisit un vivre, ou y renonce ; le plus ancien choix cède. */
  pick(key: string): void {
    if (this.picked.delete(key)) return;
    this.picked.add(key);
    if (this.picked.size > MEALS) this.picked.delete([...this.picked][0]);
  }

  chosen(key: string): boolean {
    return this.picked.has(key);
  }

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
    const ring = [null, ...this.all.filter((k): k is string => k !== null)];
    const i = Math.max(0, ring.indexOf(from));
    return ring[(((i + step) % ring.length) + ring.length) % ring.length];
  }

  save(): { tools: (string | null)[]; meals: string[] } {
    return { tools: this.slots, meals: [...this.picked] };
  }

  /** Avant les places de vivres, une sauvegarde n'était qu'une liste ; `fits` en écarte ce qui n'a plus rien à y faire. */
  restore(from: unknown, fits: (key: string) => boolean = () => true): void {
    const old = Array.isArray(from), { tools, meals } = old ? { tools: from, meals: [] } : ((from ?? {}) as { tools?: unknown; meals?: unknown });
    if (Array.isArray(tools)) {
      const keys = tools.slice(0, BELT_WIDE);
      if (keys.length > this.slots.length) this.resize(keys.length);
      keys.forEach((k, i) => (this.slots[i] = typeof k === 'string' && (!old || fits(k)) ? k : null));
    }
    if (Array.isArray(meals)) for (const k of meals.slice(0, MEALS)) if (typeof k === 'string') this.picked.add(k);
  }
}
