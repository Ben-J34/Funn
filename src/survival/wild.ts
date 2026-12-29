import { draw } from './eras';
import { NATURE, type Species } from './hunt';
import { vigour } from './seasons';

/**
 * Les bêtes sauvages vont et viennent : chacune a ses bons et ses mauvais jours, et trop de chasse les raréfie. Rien ne disparaît jamais :
 * qu'on les laisse tranquilles, elles reviennent, plus vite quand tout pousse. Sans Three.js ; seul ce que la chasse a pris est sauvegardé.
 */
/** Part prise par la chasse, le jour où on l'a comptée ; `told` : on l'a remarqué. */
export interface Loss { lost: number; day: number; told?: true }
export type Toll = Partial<Record<Species, Loss>>;

/** Ce qui reste toujours, et jours qu'il faut pour que la moitié revienne. */
const LEAST = 0.2, HALF = 3.5;
/** Durée d'une humeur de l'île, en jours. */
export const SPELL = 6;
const FEW = 0.55, BACK = 0.25;

const MANY: Partial<Record<Species, string>> = {
  crabe: 'crabes', lapin: 'lapins', rale: 'râles', sanglier: 'sangliers', chevre: 'chèvres', sarcelle: 'sarcelles', cerf: 'cerfs', faisan: 'faisans', iguane: 'iguanes',
};
const hunted = (s: Species): boolean => !!MANY[s];

/** L'espèce que les jours favorisent, et celle qu'ils éclaircissent, parmi celles d'ici. */
export function spellOf(seed: number, place: number, days: number, here: readonly Species[]): { good: Species | null; lean: Species | null } {
  const n = Math.floor(days / SPELL), all = here.filter(hunted);
  // Les premiers jours, l'île est ce qu'elle a toujours été.
  if (!n || all.length < 2) return { good: null, lean: null };
  const pick = (k: number) => all[Math.floor(draw(seed, 6100 + place * 7 + k, n) * all.length)], good = draw(seed, 6103 + place * 7, n) < 0.7 ? pick(1) : null, lean = draw(seed, 6104 + place * 7, n) < 0.6 ? pick(2) : null;
  return { good, lean: lean === good ? null : lean };
}

export class Wild {
  /** Celles qui vivent ici, et combien elles sont au plus. */
  here: Partial<Record<Species, number>> = {};
  private spell = -1;

  constructor(readonly toll: Toll = {}, public seed = 0, private readonly place = 0) {}

  /** Au chargement : ce qui est déjà là ne s'annonce pas. */
  begin(days: number): void {
    this.spell = Math.floor(days / SPELL);
  }

  private lost(s: Species, days: number): number {
    const t = this.toll[s];
    return t ? t.lost * 0.5 ** ((Math.max(0, days - t.day) * vigour(days)) / HALF) : 0;
  }
  private get kinds(): Species[] {
    return Object.keys(this.here) as Species[];
  }

  /** On en a pris une. */
  took(s: Species, days: number): void {
    const t = this.toll[s];
    this.toll[s] = { ...t, lost: Math.min(1 - LEAST, this.lost(s, days) + 0.9 / Math.max(3, this.here[s] ?? 6)), day: days };
  }

  /** Part de celles qui sortent d'ordinaire et que l'on voit vraiment ; au-dessus de 1, il en vient même hors saison. */
  share(s: Species, days: number): number {
    if (NATURE[s].spared) return 1;
    const { good, lean } = spellOf(this.seed, this.place, days, this.kinds);
    return Math.max(LEAST, (s === good ? 1.35 : s === lean ? 0.6 : 1) * (1 - this.lost(s, days)));
  }

  /** Ce que l'on remarque au matin, ou null. Une seule chose à la fois. */
  news(days: number): string | null {
    for (const s of this.kinds) {
      const t = this.toll[s], lost = this.lost(s, days);
      if (!t || !hunted(s)) continue;
      if (!t.told && lost > FEW) {
        t.told = true;
        return `Les ${MANY[s]} se font rares, et ceux qui restent se méfient. Il vaudrait mieux chasser autre chose, quelque temps.`.replace('ceux', FEMININE.has(s) ? 'celles' : 'ceux');
      }
      if (t.told && lost < BACK) {
        delete t.told;
        return `Des traces fraîches, ce matin : les ${MANY[s]} sont ${FEMININE.has(s) ? 'revenues' : 'revenus'}.`;
      }
    }
    const n = Math.floor(days / SPELL), was = this.spell;
    this.spell = n;
    if (n === was || was < 0) return null;
    const { good, lean } = spellOf(this.seed, this.place, days, this.kinds);
    return good && !this.toll[good]?.told ? `Il y a des ${MANY[good]} partout, ces jours-ci.` : lean ? `On ne croise presque plus de ${MANY[lean]}. ${FEMININE.has(lean) ? 'Elles' : 'Ils'} ont dû trouver mieux ailleurs, pour un temps.` : null;
  }
  /** Ce qui compte encore. */
  save(days: number): Toll | undefined {
    const left = (Object.entries(this.toll) as [Species, Loss][]).filter(([s, t]) => t.told || this.lost(s, days) > 0.02);
    return left.length ? Object.fromEntries(left) : undefined;
  }
}
const FEMININE = new Set<Species>(['chevre', 'sarcelle']);

export function readToll(v: unknown): Toll | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const all = Object.entries(v as Record<string, Loss | null>).filter(([s, t]) => s in NATURE && ok(t?.lost) && ok(t?.day)).map(([s, t]) => [s, { lost: Math.min(1 - LEAST, t!.lost), day: t!.day, ...(t!.told === true && { told: true as const }) }]);
  return all.length ? Object.fromEntries(all) : undefined;
}
