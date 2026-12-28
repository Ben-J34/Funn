import { FISH_IDS, type FishId } from '../craft/fish';
import type { Year } from './seasons';

/**
 * Pêche à la ligne, sans dépendance au rendu : attendre, voir frémir le bouchon, ferrer quand il plonge, puis ramener.
 * Le poisson fuit, puis se repose : on tire quand il se repose, on laisse filer quand il fuit. Trop tendu, le fil casse ;
 * trop mou, l'hameçon se décroche.
 */
export type Phase = 'attente' | 'fremit' | 'prise' | 'combat';
export type Event = 'touche' | 'prise' | 'echappe' | 'fuite' | 'repos' | 'epuise' | 'casse' | 'decroche' | 'pris';

export interface Waters {
  depth: number;
  /** Sinus de la hauteur du soleil : ça mord mieux à l'aube et au crépuscule. */
  sun: number;
  rain: number;
  /** Prises récentes au même endroit : le coin se tait. */
  tired: number;
  /** Ce que la saison fait monter ; 1 d'ordinaire. */
  shoals?: number;
}

const low = (sun: number) => Math.max(0, 1 - Math.abs(sun) / 0.3);
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 1 pour une plage calme en plein jour ; divise le temps d'attente. */
export function abundance(w: Waters): number {
  return ((0.8 + 0.5 * Math.min(1, w.depth / 3)) * (1 + 0.4 * low(w.sun)) * (1 + 0.3 * w.rain) * (w.shoals ?? 1)) / (1 + 0.6 * w.tired);
}

/** Un coin d'eau, à un moment. Tout va de 0 à 1, sauf la profondeur et le soleil. */
export interface Spot {
  depth: number;
  sun: number;
  /** Obscurité de l'eau : la nuit, ou la brume. */
  dark: number;
  rain: number;
  /** Eau abritée ; eau douce ; lagon ; mangrove. */
  calm: number;
  fresh: number;
  lagoon: number;
  mangrove: number;
  /** Un banc passe là. */
  shoal: number;
  year: Year;
}

export interface Fish {
  /** Du plus petit au plus gros, en kilogrammes. */
  kg: [number, number];
  /** Force au bout du fil, de 0 à 1, pour le plus gros. */
  power: number;
  /** Combien de temps il se bat. */
  wind: number;
  /** Durée d'une fuite, et du repos qui la suit, en secondes. */
  run: number;
  rest: number;
  /** Petites touches avant de mordre, et temps laissé pour ferrer. */
  nibbles: number;
  window: number;
  /** À quel point il fréquente ce coin. */
  likes(s: Spot): number;
}

export const FISHES: Record<FishId, Fish> = {
  sardine: { kg: [0.05, 0.16], power: 0.14, wind: 0.5, run: 0.5, rest: 1.2, nibbles: 1, window: 1.5, likes: (s) => (0.3 + 6 * s.shoal) * (1 - 0.8 * s.dark) * (1 - s.fresh) * (1 - s.mangrove) },
  sar: { kg: [0.2, 1.4], power: 0.42, wind: 1, run: 1, rest: 1.8, nibbles: 2, window: 1.4, likes: (s) => (s.depth < 3 ? 1 : 0.4) * (1 - s.fresh) * (1 - 0.5 * s.dark) },
  mulet: { kg: [0.4, 2.6], power: 0.55, wind: 1.2, run: 1.3, rest: 1.6, nibbles: 4, window: 1, likes: (s) => (0.18 + 1.1 * s.calm) * (1 - 0.6 * s.lagoon) * (1 - ramp(1.6, 3, s.depth)) * (1 - 0.6 * s.dark) },
  bar: { kg: [0.8, 5.5], power: 0.8, wind: 1.6, run: 1.6, rest: 1.7, nibbles: 1, window: 1.1, likes: (s) => (0.16 + 0.9 * low(s.sun) + 0.5 * s.rain) * (1 - s.calm) * (1 - ramp(3.5, 6, s.depth)) },
  dorade: { kg: [0.4, 3.2], power: 0.66, wind: 1.3, run: 1.1, rest: 1.5, nibbles: 3, window: 1.2, likes: (s) => ramp(1, 2.4, s.depth) * (s.year.claire + s.year.rousse + 0.2) * (1 - s.dark) * (1 - s.fresh) },
  maquereau: { kg: [0.2, 0.9], power: 0.46, wind: 1.1, run: 0.8, rest: 0.8, nibbles: 1, window: 1, likes: (s) => (ramp(1.8, 3.4, s.depth) + 1.6 * s.shoal) * (0.15 + 1.2 * s.year.rousse) * (1 - s.dark) * (1 - s.fresh) },
  congre: { kg: [2, 12], power: 1, wind: 2.4, run: 2.1, rest: 2, nibbles: 2, window: 1.6, likes: (s) => 0.45 * s.dark * ramp(0.7, 1.8, s.depth) * (1 - s.calm) },
  raie: { kg: [1.5, 9], power: 0.86, wind: 2, run: 2.6, rest: 2.6, nibbles: 2, window: 1.8, likes: (s) => 0.14 * ramp(0.7, 1.6, s.depth) * (1 + 2.4 * s.year.brumes) * (1 - s.fresh) * (1 - s.mangrove) },
  lanterne: { kg: [0.1, 0.8], power: 0.3, wind: 0.8, run: 0.7, rest: 1.6, nibbles: 3, window: 1.6, likes: (s) => 0.75 * s.dark * ramp(1.1, 1.9, s.depth) * (1 - s.fresh) },
  perche: { kg: [0.15, 1.6], power: 0.45, wind: 1, run: 0.9, rest: 1.6, nibbles: 2, window: 1.3, likes: (s) => 1.4 * s.fresh * (1 - 0.7 * s.dark) },
  anguille: { kg: [0.3, 2.4], power: 0.62, wind: 1.7, run: 1.7, rest: 1.2, nibbles: 3, window: 1.4, likes: (s) => (1.1 * s.mangrove + 0.7 * s.fresh) * (0.15 + 1.2 * s.dark) },
  perroquet: { kg: [0.4, 2.8], power: 0.6, wind: 1.2, run: 1.2, rest: 1.6, nibbles: 3, window: 1.1, likes: (s) => 1.6 * s.lagoon * (1 - s.dark) },
};

/** Ce qui mord là, selon le hasard `roll` (0 à 1). Le sar est partout : à défaut, c'est lui. */
export function speciesAt(s: Spot, roll: number): FishId {
  const share = FISH_IDS.map((id) => Math.max(0, FISHES[id].likes(s))), all = share.reduce((a, b) => a + b, 0);
  let left = roll * all;
  for (const [i, k] of share.entries()) if ((left -= k) < 0) return FISH_IDS[i];
  return 'sar';
}

/** Les gros sont rares. */
export const weigh = (id: FishId, roll: number): number => {
  const [a, b] = FISHES[id].kg;
  return a + (b - a) * roll ** 2.4;
};

/** Longueur de fil au moulinet, en mètres : au-delà, plus rien à donner. */
export const SPOOL = 20;
/** Tension sous laquelle l'hameçon ne tient plus que par lui-même ; à 1, le fil est à bout. */
export const SLACK = 0.1;

export class Line {
  phase: Phase = 'attente';
  /** Tension du fil : 1, il est à bout. */
  tension = 0;
  /** Souffle qui lui reste, de 1 à 0. */
  breath = 1;
  running = false;
  /** Du pêcheur au poisson, en mètres ; à tenir à jour si l'un des deux bouge. */
  out = 0;
  /** De quel côté il tire en ce moment, de -1 à 1. */
  side = 0;
  private left = 0;
  private nibbles = 0;
  /** Tenue de l'hameçon, selon l'instant du ferrage. */
  private firm = 0.5;
  private slack = 0;
  private over = 0;
  private readonly fish: Fish;
  /** Sa force à lui, selon sa taille. */
  private readonly power: number;

  /** `supple` : souplesse de la canne, qui amortit les coups. */
  constructor(private readonly plenty: number, readonly id: FishId, readonly kg: number, private readonly supple = 0.4, private readonly rand: () => number = Math.random) {
    this.fish = FISHES[id];
    const [a, b] = this.fish.kg;
    this.power = this.fish.power * (0.6 + 0.4 * ((kg - a) / (b - a)) ** 0.5);
    this.wait();
  }

  private wait(): void {
    this.phase = 'attente';
    this.left = (5 + 9 * this.rand()) / this.plenty;
    this.nibbles = this.fish.nibbles;
  }

  /** `pull` : on tire. Renvoie ce qui vient de changer, s'il y a lieu. */
  update(dt: number, pull = false): Event | null {
    if (this.phase === 'combat') return this.fight(dt, pull);
    if ((this.left -= dt) > 0) return null;
    if (this.phase === 'attente' || (this.phase === 'fremit' && this.nibbles > 0)) {
      this.phase = 'fremit';
      this.nibbles--;
      this.left = 0.5 + 0.9 * this.rand();
      return 'touche';
    }
    if (this.phase === 'fremit') {
      this.phase = 'prise';
      this.left = this.fish.window;
      return 'prise';
    }
    this.wait();
    return 'echappe';
  }

  /** Relève la ligne. Ferré si le bouchon plonge, effarouché s'il ne faisait que frémir. `out` : distance du bouchon. */
  strike(out: number): 'ferre' | 'effarouche' | 'rien' {
    if (this.phase !== 'prise') return this.phase === 'fremit' ? 'effarouche' : 'rien';
    // Ni du bout des lèvres, ni quand il recrache déjà : le bon moment est au milieu.
    const at = 1 - this.left / this.fish.window;
    this.firm = Math.max(0.15, 1 - Math.max(0, Math.abs(at - 0.42) - 0.22) * 2.2);
    this.phase = 'combat';
    this.out = out;
    this.tension = 0.3;
    this.running = true;
    this.left = this.fish.run * 0.6;
    this.side = this.rand() * 2 - 1;
    return 'ferre';
  }

  /** Bien piqué, de 0 à 1. */
  get hooked(): number {
    return this.firm;
  }

  private fight(dt: number, pull: boolean): Event | null {
    let event: Event | null = null;
    if ((this.left -= dt) <= 0 && (this.breath > 0 || this.running)) {
      this.running = !this.running && this.breath > 0.02;
      // Fatigué, il fuit moins longtemps et se repose davantage.
      this.left = this.running ? this.fish.run * (0.5 + 0.5 * this.breath) * (0.75 + 0.5 * this.rand()) : this.fish.rest * (1.3 - 0.4 * this.breath) * (0.8 + 0.4 * this.rand());
      if (this.running) this.side = this.rand() * 2 - 1;
      event = this.running ? 'fuite' : 'repos';
    }
    const drive = this.power * (this.running ? 0.45 + 0.55 * this.breath : 0.16), end = this.out >= SPOOL;
    const held = pull || end, want = held ? 0.32 + drive * 1.56 : this.running ? 0.13 + 0.34 * drive : 0.02;
    this.tension += (want - this.tension) * (1 - Math.exp(-dt * (held ? 1.5 * (1 - 0.45 * this.supple) : 3.4)));
    const flow = pull ? 1.2 * (1 - drive * 1.3) : this.running ? -2.1 * drive - 0.2 : 0;
    this.out = Math.min(SPOOL, Math.max(0, this.out - flow * dt));

    // C'est de tirer contre le fil qui l'épuise.
    if (this.breath > 0) {
      this.breath -= (dt * (this.running ? 0.05 + 0.3 * this.tension : 0.02 + 0.06 * this.tension)) / this.fish.wind;
      if (this.breath <= 0) {
        this.breath = 0;
        this.running = false;
        event = 'epuise';
      }
    }
    this.over = this.tension > 1 ? this.over + dt : Math.max(0, this.over - dt);
    if (this.over > 0.45) return 'casse';
    this.slack = this.tension < SLACK ? this.slack + dt : Math.max(0, this.slack - 2 * dt);
    if (this.slack > 0.5 + 1.7 * this.firm) return 'decroche';
    return event;
  }
}
