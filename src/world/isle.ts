import { load, type Place } from '../survival/save';

/**
 * Quelle île est chargée. Une seule à la fois : changer d'île recharge la page, et tout ce qui se place
 * au démarrage (arbres, rochers, épave…) le lit d'ici. Les fils de calcul reçoivent le choix avec leur tâche.
 */
export type IsleId = Place;

export interface Isle {
  id: IsleId;
  name: string;
  /** Côté du monde, en mètres : relief dessiné et relevé pour la mer. */
  size: number;
  /** Distance du centre où la barre arrête le radeau. */
  bar: number;
  /** Côté du passage : 1 vers le couchant, -1 vers le levant. */
  way: 1 | -1;
  /** Mètres autour du centre où l'on cherche où semer. */
  reach: number;
  /** Part de la brume : une grande île se lit de loin. */
  haze: number;
}

export const ISLES: Record<IsleId, Isle> = {
  epave: { id: 'epave', name: 'l’île à l’épave', size: 240, bar: 165, way: 1, reach: 64, haze: 1 },
  grande: { id: 'grande', name: 'la grande île', size: 420, bar: 215, way: -1, reach: 126, haze: 0.55 },
};

export const isIsle = (v: unknown): v is IsleId => typeof v === 'string' && v in ISLES;

/** L'île où la sauvegarde s'est arrêtée. `?ile=grande` la force, en développement seulement. */
function saved(): IsleId {
  try {
    const forced = import.meta.env.DEV && new URLSearchParams(location.search).get('ile');
    return isIsle(forced) ? forced : (load()?.isle ?? 'epave');
  } catch {
    return 'epave'; // fil séparé ou tests
  }
}

export let isle: Isle = ISLES[saved()];
export let WORLD_SIZE = isle.size;

export function setIsle(id: IsleId): void {
  isle = ISLES[id];
  WORLD_SIZE = isle.size;
}
