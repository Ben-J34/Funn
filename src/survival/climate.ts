import { bite, calmDays, seasonOf, sunShare } from './seasons';

/**
 * Le temps qui passe et le temps qu'il fait. Tout découle de `days`, seul nombre à sauvegarder :
 * même instant, même ciel. Aucune dépendance au rendu.
 */
export const DAY_SECONDS = 1200;
/** Part du cycle pendant laquelle le soleil est levé. */
const DAYLIGHT = 0.64;
/** Angle du soleil sur son orbite au début de la partie : le petit matin de la première scène. */
const DAWN_ANGLE = 0.26;
export const DAWN = (DAWN_ANGLE / Math.PI) * DAYLIGHT;

/** Orbite inclinée : lever sur la mer, près de l'épave, midi à 51°, coucher derrière la montagne. */
const EAST = 1.92;
const TILT_UP = 0.78;

/** Côté du couchant, à plat (x, z). */
export const WEST: [number, number] = [-Math.cos(EAST), -Math.sin(EAST)];

export type Vec = [number, number, number];

export function sunAt(days: number): Vec {
  const t = days - Math.floor(days);
  const a = t < DAYLIGHT ? (t / DAYLIGHT) * Math.PI : Math.PI * (1 + (t - DAYLIGHT) / (1 - DAYLIGHT));
  const c = Math.cos(a), s = Math.sin(a), ex = Math.cos(EAST), ez = Math.sin(EAST);
  // Selon la saison, l'orbite se couche : midi plus ou moins haut, lever et coucher au même endroit.
  const up = TILT_UP * sunShare(days), side = Math.sqrt(1 - up * up);
  return [ex * c - ez * side * s, up * s, ez * c + ex * side * s];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Dépressions possibles par jour. */
export const STORMS = 2;
/** La dépression de rang `i`, si elle a lieu : milieu et demi-durée en jours, force au plus fort. La première attend la fin d'après-midi. */
export function stormOf(i: number): { center: number; width: number; peak: number } | null {
  if (i < 1 || (i > 1 && chance(i) < calmDays[seasonOf(i / STORMS)])) return null;
  if (i === 1) return { center: 0.46, width: 0.12, peak: 0.9 };
  return { center: i / STORMS + 0.15 + 0.2 * chance(i + 0.3), width: 0.1 + 0.08 * chance(i + 0.6), peak: 0.7 + 0.3 * chance(i + 0.9) };
}

/** Force de la dépression, 0 à 1. */
export function stormAt(days: number): number {
  let force = 0;
  const now = Math.floor(days * STORMS);
  for (const i of [now - 1, now, now + 1]) {
    const s = stormOf(i);
    if (s) force = Math.max(force, s.peak * smooth(0, 0.6, 1 - Math.abs(days - s.center) / s.width));
  }
  return force;
}

export class Climate {
  days = DAWN;
  /** Humidité du sol : monte sous la pluie, redescend lentement ensuite. */
  soaked = 0;

  update(dt: number): void {
    this.days += dt / DAY_SECONDS;
    this.soaked = Math.min(1, Math.max(0, this.soaked + dt * (this.rain > 0.05 ? this.rain / 25 : -1 / 110)));
  }

  get sun(): Vec {
    return sunAt(this.days);
  }

  get night(): boolean {
    return this.sun[1] < -0.03;
  }

  /** Les nuages et le vent précèdent la pluie : on la voit venir. */
  get clouds(): number {
    return smooth(0, 0.55, stormAt(this.days));
  }

  get rain(): number {
    return smooth(0.5, 0.85, stormAt(this.days));
  }

  /** Multiplie le refroidissement : 1 à l'aube par temps sec. */
  get chill(): number {
    const h = this.sun[1];
    return 1 - 0.35 * smooth(0.25, 0.6, h) * (1 - this.clouds) + 0.6 * smooth(0, -0.25, h) + 0.7 * this.rain + bite(this.days);
  }

  /** Dormir ou s'effondrer : la nuit passe d'un trait, une sieste ne prend qu'un moment. */
  rest(): void {
    if (this.sun[1] > 0.12) {
      this.days += 0.12;
      return;
    }
    const next = Math.floor(this.days - DAWN) + 1 + DAWN;
    this.days = next;
    this.soaked = 0;
  }
}
