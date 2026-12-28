/**
 * Ce que le relief cache : inutile de dessiner ce qui se trouve derrière une colline.
 * Fonction pure, sans Three.js. Prudente : au moindre doute, l'objet reste affiché.
 */

/** Le sol lointain est dessiné plus grossièrement que le relevé : une crête peut y être rabotée d'autant. */
const MARGIN = 0.8;
/** Écart entre deux sondages le long d'un rayon, et entre deux rayons voisins. */
const STEP = 2, SPREAD = 3;

export interface Eye { x: number; y: number; z: number }

/** `limit` : au-delà, plus aucun relief à craindre. Vrai si un cylindre de rayon `radius` dont le sommet est à `top` est entièrement derrière le relief. */
export function hiddenByRelief(at: (x: number, z: number) => number, eye: Eye, x: number, z: number, top: number, radius: number, limit = Infinity): boolean {
  const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz), near = d - radius;
  if (near < 10) return false;
  // Point du cylindre vu le plus haut : son bord proche s'il nous dépasse, son bord lointain sinon.
  const slope = (top - eye.y) / (top > eye.y ? near : d + radius);
  const rays = Math.ceil(radius / SPREAD), ax = -dz / d, az = dx / d;
  for (let i = -rays; i <= rays; i++) {
    const side = rays ? (i / rays) * radius : 0, ux = (dx + ax * side) / d, uz = (dz + az * side) / d;
    let blocked = false;
    for (let s = STEP; s < Math.min(near, limit) && !blocked; s += STEP) blocked = at(eye.x + ux * s, eye.z + uz * s) - MARGIN > eye.y + slope * s;
    if (!blocked) return false;
  }
  return true;
}
