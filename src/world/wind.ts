/**
 * Le vent, un seul pour toute l'île, sans Three.js. Il tourne lentement, forcit avec la dépression,
 * et ses rafales avancent sur le sol : on les voit coucher l'herbe avant de les sentir.
 * Les shaders lisent la même formule (`gusts.ts`), avec les mêmes nombres.
 */

/** Mètres par seconde d'un vent de force 1, à hauteur d'homme. */
export const BLOW = 4.2;
/** Les rafales : ondes le long du vent et en travers (radians par mètre), vitesse relative, poids. */
export const GUSTS: readonly [along: number, across: number, pace: number, weight: number][] = [
  [0.06, 0.021, 1, 0.34], [0.13, -0.052, 1.25, 0.2], [0.31, 0.11, 1.5, 0.1],
];
/** Souffle moyen : jamais tout à fait nul, jamais le double. */
export const STEADY = 0.68;

/** D'où vient le temps qu'il fait : le vent souffle vers le large du nord, et balance autour. */
const HEADING = -1.2, SWING = 0.55;

/** Cap du vent (radians, 0 vers +x) à un instant. */
export const headingAt = (days: number): number => HEADING + SWING * (0.7 * Math.sin(days * 5.1) + 0.3 * Math.sin(days * 13.7 + 1));

/** Force du vent : la brise tombe la nuit, se lève l'après-midi, et la dépression la double. `sun` : hauteur du soleil. */
export const forceAt = (sun: number, clouds: number): number => 0.72 + 0.33 * Math.min(1, Math.max(0, sun * 1.6)) + 0.95 * clouds;

export class Wind {
  /** Sens où il va, unitaire. */
  x = Math.cos(HEADING);
  z = Math.sin(HEADING);
  force = 1;
  /** Chemin parcouru par l'air, en mètres : les rafales s'y accrochent, sans à-coup quand le vent change. */
  travel = 0;

  update(dt: number, days: number, sun: number, clouds: number): void {
    const a = headingAt(days);
    this.x = Math.cos(a);
    this.z = Math.sin(a);
    this.force = forceAt(sun, clouds);
    this.travel += this.force * BLOW * dt;
  }

  /** Part de souffle en un lieu, autour de `STEADY`. */
  gust(x: number, z: number): number {
    const s = x * this.x + z * this.z, c = z * this.x - x * this.z;
    let g = STEADY;
    for (const [along, across, pace, weight] of GUSTS) g += weight * Math.sin(along * (s - this.travel * pace) + across * c);
    return g;
  }

  /** Vitesse de l'air en un lieu (x, z), en m/s. Le sol le freine, la jungle l'arrête presque (`shelter`, 0 à 1). */
  at(x: number, z: number, above = 2, shelter = 0): [number, number] {
    const v = BLOW * this.force * this.gust(x, z) * (0.4 + 0.6 * Math.min(1, Math.max(0, above) / 2)) * (1 - 0.75 * shelter);
    return [this.x * v, this.z * v];
  }
}

/** Le vent de l'île en cours. */
export const wind = new Wind();
