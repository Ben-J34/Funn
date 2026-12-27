/** iOS refuse encore le verrouillage, et TypeScript ne le décrit pas partout. */
type Lockable = ScreenOrientation & { lock?: (to: 'landscape') => Promise<void> };

const root = document.documentElement;

/** Lancé depuis l'écran d'accueil : déjà sans barres, le bouton n'a rien à offrir. */
const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;

/**
 * Bouton « Plein écran ». Sur Android, il couche aussi l'image. Sur iPhone, Safari n'accorde
 * pas le plein écran à une page : `hint` reçoit alors la marche à suivre.
 */
export function bindFullscreen(touch: boolean, hint: (text: string) => void): void {
  const btn = document.getElementById('fullscreen') as HTMLButtonElement;
  btn.hidden = installed;
  const toggle = async (): Promise<void> => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (!document.fullscreenEnabled) {
      return hint('Ton navigateur ne permet pas le plein écran ici. Sur iPhone : Partager, puis « Sur l’écran d’accueil », et lance le jeu depuis son icône.');
    }
    await root.requestFullscreen({ navigationUI: 'hide' });
    // Refusé sur iPad ou ordinateur : il suffit de tourner l'appareil.
    if (touch) await (screen.orientation as Lockable | undefined)?.lock?.('landscape').catch(() => {});
  };
  const run = () => void toggle().catch((err: unknown) => console.warn('Plein écran refusé', err));
  btn.addEventListener('click', run);
  document.addEventListener('fullscreenchange', () => {
    btn.textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
  });
  // Souris capturée, le bouton est hors d'atteinte : une touche le double.
  addEventListener('keydown', (e) => e.key.toLowerCase() === 'p' && !e.repeat && !e.ctrlKey && !e.metaKey && run());
}

/** Prévient de tout changement de taille. Après une rotation, iOS donne d'abord les anciennes mesures. */
export function onResize(fit: () => void): void {
  const settle = () => {
    fit();
    setTimeout(fit, 350);
  };
  addEventListener('resize', fit);
  addEventListener('orientationchange', settle);
  document.addEventListener('fullscreenchange', settle);
}
