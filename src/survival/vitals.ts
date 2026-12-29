/** Survie douce : elle pousse à faire un feu et à manger, sans jamais détruire la progression. */
export interface Surroundings { /** Pluie que l'on reçoit, de 0 à 1. */ rain?: number; depth: number; nearFire: boolean; /** Part du froid qui passe : 1 à découvert à l'aube, moins sous un abri ou un manteau, plus la nuit ou sous la pluie. */ exposure: number }

const COOLING = 1 / 480;
const HUNGER = 1 / 720;
const WARMING = 1 / 22;
/** À sec en un quart d'heure ; l'averse désaltère qui reste dessous. */
const THIRST = 1 / 900, RAIN = 1 / 90;

export class Vitals {
  /** Hâte de la faim : un ventre exercé patiente. */
  hunger = 1;
  warmth = 0.7;
  food = 0.65;
  water = 0.8;

  /** Renvoie vrai si le joueur s'effondre. */
  update(dt: number, s: Surroundings): boolean {
    const chill = 1 + 5 * Math.min(1, s.depth / 0.8) + (this.food < 0.2 ? 0.6 : 0);
    const cooling = COOLING * chill * s.exposure;
    this.warmth = clamp(this.warmth + dt * (s.nearFire ? WARMING : -cooling));
    this.food = clamp(this.food - dt * HUNGER * this.hunger);
    this.water = clamp(this.water + dt * ((s.rain ?? 0) * RAIN - THIRST));
    if (this.warmth > 0) return false;
    this.warmth = 0.5;
    this.food = Math.max(this.food, 0.35);
    this.water = Math.max(this.water, 0.4);
    return true;
  }

  /** `comfort`, de 0 à 1 : bien au chaud sur une litière, la nuit coûte moitié moins. */
  sleep(comfort = 0): void {
    this.warmth = clamp(this.warmth + 0.4 + 0.6 * comfort);
    this.food = Math.max(0.05, this.food - 0.14 + 0.08 * comfort);
    this.water = Math.max(0.1, this.water - 0.15);
  }

  eat(nourishment: number): void {
    this.food = clamp(this.food + nourishment * 0.45);
  }

  /** Une gorgée : jamais plus que la soif. */
  drink(by: number): void {
    this.water = clamp(this.water + by);
  }

  /** Quelque chose de chaud, avalé. */
  warm(by: number): void {
    this.warmth = clamp(this.warmth + by);
  }

  /** Un choc : de la chaleur perdue, jamais de quoi s'effondrer. */
  shake(by: number): void {
    this.warmth = Math.max(Math.min(this.warmth, 0.22), this.warmth - by);
  }

  /** Ce qui reste d'élan, de 0 à 1 : transi, affamé ou assoiffé, on court encore, mais moins vite. */
  get vigour(): number {
    return Math.min(1, 0.55 + 0.45 * Math.min(this.warmth / 0.2, this.food / 0.08, this.water / 0.08));
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
