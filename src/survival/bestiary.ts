import { FISH_IDS, type FishId } from '../craft/fish';
import type { Species } from './hunt';

/**
 * Le bestiaire : ce qui vit ici, tel qu'on l'a vu puis pris. Voir une bête d'assez près, ou de loin dans la longue-vue,
 * ouvre sa page ; la prendre la complète. Sans Three.js.
 */
export type BeastId = FishId | Species | 'mouette' | 'passereau' | 'papillon' | 'luciole' | 'chauvesouris' | 'dauphin' | 'ara' | 'baleine';

export interface Beast {
  id: BeastId;
  name: string;
  /** Ce qu'on en devine sans l'avoir vue. */
  hint: string;
  /** Ce qu'on en voit. */
  life: string;
  where: string;
  when: string;
  /** Ce qu'on a compris en la prenant ; rien si elle ne se prend pas. */
  use?: string;
}

export const REALMS: { name: string; beasts: Beast[] }[] = [
  {
    name: 'À terre',
    beasts: [
      { id: 'crabe', name: 'Crabe', hint: 'Des pinces ont tiré des traits dans le sable mouillé.', life: 'Il marche de côté, s’arrête, repart. Une ombre suffit à le faire fuir.', where: 'Le bas de la plage', when: 'Toute l’année, rare dans les brumes', use: 'Peu de chair, mais facile : un seul coup.' },
      { id: 'lapin', name: 'Lapin', hint: 'L’herbe est coupée net, au ras du sol.', life: 'Il se dresse, écoute, et détale en zigzag si l’on court.', where: 'Les herbes au-dessus du sable', when: 'Toute l’année ; il se terre dans les brumes', use: 'Chair, peau et os, à qui possède une lame. Une lance l’atteint avant qu’il parte.' },
      { id: 'rale', name: 'Râle', hint: 'Quelque chose trottine sous les fougères, sans jamais s’envoler.', life: 'Un oiseau qui a oublié ses ailes. Il court bas, la queue dressée.', where: 'La jungle', when: 'Presque absent dans les brumes', use: 'De la chair, et des os légers et creux.' },
      { id: 'chevre', name: 'Chèvre sauvage', hint: 'Là-haut, des cailloux roulent alors que personne ne marche.', life: 'Elles vont par petites bandes, l’une toujours aux aguets. Que l’une parte, toutes partent.', where: 'Les hauteurs, entre les rochers', when: 'Toute l’année', use: 'Deux cornes, une grande peau, de quoi manger plusieurs jours. Il faut l’approcher sans courir, ou lancer de loin.' },
      { id: 'sanglier', name: 'Sanglier', hint: 'Sous les arbres, la terre a été retournée sur dix pas.', life: 'Il fouille sans lever la tête. S’il gratte le sol en te regardant, recule.', where: 'La jungle d’une plus grande île', when: 'Toute l’année, surtout quand l’herbe blondit', use: 'La plus belle prise à terre : chair, graisse, cuir. Blessé, il fonce droit devant ; un pas de côté suffit.' },
      { id: 'cerf', name: 'Cerf', hint: 'Une écorce frottée à hauteur d’homme, et des touffes rousses prises dedans.', life: 'Un mâle, ses biches, et toujours une tête levée. Ils sentent avant de voir.', where: 'Les herbes et les lisières d’une plus grande île', when: 'Toute l’année, surtout quand l’herbe blondit', use: 'De la chair pour des jours, du cuir, des bois. Il faut venir contre le vent, et ne pas manquer.' },
      { id: 'iguane', name: 'Iguane', hint: 'Une pierre au soleil avait une queue.', life: 'Il se chauffe des heures sans bouger, la crête dressée, puis file entre deux rochers.', where: 'Les pentes découvertes, au soleil', when: 'De jour, par temps chaud ; aucun dans les brumes', use: 'Une chair blanche et une peau fine. Vif, mais jamais longtemps.' },
      { id: 'renard', name: 'Renard', hint: 'Quelque chose de roux suivait les lapins, sans se presser.', life: 'Il se tapit, bondit, manque presque toujours, et repart comme si de rien n’était.', where: 'Les herbes, là où vivent les lapins', when: 'Toute l’année' },
      { id: 'phoque', name: 'Phoque', hint: 'Sur le sable, un sillon large, comme si l’on avait traîné un sac.', life: 'Il dort au ras des vagues, soupire, se gratte. Trop près, il se laisse glisser à l’eau.', where: 'Le bas de la plage', when: 'Toute l’année, plus nombreux dans les brumes' },
      { id: 'bernard', name: 'Bernard-l’ermite', hint: 'Un coquillage a changé de place.', life: 'Il porte la maison d’un autre. Une ombre, et il n’y a plus que la coquille.', where: 'Le sable, un peu au-dessus des vagues', when: 'Toute l’année, rare dans les brumes' },
      { id: 'tortue', name: 'Tortue marine', hint: 'Au matin, une double trace monte de la mer et y retourne.', life: 'Elle sort la nuit, traîne sa carapace jusqu’au sable sec, et repart avant l’aube. Rien ne la presse.', where: 'Le bas de la plage', when: 'La nuit ; aucune dans les brumes' },
      { id: 'grenouille', name: 'Grenouille', hint: 'Ce qui chante la nuit se tait à ton premier pas.', life: 'Grosse comme un pouce. Un bond, et il n’y a plus que l’herbe.', where: 'Le bord de la rivière et les creux humides', when: 'Surtout à la saison des pluies' },
      { id: 'lezard', name: 'Lézard', hint: 'Un froissement de feuilles, trop petit pour un pas.', life: 'Il se chauffe, immobile, puis n’est plus là.', where: 'La jungle et ses lisières', when: 'Le temps chaud ; aucun dans les brumes' },
    ],
  },
  {
    name: 'Dans les airs',
    beasts: [
      { id: 'mouette', name: 'Mouette', hint: 'Un cri, très haut, du côté de la mer.', life: 'Elle plane presque sans battre. Quand elles tournent bas au même endroit, le poisson est dessous.', where: 'Au-dessus du rivage', when: 'De jour' },
      { id: 'passereau', name: 'Passereau', hint: 'Un arbre entier se tait quand on approche.', life: 'Ils vivent à cinq, au sommet des grands arbres, et s’envolent tous ensemble.', where: 'La cime des palmiers et des géants', when: 'De jour' },
      { id: 'sarcelle', name: 'Sarcelle', hint: 'Sur l’eau calme, des ronds qui ne sont pas de la pluie.', life: 'Elles flottent à quelques-unes, la tête sous l’aile, et partent toutes d’un seul bruit.', where: 'Le lagon et la rivière', when: 'De jour comme de nuit, plus nombreuses quand il fait froid', use: 'Des plumes douces et un peu de graisse. Une pierre lancée avant l’envol suffit.' },
      { id: 'faisan', name: 'Faisan', hint: 'Dans l’herbe haute, un froissement, puis un silence qui dure.', life: 'Il se fie à ses couleurs et part au dernier instant, à grand bruit d’ailes.', where: 'Les herbes au-dessus du sable', when: 'Toute l’année, surtout quand l’herbe blondit', use: 'De la chair et de belles plumes. Il ne s’envole que si tu te presses.' },
      { id: 'ara', name: 'Ara', hint: 'Un éclat rouge a traversé la canopée, et un cri derrière.', life: 'Ils vont toujours à deux, du même arbre au même arbre, en se disputant.', where: 'La cime de la jungle', when: 'De jour' },
      { id: 'heron', name: 'Héron', hint: 'Une branche grise, plantée dans l’eau, a tourné la tête.', life: 'Il attend plus longtemps que toi. Là où il se tient, il y a du poisson.', where: 'L’eau peu profonde', when: 'De jour' },
      { id: 'chauvesouris', name: 'Chauve-souris', hint: 'Quand les mouettes se couchent, autre chose prend l’air.', life: 'Un vol en zigzag, sans un bruit, entre deux arbres et la première étoile.', where: 'Au-dessus de la jungle', when: 'Au crépuscule, par temps sec' },
      { id: 'papillon', name: 'Papillon', hint: 'Un éclat orange ou bleu, entre deux troncs.', life: 'Deux ailes de poussière. La pluie les fait disparaître d’un coup.', where: 'La jungle claire', when: 'De jour, par temps sec' },
      { id: 'luciole', name: 'Luciole', hint: 'La nuit, sous les arbres, tout n’est pas noir.', life: 'Une lueur qui s’allume, s’éteint, et se rallume un peu plus loin.', where: 'La jungle', when: 'La nuit, par temps sec' },
    ],
  },
  {
    name: 'Sous l’eau',
    beasts: [
      { id: 'sardine', name: 'Sardine', hint: 'Seule, elle n’est rien. À mille, elles font bouillir la mer.', life: 'Une lame d’argent, une ligne de points sombres au flanc.', where: 'Près du bord, et surtout dans les bancs', when: 'De jour, sous les mouettes', use: 'Grasse : elle brûle presque. Elle vient sans se battre.' },
      { id: 'sar', name: 'Sar', hint: 'Il tourne autour des rochers, là où l’on a pied ou presque.', life: 'Haut et plat, rayé de sombre, une tache noire avant la queue.', where: 'Les petits fonds', when: 'Presque toujours', use: 'Il se défend honnêtement. On peut tirer sans trop craindre.' },
      { id: 'mulet', name: 'Mulet', hint: 'Il goûte longtemps avant d’avaler.', life: 'Un fuseau gris, de fines lignes au flanc. Il frémit quatre fois avant de mordre.', where: 'L’eau calme et peu profonde', when: 'De jour', use: 'Méfiant, puis nerveux. Laisse passer les premières touches.' },
      { id: 'bar', name: 'Bar', hint: 'Il chasse dans l’écume, quand le soleil touche l’horizon.', life: 'Argenté, la gueule large. Il mord d’un coup, sans prévenir.', where: 'Les vagues, près du bord', when: 'À l’aube, au crépuscule, sous la pluie', use: 'De longues fuites. Tirer pendant l’une d’elles casse le fil.' },
      { id: 'dorade', name: 'Dorade', hint: 'Un trait d’or entre les yeux, plus loin que la plage.', life: 'Une bosse au front, un croissant doré. Elle broie les coquilles.', where: 'Un fond de deux mètres ou plus', when: 'De jour, saisons claire et rousse', use: 'Des coups de tête secs, de courts repos.' },
      { id: 'maquereau', name: 'Maquereau', hint: 'Quand l’herbe blondit, il passe au large, par bandes.', life: 'Le dos bleu-vert, zébré de noir. Il ne s’arrête jamais longtemps.', where: 'Le large, et les bancs', when: 'De jour, saison rousse', use: 'Petit, mais sans cesse en fuite. Gras, il se fume bien.' },
      { id: 'congre', name: 'Congre', hint: 'La nuit, quelque chose de lourd sort d’entre les pierres.', life: 'Un serpent gris, long comme un homme pour les plus vieux.', where: 'L’eau profonde, près des rochers', when: 'La nuit, ou dans la brume', use: 'Le plus fort de tous. Laisse-le courir, encore et encore. Sa chair fait plusieurs repas.' },
      { id: 'dauphin', name: 'Dauphin', hint: 'Au large, une lame noire a fendu l’eau, puis une autre, puis plus rien.', life: 'Ils passent à trois, soufflent, sautent, et s’en vont. Ils aiment suivre ce qui flotte.', where: 'Le large, parfois autour d’un radeau', when: 'De jour, par beau temps' },
      { id: 'baleine', name: 'Baleine', hint: 'Très loin, la mer a soufflé.', life: 'Un dos noir n’en finit pas de passer. Puis la queue se lève, et l’eau se referme.', where: 'Le grand large', when: 'De jour, par beau temps ; très rare' },
      { id: 'raie', name: 'Raie', hint: 'Un morceau du fond s’est soulevé, puis reposé plus loin.', life: 'Une aile couleur de sable, tachée de clair, et une queue comme un fouet.', where: 'Les fonds de sable', when: 'Rare ; plus commune dans les brumes', use: 'Elle colle au fond et pèse. De très longues fuites, puis de très longs repos.' },
      { id: 'lanterne', name: 'Poisson-lanterne', hint: 'Une lueur verte, sous la surface, qui n’est pas un reflet.', life: 'Noir comme le fond d’où il monte, semé de points qui luisent.', where: 'Au-delà d’un mètre et demi de fond', when: 'La nuit, ou dans la brume', use: 'Instable comme peu de choses vivantes. À ne pas mêler au hasard.' },
      { id: 'perche', name: 'Perche', hint: 'Cette eau-là n’est pas salée. On y mord aussi.', life: 'Verte, barrée de noir, les nageoires rouges, une épine au dos.', where: 'La rivière d’une plus grande île', when: 'De jour', use: 'Vive et brève.' },
      { id: 'anguille', name: 'Anguille', hint: 'Entre les racines, la vase a remué.', life: 'Un ruban brun. Elle passe de l’eau douce à la mer sans y penser.', where: 'La mangrove et la rivière', when: 'La nuit', use: 'Elle s’enroule, repart, ne se fatigue pas. Très grasse.' },
      { id: 'perroquet', name: 'Poisson-perroquet', hint: 'Au lagon, un bruit de pierre que l’on croque.', life: 'Turquoise et rose. Son bec râpe le corail et rend du sable blanc.', where: 'Le lagon', when: 'De jour', use: 'Un bec dur, des écailles larges.' },
    ],
  },
];

export const BEASTS = new Map(REALMS.flatMap((r) => r.beasts).map((b) => [b.id, b]));
export const isFish = (id: BeastId): id is FishId => (FISH_IDS as readonly string[]).includes(id);

/** Combien on en a pris, et le plus lourd. */
export interface Page { n: number; kg?: number }
export type Pages = Partial<Record<BeastId, Page>>;

export class Bestiary {
  readonly pages = new Map<BeastId, Page>();

  /** Relit une sauvegarde ; ce qui ne s'y lit pas est ignoré. */
  restore(v: unknown): void {
    for (const [id, page] of Object.entries((v ?? {}) as Record<string, Partial<Page> | null>)) {
      if (!BEASTS.has(id as BeastId) || !page || !Number.isInteger(page.n) || page.n! < 0) continue;
      this.pages.set(id as BeastId, { n: page.n!, ...(typeof page.kg === 'number' && page.kg > 0 && page.kg < 100 && { kg: page.kg }) });
    }
  }

  /** Vrai la première fois. */
  see(id: BeastId): boolean {
    if (this.pages.has(id)) return false;
    this.pages.set(id, { n: 0 });
    return true;
  }

  /** Une prise ; vrai si c'est la plus belle de son espèce, à partir de la deuxième. */
  take(id: BeastId, kg?: number): boolean {
    const p = this.pages.get(id) ?? { n: 0 }, best = kg !== undefined && p.kg !== undefined && kg > p.kg;
    this.pages.set(id, { n: p.n + 1, ...((kg ?? p.kg) !== undefined && { kg: Math.max(kg ?? 0, p.kg ?? 0) }) });
    return best;
  }

  toJSON(): Pages {
    return Object.fromEntries(this.pages);
  }
}

/** Un poids, dit comme on le dirait. */
export const weight = (kg: number): string => (kg < 0.995 ? `${Math.max(10, Math.round(kg * 100) * 10)} g` : `${kg.toFixed(1).replace('.', ',')} kg`);
