/** iOS refuse encore le verrouillage, et TypeScript ne le décrit pas partout. */
type Lockable = ScreenOrientation & { lock?: (to: 'landscape') => Promise<void> };

const root = document.documentElement;

/** Lancé depuis l'écran d'accueil : déjà sans barres, le bouton n'a rien à offrir. */
const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;

let say: (text: string) => void = () => {}, lying = false;

/** Entre en plein écran ou en sort. Sur Android, couche aussi l'image. */
async function toggle(): Promise<void> {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (!document.fullscreenEnabled) {
    return say('Ton navigateur ne permet pas le plein écran ici. Sur iPhone : Partager, puis « Sur l’écran d’accueil », et lance le jeu depuis son icône.');
  }
  await root.requestFullscreen({ navigationUI: 'hide' });
  // Refusé sur iPad ou ordinateur : il suffit de tourner l'appareil.
  if (lying) await (screen.orientation as Lockable | undefined)?.lock?.('landscape').catch(() => {});
}
const run = () => toggle().catch((err: unknown) => console.warn('Plein écran refusé', err));

/** Où en est le plein écran, et de quoi en changer ; rien si le jeu est installé, donc déjà sans barres. */
export const screenMode = () => (installed ? null : { on: !!document.fullscreenElement, toggle: run });

/** Touche P. Sur iPhone, Safari n'accorde pas le plein écran à une page : `hint` reçoit alors la marche à suivre. */
export function bindFullscreen(touch: boolean, hint: (text: string) => void): void {
  [lying, say] = [touch, hint];
  // Souris capturée, le réglage est hors d'atteinte : une touche le double.
  addEventListener('keydown', (e) => e.key.toLowerCase() === 'p' && !e.repeat && !e.ctrlKey && !e.metaKey && void run());
}

/** Recharger la page fait sortir du plein écran : on le note, pour le rendre au premier geste. */
export const keepFullscreen = (): void => {
  if (document.fullscreenElement) sessionStorage.setItem('funn.full', '1');
};
export function resumeFullscreen(): void {
  if (!sessionStorage.getItem('funn.full')) return;
  sessionStorage.removeItem('funn.full');
  void run();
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
