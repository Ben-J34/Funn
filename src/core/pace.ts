/** Mesures (deux par seconde) avant de baisser la finesse, et avant d'oser la remonter. */
const DROP = 4, CLIMB = 16;
/** En dessous, on sent que l'image accroche : mieux vaut un peu moins de finesse. */
const SMOOTH = 54;
/** Jamais en dessous, en part de la densité de l'écran quand il est très fin : l'image serait floue. */
export const COARSEST = 0.7, SHARE = 0.42;

/**
 * Finesse de l'image, réglée d'après le débit mesuré. Dessiner plus fin que l'écran est un luxe : on ne se l'offre que si l'image reste
 * fluide, et on le rend au premier ralentissement, pour ne plus le redemander. En dessous de l'écran (un téléphone), chaque point compte :
 * on ne descend que si le jeu accroche, et l'on remonte par paliers dès qu'il respire. Un palier qui a échoué attend de plus en plus longtemps.
 */
export class Pace {
  private slow = 0;
  private fine = 0;
  private best = 60;
  private tried = false;
  private readonly least: number;
  private readonly start: number;
  /** Mesures fluides à réunir avant le prochain palier. */
  private patience = CLIMB;
  private climbed = false;
  /** Allègement demandé au monde quand baisser la finesse n'a pas suffi, et ce qu'il faut d'aisance pour l'ôter. */
  lean = 0;
  private relief = 40;

  /** `screen` : densité de l'écran ; `ratio` : finesse au départ ; `most` : la plus haute permise. */
  constructor(private readonly screen: number, public ratio: number, private most: number, private readonly leanest = 0) {
    this.least = Math.min(ratio, Math.max(COARSEST, screen * SHARE));
    this.start = ratio;
  }

  /** Finesse à ne plus dépasser ; rend la nouvelle si l'image était au-dessus. */
  limit(most: number): number | null {
    this.most = Math.max(this.least, most);
    return this.ratio > this.most ? this.set(this.most) : null;
  }

  /** Débit d'une demi-seconde ; rend la nouvelle finesse, ou rien si elle ne change pas. `cap` : débit que l'on s'est fixé, s'il y en a un. */
  measure(fps: number, cap = Infinity): number | null {
    // Trente images voulues, trente obtenues : la machine tient, elle ne peine pas.
    if (cap < 60) fps *= 60 / cap;
    // Un écran à 120 images par seconde mérite mieux que 60 : on vise les trois quarts de ce qu'il sait montrer.
    this.best = Math.min(144, Math.max(this.best * 0.999, fps));
    const next = this.most > this.screen ? this.luxury(fps) : this.thrift(fps);
    this.ease();
    return next;
  }

  /** Au plus bas et toujours lent : le monde se dépouille d'un cran. À l'aise longtemps, il se remplit, avant que l'image ne s'affine. */
  private ease(): void {
    if (this.slow >= DROP && this.ratio <= this.least && this.lean < this.leanest) {
      this.lean++;
      this.slow = 0;
      this.relief = Math.min(480, this.relief * 1.6);
    }
  }

  /** Écran ordinaire : tout ce qui dépasse sa densité est un surplus. */
  private luxury(fps: number): number | null {
    const extra = this.ratio > this.screen, goal = extra ? Math.max(56, this.best * 0.75) : SMOOTH;
    this.slow = fps < goal ? this.slow + 1 : 0;
    this.fine = fps >= Math.max(58, this.best * 0.93) ? this.fine + 1 : 0;
    if (this.slow >= DROP && this.ratio > this.least) {
      this.tried = true;
      return this.set(Math.max(extra ? this.screen : this.least, this.ratio * 0.85));
    }
    if (this.lean && this.fine >= this.relief) {
      this.lean--;
      this.fine = 0;
      return null;
    }
    if (this.fine >= CLIMB && !this.tried && this.ratio < this.most) {
      this.tried = true;
      return this.set(this.most);
    }
    return null;
  }

  /** Écran très fin : un ralentissement passager (chargement, orage) ne doit pas laisser l'image floue pour toujours. */
  private thrift(fps: number): number | null {
    this.slow = fps < (this.ratio > this.start + 0.01 ? 56 : SMOOTH) ? this.slow + 1 : 0;
    this.fine = fps >= 58 ? this.fine + 1 : Math.max(0, this.fine - 2);
    if (this.slow >= DROP && this.ratio > this.least) {
      if (this.climbed) this.patience = Math.min(480, this.patience * 3);
      this.climbed = false;
      return this.set(Math.max(this.least, this.ratio * 0.87));
    }
    if (this.lean) {
      if (this.fine < this.relief) return null;
      this.lean--;
      this.fine = 0;
      return null;
    }
    if (this.fine >= this.patience && this.ratio < this.most) {
      this.climbed = true;
      return this.set(Math.min(this.most, this.ratio / 0.87));
    }
    return null;
  }

  private set(ratio: number): number {
    this.slow = this.fine = 0;
    return (this.ratio = ratio);
  }
}
