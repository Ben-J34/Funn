/** Pêche à la ligne : attendre, voir frémir le bouchon, ferrer quand il plonge. Sans dépendance au rendu. */
export type Phase = 'attente' | 'fremit' | 'prise';

/** Temps laissé pour ferrer. */
export const STRIKE_WINDOW = 1.6;

export interface Waters {
  depth: number;
  /** Sinus de la hauteur du soleil : ça mord mieux à l'aube et au crépuscule. */
  sun: number;
  rain: number;
  /** Prises récentes au même endroit : le coin se tait. */
  tired: number;
}

/** 1 pour une plage calme en plein jour ; divise le temps d'attente. */
export function abundance(w: Waters): number {
  const low = Math.max(0, 1 - Math.abs(w.sun) / 0.3);
  return ((0.8 + 0.5 * Math.min(1, w.depth / 3)) * (1 + 0.4 * low) * (1 + 0.3 * w.rain)) / (1 + 0.6 * w.tired);
}

/** Ce qui mord : la nuit, au large, quelque chose qui luit. */
export function speciesAt(depth: number, night: boolean, roll: number): 'poisson' | 'lanterne' {
  return night && depth > 1.6 && roll < 0.45 ? 'lanterne' : 'poisson';
}

export class Line {
  phase: Phase = 'attente';
  private left = 0;

  constructor(private readonly plenty: number, private readonly rand: () => number = Math.random) {
    this.wait();
  }

  private wait(): void {
    this.phase = 'attente';
    this.left = (5 + 9 * this.rand()) / this.plenty;
  }

  /** Renvoie ce qui vient de changer, s'il y a lieu. */
  update(dt: number): Phase | 'echappe' | null {
    if ((this.left -= dt) > 0) return null;
    if (this.phase === 'attente') {
      this.phase = 'fremit';
      this.left = 1 + 1.6 * this.rand();
    } else if (this.phase === 'fremit') {
      this.phase = 'prise';
      this.left = STRIKE_WINDOW;
    } else {
      this.wait();
      return 'echappe';
    }
    return this.phase;
  }

  /** Relève la ligne : pris si le bouchon plonge, effarouché s'il ne faisait que frémir. */
  strike(): 'pris' | 'effarouche' | 'rien' {
    return this.phase === 'prise' ? 'pris' : this.phase === 'fremit' ? 'effarouche' : 'rien';
  }
}
