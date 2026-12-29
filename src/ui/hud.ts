import type { Sound } from '../audio/sound';
import { lean } from '../core/lean';
import type { Backend } from '../core/renderer';
import type { Rhythm } from '../core/rhythm';

/** Mesures gardées pour le relevé : cinq minutes, à deux par seconde. */
const KEPT = 600;

/** Compteur d'images (moyenne sur une demi-seconde), et relevé des ralentissements. */
export class Hud {
  private frames = 0;
  private since = performance.now();
  private readonly fps = document.getElementById('fps')!;
  private readonly log: number[] = [];
  /** Une demi-seconde passée en partie au ralenti (menu, repos) ne dit rien de la machine. */
  private whole = true;

  constructor(private readonly backend: Backend, sound: Sound, private readonly rhythm: Rhythm, private readonly onMeasure: (fps: number, cap: number) => void) {
    // Souris capturée, les réglages sont hors d'atteinte : une touche double celui du son.
    addEventListener('keydown', (e) => e.key.toLowerCase() === 'm' && !e.repeat && sound.setMuted(!sound.muted));
  }

  /** De quoi juger la fluidité d'un coup d'œil, et la montrer. */
  record(): string {
    const { log } = this, view = document.getElementById('view') as HTMLCanvasElement;
    if (log.length < 6) return `${this.backend}. Mesure en cours.`;
    const sort = [...log].sort((a, b) => a - b), mean = Math.round(log.reduce((a, b) => a + b) / log.length), low = sort[Math.floor(log.length * 0.05)];
    // Collé à trente : ce n'est pas le jeu qui peine, c'est l'appareil qui se limite.
    const capped = this.rhythm.most > 30 && sort[Math.floor(log.length * 0.95)] <= 31 && low >= 28;
    return `${mean} images par seconde en moyenne, ${low} au plus bas. ${this.backend}, ${view.width} × ${view.height}${lean.level ? `, décor allégé (${lean.level})` : ''}.`
      + (capped ? ' Bloqué à 30 : l’économie d’énergie de l’appareil est sans doute active.' : '');
  }

  tick(): void {
    this.frames++;
    this.whole &&= this.rhythm.full;
    const now = performance.now();
    const dt = now - this.since;
    if (dt < 500) return;
    const fps = Math.round((this.frames * 1000) / dt);
    this.fps.textContent = this.whole ? `${fps} FPS` : 'au repos';
    // Au-delà d'une seconde : onglet masqué ou chargement, pas une vraie mesure.
    if (dt < 1000 && this.whole) {
      this.onMeasure(fps, this.rhythm.most);
      this.log.push(fps);
      if (this.log.length > KEPT) this.log.shift();
    }
    this.frames = 0;
    this.whole = true;
    this.since = now;
  }
}
