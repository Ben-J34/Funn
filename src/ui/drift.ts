import { fbm } from '../core/noise';

/**
 * Fond de l'accueil : cinq bandes de paysage qui défilent, du lointain presque immobile aux buissons tout proches.
 * Chacune est dessinée une fois, sur une largeur qui se referme sur elle-même ; le navigateur les fait glisser seul,
 * sans passer par le code : le mouvement reste fluide pendant que l'île se prépare.
 */
export interface Strip {
  name: 'cimes' | 'monts' | 'collines' | 'palmes' | 'buissons';
  /** Hauteur à l'écran (centièmes de la hauteur) et largeur du motif, en hauteurs de bande. */
  tall: number; wide: number;
  /** Vitesse, en centièmes de la hauteur d'écran par seconde. */
  pace: number;
  /** Teinte en haut et dans la brume du pied. */
  ink: string; mist: string;
}
export const STRIPS: Strip[] = [
  { name: 'cimes', tall: 62, wide: 4.2, pace: 0.22, ink: '#8b9ca8', mist: '#c3c3bb' },
  { name: 'monts', tall: 50, wide: 4.6, pace: 0.7, ink: '#647a83', mist: '#a9b0ab' },
  { name: 'collines', tall: 38, wide: 5.4, pace: 1.9, ink: '#435955', mist: '#7f8f88' },
  { name: 'palmes', tall: 44, wide: 4.4, pace: 4.6, ink: '#22332d', mist: '#33453d' },
  { name: 'buissons', tall: 27, wide: 7, pace: 12, ink: '#0b1512', mist: '#070d0b' },
];

/** Ligne de crête, de 0 à 1, pour `u` de 0 à 1 : la même valeur aux deux bouts. */
export function crest(u: number, seed: number, waves: number, sharp: boolean): number {
  const n = fbm(((u % 1) + 1) % 1 * waves, seed * 3.7, seed, 6, waves);
  // Arêtes vives pour la montagne, dos ronds pour les collines.
  return Math.min(1, Math.max(0, sharp ? 1 - Math.abs(n) * 1.75 : 0.5 + n * 1.15));
}

/** Tirages stables : le même paysage à chaque visite. */
function dice(seed: number): () => number {
  let s = seed * 7919 + 17;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Une plante posée près du bord dépasse de l'autre côté : on la dessine aux deux endroits. */
function wrapped(c: CanvasRenderingContext2D, W: number, x: number, reach: number, draw: () => void): void {
  for (const shift of [0, W, -W]) {
    if (x + shift < -reach || x + shift > W + reach) continue;
    c.save();
    c.translate(x + shift, 0);
    draw();
    c.restore();
  }
}

/** Mélange deux teintes, écrites `#rrggbb` ou `rgb(r g b)`. */
function blend(a: string, b: string, k: number): string {
  const read = (s: string): number[] => (s[0] === '#' ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : s.match(/[\d.]+/g)!.map(Number));
  const [from, to] = [read(a), read(b)];
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * k)).join(' ')})`;
}

function land(c: CanvasRenderingContext2D, W: number, H: number, s: Strip, line: (u: number) => number, ink = s.ink, fog = 1): void {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, ink);
  g.addColorStop(0.35, ink);
  g.addColorStop(1, blend(ink, s.mist, fog));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, H);
  for (let x = 0; x <= W; x += 2) c.lineTo(x, line(x / W) * H);
  c.lineTo(W, H);
  c.fill();
}

/** Palme : une nervure qui retombe, et ses folioles. */
function frond(c: CanvasRenderingContext2D, x: number, y: number, a: number, long: number, thick: number, sag = 0.62): void {
  const dx = Math.cos(a), dy = Math.sin(a), n = 26;
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n, px = x + dx * long * t, py = y + dy * long * t + long * sag * t * t, leaf = long * 0.25 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.8;
    for (const side of [-1, 1]) {
      c.moveTo(px, py);
      c.quadraticCurveTo(px + dx * leaf * 0.5, py + side * leaf * 0.24, px + dx * leaf * 0.72, py + leaf * (side > 0 ? 0.92 : 0.38));
    }
  }
  c.lineWidth = thick;
  c.stroke();
}

function paint(c: CanvasRenderingContext2D, W: number, H: number, s: Strip): void {
  const rand = dice(STRIPS.indexOf(s) + 3), pick = (a: number, b: number) => a + (b - a) * rand();
  if (s.name === 'cimes' || s.name === 'monts') {
    const far = s.name === 'cimes', seed = far ? 2 : 5, waves = far ? 5 : 7;
    const top = (u: number) => (far ? 0.72 : 0.78) - crest(u, seed, waves, true) * (far ? 0.66 : 0.6);
    // Des épaulements de plus en plus bas, chacun un ton plus sombre ou plus clair : la montagne prend du volume.
    for (let k = 0; k < 7; k++) land(c, W, H, s, (u) => top(u) + k * 0.075 + (k ? (1 - crest(u, seed + k, waves + k * 2, true)) * 0.2 : 0), blend(s.ink, k % 2 ? '#f0dcc0' : '#33424c', k ? 0.05 + k * 0.012 : 0), 1);
    return;
  }
  if (s.name === 'collines') {
    for (let row = 0; row < 3; row++) {
      const line = (u: number) => 0.42 + row * 0.13 - crest(u, 11 + row, 6 + row * 2, false) * 0.34, ink = blend(s.ink, s.mist, 0.45 - row * 0.2);
      land(c, W, H, s, line, ink);
      // La cime des arbres, houppe après houppe.
      for (let i = 0; i < 1300; i++) {
        // La lisière d'abord, puis la pente, du haut vers le bas.
        const u = rand(), deep = i < 420 ? 0 : ((i - 420) / 880) * 0.3, r = H * pick(0.012, 0.028) * (1 + deep * 1.6), x = u * W, y = (line(u) + deep) * H;
        c.fillStyle = blend(s.ink, s.mist, 0.42 - row * 0.2 + deep * 0.9 + rand() * 0.13);
        c.globalAlpha = 0.95;
        wrapped(c, W, x, r * 2, () => { c.beginPath(); c.ellipse(0, y + r * 0.35, r * 1.25, r, 0, 0, 7); c.fill(); });
      }
      c.globalAlpha = 1;
    }
    return;
  }
  if (s.name === 'palmes') {
    const line = (u: number) => 0.86 - crest(u, 17, 5, false) * 0.16;
    land(c, W, H, s, line);
    c.lineCap = 'round';
    for (let i = 0; i < 15; i++) {
      const x = ((i + pick(0.15, 0.85)) / 15) * W, base = line(x / W) * H + 8, tall = H * pick(0.34, 0.7), lean = pick(-0.16, 0.16) * tall, tint = blend(s.ink, '#6d8272', rand() * 0.22);
      // Chaque palmier a sa couronne, tirée une fois : elle sert aux deux bouts du motif.
      const crown = Array.from({ length: 10 }, (_, k) => [-Math.PI * (-0.06 + (k / 9) * 1.12) + pick(-0.13, 0.13), H * pick(0.15, 0.23), pick(0.35, 0.85)] as const);
      wrapped(c, W, x, H * 0.4, () => {
        c.strokeStyle = tint;
        c.lineWidth = H * 0.017;
        c.beginPath();
        c.moveTo(0, base);
        c.quadraticCurveTo(lean * 0.2, base - tall * 0.6, lean, base - tall);
        c.stroke();
        for (const [a, long, sag] of crown) frond(c, lean, base - tall, a, long, H * 0.0036, sag);
      });
    }
    // Un sous-bois serré ferme le pied des troncs.
    c.strokeStyle = blend(s.ink, '#54685a', 0.18);
    for (let i = 0; i < 90; i++) {
      const x = rand() * W, y = line(x / W) * H + 6, long = H * pick(0.05, 0.11), a = -Math.PI * pick(0.15, 0.85);
      wrapped(c, W, x, H * 0.2, () => frond(c, 0, y, a, long, H * 0.0034));
    }
    return;
  }
  land(c, W, H, s, (u) => 0.72 - crest(u, 23, 9, false) * 0.2);
  c.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = rand() * W, y = H * pick(0.62, 0.95), kind = rand(), long = H * pick(0.3, 0.62), a = -Math.PI * pick(0.2, 0.8), tint = blend(s.ink, '#3a5140', rand() * 0.42);
    wrapped(c, W, x, H * 0.8, () => {
      c.strokeStyle = c.fillStyle = tint;
      if (kind < 0.55) return frond(c, 0, y, a, long, H * 0.012);
      // Larges feuilles et longs brins.
      const tx = Math.cos(a) * long, ty = y + Math.sin(a) * long * 1.1, w = kind < 0.8 ? long * 0.16 : H * 0.012;
      c.beginPath();
      c.moveTo(-w * 0.3, y);
      c.quadraticCurveTo(tx * 0.35 - w, (y + ty) / 2 - w, tx, ty);
      c.quadraticCurveTo(tx * 0.45 + w, (y + ty) / 2 + w, w * 0.3, y);
      c.fill();
    });
  }
}

/** Dessine une bande ; sa dernière colonne se prolonge dans la première. */
export function strip(s: Strip, height: number): HTMLCanvasElement {
  const H = Math.round(height), W = Math.round(H * s.wide / 2) * 2, canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  paint(canvas.getContext('2d')!, W, H, s);
  return canvas;
}

/** Met le paysage en place derrière l'accueil. */
export function setDrift(home: HTMLElement): void {
  const box = document.createElement('div');
  box.id = 'drift';
  box.ariaHidden = 'true';
  const screen = Math.min(1100, innerHeight * Math.min(devicePixelRatio, 1.5));
  for (const s of STRIPS) {
    const layer = document.createElement('div'), canvas = strip(s, (screen * s.tall) / 100);
    layer.style.setProperty('--tall', `${s.tall}vh`);
    layer.style.setProperty('--turn', `${(s.tall * canvas.width) / canvas.height}vh`);
    layer.style.setProperty('--time', `${(s.tall * canvas.width) / canvas.height / s.pace}s`);
    canvas.toBlob((b) => b && (layer.style.backgroundImage = `url(${URL.createObjectURL(b)})`));
    box.append(layer);
  }
  home.prepend(box);
}
