import { switchQuality, type Quality } from '../core/quality';
import type { Backend } from '../core/renderer';
import type { Sound } from '../audio/sound';

/** Compteur de FPS (moyenne sur une demi-seconde), API graphique active et bascule de qualité. */
export class Hud {
  private frames = 0;
  private since = performance.now();
  private readonly fps = document.getElementById('fps')!;

  constructor(q: Quality, backend: Backend, sound: Sound, private readonly onMeasure: (fps: number) => void) {
    document.getElementById('backend')!.textContent = backend;
    const btn = document.getElementById('quality') as HTMLButtonElement;
    btn.textContent = `Qualité ${q.name === 'pc' ? 'PC' : 'mobile'}`;
    btn.addEventListener('click', () => switchQuality(q.name === 'pc' ? 'mobile' : 'pc'));

    const mute = document.getElementById('sound') as HTMLButtonElement;
    const show = () => {
      mute.textContent = sound.muted ? 'Son coupé' : 'Son';
      mute.setAttribute('aria-pressed', String(!sound.muted));
    };
    const toggle = () => {
      sound.setMuted(!sound.muted);
      show();
    };
    show();
    mute.addEventListener('click', toggle);
    // Souris capturée, le bouton est hors d'atteinte : une touche le double.
    addEventListener('keydown', (e) => e.key.toLowerCase() === 'm' && !e.repeat && toggle());
  }

  tick(): void {
    this.frames++;
    const now = performance.now();
    const dt = now - this.since;
    if (dt < 500) return;
    const fps = Math.round((this.frames * 1000) / dt);
    this.fps.textContent = `${fps} FPS`;
    // Au-delà d'une seconde : onglet masqué ou chargement, pas une vraie mesure.
    if (dt < 1000) this.onMeasure(fps);
    this.frames = 0;
    this.since = now;
  }
}
