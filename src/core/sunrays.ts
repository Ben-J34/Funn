/** Règles des rayons de soleil, sans Three.js : quand on les voit, et jusqu'où ils ont le droit de voiler l'image. */

/** Au-delà de ce débord hors du champ, en radians, plus aucun rayon. */
export const FADE_OUT = 0.3;
/** Clarté la plus forte qu'un rayon peut ajouter, et distance sous laquelle rien n'est voilé (en mètres : plein début, plein effet). */
export const VEIL = { most: 0.2, clear: 3, full: 18 };

/**
 * Force des rayons, de 0 à 1 : pleine quand le soleil est dans l'image, nulle dès qu'il s'en éloigne d'une vingtaine de degrés.
 * `toward` : cosinus entre le regard et l'astre ; `fov` : champ vertical en degrés ; `aspect` : largeur sur hauteur.
 */
export function raysAt(toward: number, fov: number, aspect: number): number {
  const half = Math.tan((fov * Math.PI) / 360), corner = Math.atan(half * Math.hypot(1, aspect));
  const out = (Math.acos(Math.min(1, Math.max(-1, toward))) - corner) / FADE_OUT;
  const t = Math.min(1, Math.max(0, 1 - out));
  return t * t * (3 - 2 * t);
}
