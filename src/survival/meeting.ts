import { assemble, cook, usesOf } from '../craft/assemble';
import { BASES, pieceCount, type Matter } from '../craft/matter';
import { fits, type Role } from '../craft/plans';
import { bake } from '../craft/kiln';
import { isTool } from '../craft/sort';
import { manners, tide, type Vogue } from './customs';

/**
 * La rencontre : confiance, manques de chacun et troc. Sans Three.js.
 * On ne parle pas la même langue : un manque se mime (un rôle, jamais une matière), une réponse se lit dans un geste.
 */
export type Who = 'ancienne' | 'pecheur' | 'vanniere';
export const FOLK: Who[] = ['ancienne', 'pecheur', 'vanniere'];

/** Ils observent de loin, puis restent, puis font une place. */
export type Stage = 'guet' | 'accueil' | 'amitie';
const WELCOME = 0.3, FRIEND = 0.75;

/** Ce que font les mains. */
export type Sign = 'salut' | 'oui' | 'non' | 'coeur' | 'encore' | 'recul' | 'tendre' | 'ramasser' | 'noue' | 'tranche' | 'souffle' | 'etend' | 'petrit' | 'pince' | 'mange' | 'dresse' | 'colle' | 'demande' | 'frappe' | 'creuse' | 'toit' | 'dort' | 'boit' | 'compte' | 'grand' | 'chauffe' | 'visiere' | 'designe';

/** `from` : époque à partir de laquelle cela compte pour eux ; dès le début si rien n'est dit. */
interface Need { role: Role; sign: Sign; text: string; from?: number }
/** Ce qui manque à chacun, et comment il le montre. */
export const NEEDS: Record<Who, Need[]> = {
  pecheur: [
    { role: 'lien', sign: 'noue', text: 'Il noue quelque chose d’invisible, et tire dessus : ça tient.' },
    { role: 'lame', sign: 'tranche', text: 'Il passe le tranchant de sa main sur sa paume, d’un coup sec.' },
    { role: 'tige', sign: 'souffle', text: 'Il souffle dans son poing, comme dans une chose creuse, puis montre l’eau.' },
  ],
  vanniere: [
    { role: 'nappe', sign: 'etend', text: 'Elle lisse du plat des mains une étendue qui n’est pas là.' },
    { role: 'terre', sign: 'petrit', text: 'Elle pétrit le vide, puis se frotte les doigts.' },
    { role: 'perle', sign: 'pince', text: 'Elle pince un rien entre deux doigts, et le porte à son cou.' },
    { role: 'dur', sign: 'frappe', text: 'Elle cogne son poing dans sa paume, trois fois, puis montre l’ouvrage à finir.', from: 3 },
  ],
  ancienne: [
    { role: 'vivre', sign: 'mange', text: 'Elle porte ses doigts réunis à sa bouche.' },
    { role: 'manche', sign: 'dresse', text: 'Elle dresse devant elle quelque chose de long et de droit, plus haut qu’elle.' },
    { role: 'poix', sign: 'colle', text: 'Elle presse ses paumes l’une contre l’autre, et tire : elles ne se décollent plus.' },
    { role: 'metal', sign: 'souffle', text: 'Elle montre une braise, souffle dessus, puis plie entre ses doigts quelque chose qui résiste sans rompre.', from: 3 },
  ],
};

const made = (...parts: Matter[]) => assemble(parts).item, { liane, bois, fougere, silex, pierre, os, sel, nacre, obsidienne, poisson, argile, etain, rouge, cuivre } = BASES;
const cord = made(liane, liane), blade = made(silex, pierre);
/** Ce que chacun propose, à tour de rôle ; `rare` : ce qu'il a fallu aller chercher loin. */
export interface Ware { matter: Matter; rare: number; from?: number }
export const WARES: Record<Who, Ware[]> = {
  pecheur: [{ matter: made(blade, os), rare: 1 }, { matter: cook(poisson)!, rare: 0.8 }, { matter: nacre, rare: 1.5 }, { matter: etain, rare: 1.6, from: 3 }],
  vanniere: [{ matter: cord, rare: 1 }, { matter: made(bois, bois, liane), rare: 1 }, { matter: made(fougere, fougere, liane), rare: 1 }, { matter: bake(made(argile, argile))!, rare: 1.4, from: 2 }],
  ancienne: [{ matter: sel, rare: 1.6 }, { matter: obsidienne, rare: 1.8 }, { matter: cord, rare: 1 }, { matter: cuivre, rare: 1.5, from: 3 }, { matter: rouge, rare: 1.4, from: 4 }],
};

/** Valeur d'une chose : ce qu'elle sait faire, et le travail qu'elle a demandé. Ce qui est beau et ne sert à rien vaut le plus. */
export function worth(m: Matter): number {
  return 0.35 + 0.9 * Math.max(...Object.values(usesOf(m))) + 0.4 * (Math.min(6, pieceCount(m)) - 1) + (m.plan ? 0.3 : 0) + (isGift(m) ? 2 : 0);
}
export const isGift = (m: Matter) => m.plan === 'parure';
/** Ce qui bat, luit et tremble leur fait peur. */
export const isDread = (m: Matter) => m.props.instabilite > 0.5;

export interface Reply {
  sign: Sign;
  text: string;
  /** L'objet a-t-il changé de mains, et contre quoi ? */
  taken: boolean;
  back: Matter | null;
}
export interface Bond { trust: number; credit: Partial<Record<Who, number>>; turn: Partial<Record<Who, number>>; /** Clé de la dernière chose rendue en silence. */ last?: string; /** L'époque qui gagne le foyer. */ vogue?: Vogue }

const SHE = (who: Who) => who !== 'pecheur';
const pronoun = (who: Who) => (SHE(who) ? 'Elle' : 'Il');

export class Meeting {
  /** Époque du joueur : eux aussi en savent davantage quand il en sait davantage. */
  era = 0;
  /** Ce que vaut son geste, à l'échange. */
  charm = 1;
  trust: number;
  /** Ce qui a déjà été donné, sans contrepartie encore ; et combien d'échanges ont eu lieu avec chacun. */
  private readonly credit: Partial<Record<Who, number>>;
  private readonly turn: Partial<Record<Who, number>>;
  /** Dernière chose rendue en silence : jamais deux fois la même de suite. */
  lately = '';
  private readonly greeted = new Map<Who, number>();

  constructor(bond?: Bond) {
    this.trust = bond?.trust ?? 0;
    this.credit = { ...bond?.credit };
    this.turn = { ...bond?.turn };
    this.lately = bond?.last ?? '';
    this.vogue = bond?.vogue ?? null;
  }

  toJSON(): Bond {
    return { trust: +this.trust.toFixed(3), credit: this.credit, turn: this.turn, ...(this.lately && { last: this.lately }), ...(this.vogue && { vogue: this.vogue }) };
  }

  /** Ce qu'ils prennent de l'époque du joueur, une fois qu'il est des leurs. Ils partent de la pierre polie, et n'y viennent pas tous le même jour. */
  vogue: Vogue | null = null;
  follow(days: number): void {
    this.vogue = tide(this.vogue ?? { era: 1, from: 1, since: days }, this.stage === 'amitie' ? this.era : 1, days);
  }
  mannersOf(seed: number, who: Who, days: number): number {
    return this.vogue ? manners(seed, this.vogue, who, days) : 1;
  }

  get stage(): Stage {
    return this.trust >= FRIEND ? 'amitie' : this.trust >= WELCOME - 1e-6 ? 'accueil' : 'guet';
  }

  private gain(by: number): void {
    this.trust = Math.min(1, this.trust + by);
  }

  need(who: Who): Need {
    const all = this.now(NEEDS[who]);
    return all[(this.turn[who] ?? 0) % all.length];
  }

  ware(who: Who): Ware {
    const all = this.now(WARES[who]);
    return all[(this.turn[who] ?? 0) % all.length];
  }

  private now<T extends { from?: number }>(all: T[]): T[] {
    return all.filter((o) => (o.from ?? 0) <= this.era);
  }

  /** Une chose laissée près du feu, quand personne n'ose encore venir : on la prend, et on rend selon ce qu'elle vaut. */
  silent(m: Matter): Matter | null {
    if (isDread(m)) return null;
    const mine = FOLK.flatMap((w) => this.now(WARES[w])).filter((g) => g.matter.key !== m.key && g.matter.key !== this.lately);
    const fair = worth(m) * 1.15 * this.charm, pick = mine.reduce((a, b) => (Math.abs(price(b) - fair) < Math.abs(price(a) - fair) ? b : a));
    this.gain(isGift(m) ? WELCOME : 0.15);
    this.lately = pick.matter.key;
    return pick.matter;
  }

  /** Entre amis, on laisse parfois une chose sur la pierre, sans rien attendre : jamais deux fois la même de suite, ni ce qui vient de trop loin. */
  present(roll: number): Matter | null {
    const mine = FOLK.flatMap((w) => this.now(WARES[w])).filter((g) => g.rare <= 1.5 && g.matter.key !== this.lately);
    if (this.stage !== 'amitie') return null;
    this.lately = mine[Math.floor(roll * mine.length) % mine.length].matter.key;
    return mine.find((g) => g.matter.key === this.lately)!.matter;
  }

  /** Mains vides, paume levée. On répond, puis on mime ce qui manque. */
  greet(who: Who, days: number): Reply {
    const day = Math.floor(days), { sign, text } = this.need(who);
    if (this.greeted.get(who) !== day) this.gain(0.02);
    this.greeted.set(who, day);
    return { sign, text: `${text} Dans son autre main : ${this.ware(who).matter.name}.`, taken: false, back: null };
  }

  /** On tend quelque chose. Seul ce qui manque est accepté : rien ne se perd par erreur. */
  give(who: Who, m: Matter): Reply {
    const he = pronoun(who), no = (sign: Sign, text: string): Reply => ({ sign, text, taken: false, back: null });
    if (isDread(m)) return no('recul', `${he} recule d’un pas. Cela bat encore.`);
    if (isGift(m)) {
      this.gain(0.2);
      return { sign: 'coeur', text: `${he} la tourne dans la lumière, longtemps, puis pose la main sur sa poitrine.`, taken: true, back: this.pay(who) };
    }
    const need = this.need(who);
    if (!fits(need.role, m, usesOf(m)) || (isTool(m) && m.plan !== 'eclat')) return no(need.sign, `${he} repousse doucement ta main. ${need.text}`);
    const due = price(this.ware(who)), credit = (this.credit[who] ?? 0) + worth(m) * 1.6 * this.charm;
    if (credit < due) {
      this.credit[who] = credit;
      return { sign: 'encore', text: `${he} le prend, et garde la main ouverte. Il en faudrait encore.`, taken: true, back: null };
    }
    this.gain(0.08);
    return { sign: 'tendre', text: `${he} hoche la tête, et te tend ce que son autre main gardait.`, taken: true, back: this.pay(who) };
  }

  /** Remet ce qui était promis, et passe à un autre manque, un autre bien. */
  private pay(who: Who): Matter {
    const { matter } = this.ware(who);
    this.credit[who] = 0;
    this.turn[who] = (this.turn[who] ?? 0) + 1;
    return matter;
  }

  /** Une pierre lancée, un coup : il faudra tout recommencer, ou presque. */
  hurt(): void {
    this.trust = Math.min(this.trust * 0.4, WELCOME * 0.6);
  }
}

const price = ({ matter, rare }: { matter: Matter; rare: number }) => worth(matter) * rare;
