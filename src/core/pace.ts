/** Mesures (deux par seconde) avant de baisser la finesse, et avant d'oser la remonter. */
const DROP = 4, CLIMB = 16;
/** Jamais en dessous : l'image serait floue. */
export const COARSEST = 0.7;

/**
 * Finesse de l'image, réglée d'après le débit mesuré. Dessiner plus fin que l'écran est un luxe : on ne se l'offre que si l'image reste
 * fluide, et on le rend au premier ralentissement, pour ne plus le redemander. En dessous de l'écran, on ne descend que si le jeu peine.
 */
export class Pace {
  private slow = 0;
  private fine = 0;
  private best = 60;
  private tried = false;

  /** `screen` : densité de l'écran ; `ratio` : finesse au départ ; `most` : la plus haute permise. */
  constructor(private readonly screen: number, public ratio: number, private readonly most: number) {}

  /** Débit d'une demi-seconde ; rend la nouvelle finesse, ou rien si elle ne change pas. */
  measure(fps: number): number | null {
    // Un écran à 120 images par seconde mérite mieux que 60 : on vise les trois quarts de ce qu'il sait montrer.
    this.best = Math.min(144, Math.max(this.best * 0.999, fps));
    const extra = this.ratio > this.screen, goal = extra ? Math.max(56, this.best * 0.75) : 45;
    this.slow = fps < goal ? this.slow + 1 : 0;
    this.fine = fps >= Math.max(58, this.best * 0.93) ? this.fine + 1 : 0;
    if (this.slow >= DROP && this.ratio > COARSEST) {
      this.tried = true;
      return this.set(Math.max(extra ? this.screen : COARSEST, this.ratio * 0.85));
    }
    if (this.fine >= CLIMB && !this.tried && this.ratio < this.most) {
      this.tried = true;
      return this.set(this.most);
    }
    return null;
  }

  private set(ratio: number): number {
    this.slow = this.fine = 0;
    return (this.ratio = ratio);
  }
}
