import { usesOf } from './assemble';
import type { Stack } from './bag';
import { PLANS, servings, type PlanId } from './plans';
import { pieceCount, type Matter, type Property } from './matter';

/** Rangement du sac. Comme ailleurs dans ce dossier, tout se lit dans l'objet : aucune matière n'est nommée. */
export const FAMILIES = ['outil', 'vivre', 'camp', 'creation', 'matiere'] as const;
export type Family = (typeof FAMILIES)[number];

export const FAMILY_LABELS: Record<Family, string> = {
  outil: 'Outils', vivre: 'À manger', camp: 'À bâtir', creation: 'Pièces et trouvailles', matiere: 'Matières',
};

/** Ce qui sert tenu en main, du plus recherché au plus simple. */
const TOOLS: PlanId[] = ['cognee', 'pic', 'coupecoupe', 'hache', 'lance', 'couteau', 'canne', 'masse', 'houe', 'faucille', 'pelle', 'outre', 'fanal', 'torche', 'longuevue', 'rame', 'fonte', 'eclat'];
const CAMP: PlanId[] = ['flotteur', 'balancier', 'voile', 'gouvernail', 'claie', 'torchis', 'mur', 'moellon', 'litiere', 'porte', 'soufflet', 'conduite', 'membrure', 'bordage', 'pirogue', 'double', 'voilier', 'goelette'];

export const isTool = (m: Matter): boolean => !!m.plan && TOOLS.includes(m.plan);

export function familyOf(m: Matter): Family {
  if (isTool(m)) return 'outil';
  if (m.plan && servings(m.plan)) return 'vivre';
  if (m.plan && (CAMP.includes(m.plan) || PLANS.some((p) => p.id === m.plan && p.structure))) return 'camp';
  const u = usesOf(m);
  // Une tige se mâche au besoin, mais on la cherche d'abord pour nouer.
  if (!m.plan && u.nourrir > 0.25 && u.nourrir >= 1.3 * Math.max(u.bruler, u.lier)) return 'vivre';
  return pieceCount(m) === 1 ? 'matiere' : 'creation';
}

/** Famille de ce que donne un plan, avant même de l'avoir fait. */
export const familyOfPlan = (plan: PlanId): Family => familyOf({ key: '', name: '', mass: 0, content: {}, props: { durete: 0, inflammabilite: 0, souplesse: 0, vivant: 0, instabilite: 0 }, uses: { frapper: 0, trancher: 0, lier: 0, bruler: 0, eclairer: 0, nourrir: 0 }, plan });

/** Range par famille, puis par utilité pour les outils et par nom pour le reste. */
export function sorted(stacks: readonly Stack[]): Stack[] {
  const rank = (m: Matter) => (isTool(m) ? TOOLS.indexOf(m.plan!) : 0);
  return [...stacks].sort((a, b) =>
    FAMILIES.indexOf(familyOf(a.matter)) - FAMILIES.indexOf(familyOf(b.matter)) || rank(a.matter) - rank(b.matter) || a.matter.name.localeCompare(b.matter.name, 'fr'));
}

/** Du plus au moins marqué pour une propriété. */
export const byProperty = (stacks: readonly Stack[], k: Property): Stack[] => [...stacks].sort((a, b) => b.matter.props[k] - a.matter.props[k]);
