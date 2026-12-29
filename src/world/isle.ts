import { farNumber, farOf, isPlace, type Far } from '../survival/isles';
import { load, type Place } from '../survival/save';
import { placeName } from '../survival/voyage';

/**
 * Quelle île est chargée. Une seule à la fois : changer d'île recharge la page, et tout ce qui se place
 * au démarrage (arbres, rochers, épave…) le lit d'ici. Les fils de calcul reçoivent le choix avec leur tâche.
 */
export type IsleId = Place;

export interface Isle {
  id: IsleId;
  name: string;
  /** Côté du monde, en mètres : relief dessiné et relevé pour la mer. Un multiple de 30, la taille d'une tuile. */
  size: number;
  /** Distance du centre où la barre arrête le radeau. */
  bar: number;
  /** Côté du passage : 1 vers le couchant, -1 vers le levant, 0 des deux côtés. */
  way: 1 | -1 | 0;
  /** Mètres autour du centre où l'on cherche où semer. */
  reach: number;
  /** Part de la brume : une grande île se lit de loin. */
  haze: number;
  /** Graine de la partie : le relief des îles lointaines en dépend. */
  seed: number;
  /** Une île tirée au sort, et son rang ; null pour les deux premières. */
  far: Far | null;
}

/** Brume de chaque visage : le marais s'y noie, l'anneau est net. */
const HAZE = { foret: 0.8, dent: 0.7, croissant: 0.75, table: 0.6, atoll: 0.45, marais: 1.15 };

export function isleOf(id: IsleId, seed = 0): Isle {
  const n = farNumber(id), name = placeName(id, seed);
  if (id === 'epave') return { id, name, size: 240, bar: 165, way: 1, reach: 64, haze: 1, seed, far: null };
  if (!n) return { id, name, size: 420, bar: 215, way: 0, reach: 126, haze: 0.55, seed, far: null };
  const far = farOf(seed, n);
  return { id, name, size: 300, bar: 190, way: 0, reach: Math.min(104, Math.round(far.radius * 1.25)), haze: HAZE[far.face], seed, far };
}

/** L'île où la sauvegarde s'est arrêtée. `?ile=grande` ou `?ile=ile-3&graine=5` la force, en développement seulement. */
function saved(): Isle {
  try {
    const asked = import.meta.env.DEV ? new URLSearchParams(location.search) : null, forced = asked?.get('ile'), s = load(), seed = Number(asked?.get('graine') ?? s?.seed ?? 0) || 0;
    return isleOf(isPlace(forced) ? forced : (s?.isle ?? 'epave'), seed);
  } catch {
    return isleOf('epave'); // fil séparé ou tests
  }
}

export let isle: Isle = saved();
export let WORLD_SIZE = isle.size;

export function setIsle(id: IsleId, seed = 0): void {
  isle = isleOf(id, seed);
  WORLD_SIZE = isle.size;
}

/** Le temps d'un calcul, sur une autre île ; celle qui est chargée revient aussitôt, inchangée. */
export function visiting<T>(id: IsleId, seed: number, run: () => T): T {
  const here = isle;
  setIsle(id, seed);
  try {
    return run();
  } finally {
    isle = here;
    WORLD_SIZE = here.size;
  }
}
