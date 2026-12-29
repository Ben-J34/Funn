import type { Matter } from './matter';

export interface Stack { matter: Matter; count: number }

/** Contenu du sac. Sérialisable : changer de qualité recharge la page sans rien perdre. */
export class Bag {
  private readonly stacks = new Map<string, Stack>();
  onChange: () => void = () => {};

  static restore(json: string | null): Bag {
    const bag = new Bag();
    if (!json) return bag;
    try {
      for (const s of JSON.parse(json) as Stack[]) {
        if (s.count > 0 && s.matter.props && s.matter.content) bag.stacks.set(s.matter.key, s);
      }
    } catch {
      bag.stacks.clear(); // sauvegarde illisible : on repart d'un sac vide
    }
    return bag;
  }

  static of(stacks: readonly Stack[]): Bag {
    return Bag.restore(JSON.stringify(stacks));
  }

  /** Le sac d'un coffre part avec l'ouvrage dans la sauvegarde. */
  toJSON(): Stack[] {
    return this.list();
  }

  serialize(): string {
    return JSON.stringify(this.list());
  }

  list(): Stack[] {
    return [...this.stacks.values()];
  }

  count(key: string): number {
    return this.stacks.get(key)?.count ?? 0;
  }

  add(matter: Matter, n = 1): void {
    const s = this.stacks.get(matter.key);
    if (s) s.count += n;
    else this.stacks.set(matter.key, { matter, count: n });
    this.onChange();
  }

  /** Remplace un exemplaire par son nouvel état, d'un seul coup : la main ne se vide pas entre-temps. */
  swap(old: Matter, next: Matter): boolean {
    const s = this.stacks.get(old.key);
    if (!s || old.key === next.key) return false;
    if (!--s.count) this.stacks.delete(old.key);
    this.add(next);
    return true;
  }

  /** Combien de fois ces pièces peuvent être prises ensemble. */
  times(parts: readonly Matter[]): number {
    return parts.length ? Math.min(...parts.map((p) => Math.floor(this.count(p.key) / parts.filter((q) => q.key === p.key).length))) : 0;
  }

  /** Retire toutes les pièces, ou aucune s'il en manque une. */
  take(parts: readonly Matter[]): boolean {
    const need = new Map<string, number>();
    for (const p of parts) need.set(p.key, (need.get(p.key) ?? 0) + 1);
    for (const [key, n] of need) if (this.count(key) < n) return false;
    for (const [key, n] of need) {
      const s = this.stacks.get(key)!;
      s.count -= n;
      if (s.count === 0) this.stacks.delete(key);
    }
    this.onChange();
    return true;
  }
}
