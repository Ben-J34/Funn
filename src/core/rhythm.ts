/**
 * Combien d'images le jeu dessine, et quand il se retient. Un écran de téléphone en demande souvent 120 par seconde : les lui donner
 * toutes chauffe l'appareil et vide la batterie, pour une différence que l'on voit à peine. Et rien ne sert de dessiner une île
 * qu'un menu cache, ou que personne ne regarde.
 */
export type Tempo = 'econome' | 'fluide' | 'libre';
export const TEMPO_NAMES: Record<Tempo, string> = { econome: '30', fluide: '60', libre: 'Libre' };
export const TEMPO_KEY = 'funn.rythme';

/** Images par seconde au plus, et finesse au plus sur un écran très fin : au-delà, chaque point coûte plus qu'il ne montre. */
export const TEMPOS: Record<Tempo, { most: number; finest: number }> = {
  econome: { most: 30, finest: 1.75 },
  fluide: { most: 60, finest: 1.75 },
  libre: { most: Infinity, finest: 2 },
};

export const readTempo = (saved: string | null, touch: boolean): Tempo => (saved !== null && Object.hasOwn(TEMPOS, saved) ? (saved as Tempo) : touch ? 'fluide' : 'libre');

/** Ce que l'on voit du monde : rien (accueil, menu qui couvre l'écran, récit de traversée), un bout à côté d'un menu, ou tout. */
export type Sight = 'cache' | 'menu' | 'plein';

/** Sans un geste ni un pas depuis ce temps (secondes), le jeu ralentit, puis somnole. */
export const LULL = 40, DOZE = 240;
const HIDDEN = 12, BESIDE = 30, RESTING = 30, DOZING = 15;
/** Une image attendue à moins de tant de millisecondes est due : sans cette marge, un écran à 60 en sauterait une de temps en temps. */
const SLACK = 3;

export class Rhythm {
  /** Images par seconde visées en ce moment, sans dépasser le choix du joueur. */
  goal = Infinity;
  private last = -Infinity;
  private stirred = 0;

  constructor(public tempo: Tempo) {}

  /** Le débit que la machine doit tenir en pleine partie : c'est lui qui juge si elle peine, pas les ralentis voulus. */
  get most(): number {
    return TEMPOS[this.tempo].most;
  }

  get finest(): number {
    return TEMPOS[this.tempo].finest;
  }

  /** Le jeu tourne-t-il à son plein régime ? Sinon, une mesure ne dit rien de la machine. */
  get full(): boolean {
    return this.goal >= Math.min(this.most, 60);
  }

  /** Un doigt, une touche, la souris, un pas : le plein régime revient à l'image suivante. */
  stir(now: number): void {
    this.stirred = now;
  }

  /** Faut-il dessiner maintenant ? `now` en millisecondes. */
  due(now: number, sight: Sight): boolean {
    const still = (now - this.stirred) / 1000;
    this.goal = Math.min(this.most, sight === 'cache' ? HIDDEN : sight === 'menu' ? BESIDE : still > DOZE ? DOZING : still > LULL ? RESTING : Infinity);
    if (this.goal === Infinity) {
      this.last = now;
      return true;
    }
    const step = 1000 / this.goal, next = this.last + step;
    if (now < next - SLACK) return false;
    // Une image à l'heure recale doucement la cadence sur l'écran ; en retard d'une image entière, on repart d'ici.
    const late = now - next;
    this.last = late > step ? now : next + (Math.abs(late) < SLACK ? late * 0.1 : 0);
    return true;
  }
}
