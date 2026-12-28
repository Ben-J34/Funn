import type { Matter } from '../craft/matter';
import type { Vec } from './solids';

/**
 * Ce que pèse un objet, et ce que l'air et l'eau en font. Sans Three.js, et sans nommer de matière :
 * la densité se déduit de la dureté et de ce qui brûle, la prise au vent de la souplesse.
 */
export const GRAVITY = 9.81;

export interface Body {
  /** Kilos par litre. */
  density: number;
  /** Freinage de l'air : l'accélération vaut `drag` × vitesse relative au carré. */
  drag: number;
  floats: boolean;
  /** Part du choc rendue, part de la glissade mangée. */
  spring: number;
  rub: number;
  /** Long : il se couche au lieu de rouler. */
  long: boolean;
}

/** Ce qui est dur et ne brûle pas est de pierre ou de métal ; ce qui brûle ou vit est plein d'air. */
export function densityOf(m: Matter): number {
  const { durete, inflammabilite, vivant, instabilite } = m.props;
  const mineral = Math.max(0, 1 - 1.5 * inflammabilite - vivant);
  return Math.max(0.12, 0.5 + 0.35 * durete + mineral * (0.35 + 1.5 * durete) - 0.35 * instabilite * vivant);
}

export function bodyOf(m: Matter): Body {
  const { durete, souplesse } = m.props, density = densityOf(m), long = !!m.plan || (durete > 0.35 && durete < 0.7 && density < 0.95);
  const litres = Math.max(0.05, m.mass) / density, side = Math.cbrt(litres) * 0.1;
  // Une nappe molle se déploie et offre bien plus de surface que le même poids ramassé.
  const area = side * side * (1 + 60 * Math.max(0, souplesse - 0.55) ** 1.2 * (1.4 - durete));
  return {
    density, long, floats: density < 0.98,
    drag: (0.6 * area) / Math.max(0.05, m.mass),
    spring: long ? 0.08 : Math.max(0.05, 0.42 * durete - 0.2 * souplesse),
    rub: long ? 0.35 : 0.14 + 0.3 * Math.max(0, souplesse - 0.4),
  };
}

/** Un pas de chute libre dans l'air qui passe. Modifie `v`. */
export function fall(v: Vec, body: Body, air: readonly [number, number], h: number): void {
  v[1] -= GRAVITY * h;
  const x = v[0] - air[0], y = v[1], z = v[2] - air[1], fast = Math.hypot(x, y, z);
  // Forme implicite : même une plume ne repart pas en arrière sur un pas trop long.
  const k = 1 / (1 + body.drag * fast * h);
  v[0] = air[0] + x * k;
  v[1] = y * k;
  v[2] = air[1] + z * k;
}

/** Ce que la houle pousse vers le rivage, et la part du vent qu'elle garde. */
const SURF = 0.42, SKIN = 0.035;

/**
 * Un pas dans l'eau. `sea` : hauteur de la surface ici ; `up` : sens où le fond remonte (unitaire).
 * Ce qui flotte danse sur la vague et dérive vers la rive ; le reste coule lentement. Modifie `p` et `v`.
 */
export function swim(p: Vec, v: Vec, body: Body, sea: number, up: readonly [number, number], air: readonly [number, number], h: number): void {
  const wet = Math.min(1, Math.max(0, (sea - p[1] + 0.06) / 0.12));
  // Archimède, moins le poids ; l'eau freine tout.
  v[1] += (GRAVITY * wet * Math.min(3, 1 / body.density) - GRAVITY) * h;
  const slow = Math.exp(-h * wet * (body.floats ? 5 : 7)), still = Math.exp(-h * wet * 1.6);
  v[1] *= slow;
  const goX = body.floats ? up[0] * SURF + air[0] * SKIN : 0, goZ = body.floats ? up[1] * SURF + air[1] * SKIN : 0;
  v[0] = goX + (v[0] - goX) * still;
  v[2] = goZ + (v[2] - goZ) * still;
  for (let c = 0; c < 3; c++) p[c] += v[c] * h;
}
