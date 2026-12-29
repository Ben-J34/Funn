import type { Sound } from '../audio/sound';
import { TEMPO_KEY, TEMPO_NAMES, type Rhythm, type Tempo } from '../core/rhythm';
import { QUALITY_NAMES, switchQuality, type Quality, type QualityName } from '../core/quality';
import { AID_KEY, AIDS, readAid } from './aid';
import { write } from '../survival/save';
import { screenMode } from './screen';

/** Une ligne de réglage : son nom, ses choix, et celui qui est en place. */
export function choice<T>(name: string, options: readonly (readonly [T, string])[], now: T, set: (v: T) => void, note = ''): HTMLElement {
  const row = document.createElement('div'), title = document.createElement('span'), box = document.createElement('div');
  row.className = 'setting';
  title.textContent = name;
  box.className = 'choices';
  for (const [value, label] of options) {
    const b = document.createElement('button');
    b.textContent = label;
    b.setAttribute('aria-pressed', String(value === now));
    b.setAttribute('aria-label', `${name} : ${label}`);
    b.onclick = () => value !== now && set(value);
    box.append(b);
  }
  row.append(title, box);
  if (note) {
    const small = document.createElement('small');
    small.textContent = note;
    row.append(small);
  }
  return row;
}

/** Tous les réglages du jeu, à un seul endroit. `redraw` redessine la page une fois le choix fait. */
export function settingsPage(q: Quality, sound: Sound, rhythm: Rhythm, onTempo: () => void, record: () => string, redraw: () => void): HTMLElement[] {
  const after = (run: () => void) => () => {
    run();
    redraw();
  };
  const names = Object.keys(QUALITY_NAMES) as QualityName[], full = screenMode();
  const rows = [
    choice('Image', names.map((n) => [n, QUALITY_NAMES[n][0].toUpperCase() + QUALITY_NAMES[n].slice(1)] as const), q.name, switchQuality, 'En changer relance le jeu ; ta partie est gardée.'),
    choice('Images par seconde', Object.entries(TEMPO_NAMES) as [Tempo, string][], rhythm.tempo, (t) => after(() => {
      rhythm.tempo = t;
      write(TEMPO_KEY, t);
      onTempo();
    })(), '30 ménage le plus la batterie. Libre suit ton écran, et la vide plus vite.'),
    choice('Son', [[false, 'Oui'], [true, 'Muet']] as const, sound.muted, (v) => after(() => sound.setMuted(v))()),
    choice('Indices par idée', AIDS.map((n) => [n, n === Infinity ? 'Tous' : String(n)] as const), readAid(), (n) => after(() => write(AID_KEY, n === Infinity ? 'tous' : String(n)))(), 'Combien de pièces d’une création le carnet peut éclairer, au plus.'),
  ];
  if (full) rows.push(choice('Plein écran', [[true, 'Oui'], [false, 'Non']] as const, full.on, () => void full.toggle().then(redraw)));
  const log = document.createElement('p');
  log.className = 'record';
  log.textContent = record();
  return [...rows, log];
}
