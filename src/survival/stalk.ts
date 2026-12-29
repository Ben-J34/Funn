/**
 * L'affût : approcher bas, lentement, contre le vent. Sans Three.js.
 * Ce n'est qu'une façon de marcher : les bêtes gardent leur caractère, elles t'entendent et te voient moins.
 */

export interface Stance {
  /** Un outil monté, qui mord. */
  armed: boolean;
  /** À bord, sur l'épave, au panneau, à la longue-vue ou une ligne à l'eau. */
  busy: boolean;
  /** Eau où l'on trempe. */
  depth: number;
}
export const canStalk = (s: Stance): boolean => s.armed && !s.busy && s.depth < 0.5;

/** Allure à l'affût, en part de la marche. */
export const CREEP = 0.52;
/** Ce que les bêtes perçoivent encore de toi : à moitié en avançant, moins si tu ne bouges plus. */
export const quiet = (stalking: boolean, pace: number): number => (stalking ? 0.36 + 0.18 * Math.min(1, Math.max(0, pace)) : 1);

/**
 * L'odeur : plus d'un si le vent va de toi vers la bête, moins s'il vient d'elle.
 * `dx, dz` : de toi vers elle. `wind` : où va le vent, et sa force. `shelter` : la jungle l'arrête.
 */
export function scentOf(dx: number, dz: number, wind: { x: number; z: number; force: number }, shelter = 0): number {
  const d = Math.hypot(dx, dz) || 1, along = (dx * wind.x + dz * wind.z) / d, k = Math.min(1.2, wind.force) * (1 - 0.7 * shelter);
  return 1 + along * k * (along > 0 ? 0.42 : 0.2);
}
/** Ce que l'on sent du vent, dit en peu de mots ; rien s'il passe de côté. */
export function windWord(scent: number): string {
  return scent > 1.12 ? ' Le vent lui porte ton odeur.' : scent < 0.92 ? ' Le vent vient d’elle : elle ne te sent pas.' : '';
}

/** Force d'un coup sur une bête qui n'a rien vu venir. */
export const surprise = (stalking: boolean, alert: number, fleeing: boolean): number => (stalking && !fleeing && alert < 0.4 ? 1.8 : 1);
