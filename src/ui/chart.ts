import type { BaseId, Matter } from '../craft/matter';
import { fbm, noise, rng, smoothstep } from '../core/noise';
import { known, type Chart, type Glyph, type Sign } from '../survival/atlas';
import type { Place } from '../survival/save';

/**
 * La carte dans le carnet : du papier, de l'encre, et du blanc là où l'on n'est jamais allé.
 * Le fond est peint une fois par île et par sortie ; les signes sont de vrais boutons posés dessus.
 */
export interface Sheet {
  id: Place;
  name: string;
  seed: number;
  size: number;
  /** Côté de ce que la carte montre, en mètres. */
  view: number;
  chart: Chart;
  signs: Sign[];
  /** Où l'on se tient, et vers où l'on regarde ; absent pour les îles où l'on n'est pas. */
  here?: { x: number; z: number; yaw: number };
}
export interface ChartActions {
  sheets(): Sheet[];
  /** Relief d'une île : hauteur, prairie et jungle, trois nombres par point. */
  relief(id: Place, seed: number, size: number): Promise<Float32Array>;
  pin(x: number, z: number): boolean;
  unpin(x: number, z: number): void;
  paint(el: HTMLElement, matter: Matter): void;
}

const GLYPHS: Record<Exclude<Glyph, 'matiere'>, string> = {
  maison: 'M4 12l8-7 8 7M6.5 10v9h11v-9M10.5 19v-5h3v5',
  grenier: 'M3.5 11L12 4l8.5 7zM6 11v5h12v-5M7.5 16v4M16.5 16v4M9 13.500h6',
  feu: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2.5 1.5 2.500C11.5 9 10.5 6 12 3z',
  eau: 'M12 3c3 5 5.5 7.5 5.5 11a5.5 5.5 0 0 1-11 0C6.5 10.5 9 8 12 3z',
  champ: 'M3 19h18M6 19c0-4 0-6-1-9M12 19V7M18 19c0-4 0-6 1-9M12 11c-2 0-3-1-3-3M12 11c2 0 3-1 3-3',
  enclos: 'M4 8v11M9.3 7v12M14.7 7v12M20 8v11M2.5 11h19M2.5 15.500h19',
  ponton: 'M4 9h16M6 9v10M12 9v10M18 9v10M3 14c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0',
  coffre: 'M4 11h16v8H4zM4 11c0-3 2-5 5-5h6c3 0 5 2 5 5M10.5 11v3h3v-3',
  epave: 'M3 13l3 6h11l4-8-5 1-4-1-4 2zM10 12L7 3M7.5 5l6 3',
  vestige: 'M12 4a5 5 0 1 0 .01 0M12 7v2.500l1.5 1M7 20h10M9 17h6',
  volcan: 'M3 20l6-12h6l6 12zM9 8c1 1.5 2 1.5 3 .500s2-1 3-.500M11 5c0-1 1-1 1-2.5',
  pierres: 'M4 19V9l3-2v12M10.5 19V5l3-1v15M17 19V10l3-1v10M2 19h20',
  ouvrage: 'M6 20l2-13h8l2 13zM7 13h10M8 7V4h8v3M10.5 20v-4h3v4',
  piquets: 'M5 20V9M19 20V9M12 17V6M5 11l7-3 7 3',
  radeau: 'M3 15h18l-2.5 4h-13zM12 15V4l6 8h-6',
  nasse: 'M4 12c3-5 9-6 13-1l3-2.500v7L17 13c-4 5-10 4-13-1zM8 9v6M12 8v8',
  repere: 'M6 6l12 12M18 6L6 18',
  filon: 'M12 3l6 6-6 12L6 9zM6 9h12M12 3l-2 6 2 12 2-12z',
};
/** Teinte d'encre d'une veine. */
const VEINS: Partial<Record<BaseId, string>> = { minerai: '#1d7a52', lourde: '#5a6470', rouge: '#a8391b' };
/** Ce qui compte se dessine en dernier, donc par-dessus. */
const PIXELS = 820, POINTS = 200;

type Rgb = readonly [number, number, number];
const PAPER: Rgb = [232, 219, 188], INK: Rgb = [58, 44, 32], SEA: Rgb = [170, 190, 182], SAND: Rgb = [233, 210, 160], GREEN: Rgb = [178, 186, 128], DEEP: Rgb = [128, 150, 96], ROCK: Rgb = [198, 180, 148];

/** Lecture lissée d'une grille carrée. */
function sampler(data: Float32Array, side: number, step = 1, first = 0): (u: number, v: number) => number {
  return (u, v) => {
    const x = Math.min(side - 1.001, Math.max(0, u * side - 0.5)), y = Math.min(side - 1.001, Math.max(0, v * side - 0.5)), i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = (j * side + i) * step + first;
    const a = data[k], b = data[k + step], c = data[k + side * step], d = data[k + (side + 1) * step];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Peint le fond. Rend la part de la terre que l'on connaît. */
function paint(canvas: HTMLCanvasElement, relief: Float32Array, sheet: Sheet): number {
  const { chart, size, view } = sheet, N = Math.round(Math.sqrt(relief.length / 3)), P = (canvas.width = canvas.height = PIXELS), g = canvas.getContext('2d')!;
  const high = sampler(relief, N, 3), lush = sampler(relief, N, 3, 1), wood = sampler(relief, N, 3, 2);
  // Le bord du connu, adouci puis déchiré par un bruit.
  const { side } = chart, soft = new Float32Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    let sum = 0, n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if (i + a < 0 || j + b < 0 || i + a >= side || j + b >= side) continue;
      const w = a || b ? 1 : 3;
      sum += w * chart.cells[(j + b) * side + i + a];
      n += w;
    }
    soft[j * side + i] = sum / n;
  }
  const seen = sampler(soft, side), image = g.createImageData(P, P), out = image.data, e = 0.75 / N;
  // Bruits calculés sur une petite grille : le papier, et la déchirure.
  const G = 128, grain = new Float32Array(G * G), tear = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    grain[j * G + i] = fbm(i * 0.05, j * 0.05, 3, 3);
    tear[j * G + i] = fbm(i * 0.16, j * 0.16, 7, 3);
  }
  const blot = sampler(grain, G), rip = sampler(tear, G), metres = view / P, lens = view / size;
  let land = 0, met = 0;
  for (let y = 0, k = 0; y < P; y++) for (let x = 0; x < P; x++, k += 4) {
    const p = (x + 0.5) / P, q = (y + 0.5) / P, u = 0.5 + (p - 0.5) * lens, v = 0.5 + (q - 0.5) * lens, spot = blot(p, q), edge = Math.min(p, q, 1 - p, 1 - q);
    const fibre = noise(x * 0.9, y * 0.9) * 3, age = spot * 22 - 26 * smoothstep(0.09, 0, edge) + fibre;
    let r = PAPER[0] + age, gr = PAPER[1] + age, b = PAPER[2] + age * 1.1;
    const s = seen(u, v), clear = smoothstep(0.36, 0.62, s + rip(p, q) * 0.34), h = high(u, v);
    if (h > 0 && !(x & 3) && !(y & 3)) {
      land++;
      if (s > 0.5) met++;
    }
    if (clear > 0.002) {
      const dx = (high(u + e, v) - high(u - e, v)) / (2 * e * size), dy = (high(u, v + e) - high(u, v - e)) / (2 * e * size), steep = Math.hypot(dx, dy) + 1e-4;
      let wash: Rgb, much: number, ink = 0;
      if (h <= 0) {
        // La mer : un lavis au bord, et deux traits qui suivent la côte.
        const off = -h / Math.max(steep, 0.05);
        wash = SEA;
        much = 0.35 + 0.6 * smoothstep(9, 0, off);
        for (const [at, k2] of [[3.2, 0.34], [7, 0.2]]) ink = Math.max(ink, k2 * smoothstep(0.9, 0.1, Math.abs(off - at) / metres / 1.1));
      } else {
        const w = smoothstep(0.12, 0.6, wood(u, v)), m = smoothstep(0.1, 0.7, lush(u, v)), bare = smoothstep(0.45, 0.95, steep), beach = smoothstep(2.6, 1, h);
        const mix = (i: number) => {
          let c = SAND[i] + (ROCK[i] - SAND[i]) * (1 - beach);
          c += (GREEN[i] - c) * m * (1 - beach * 0.6);
          c += (DEEP[i] - c) * w * 0.85;
          return c + (ROCK[i] - c) * bare * 0.8;
        };
        wash = [mix(0), mix(1), mix(2)];
        much = 0.86;
        // Courbes de niveau, tous les trois mètres, une plus grasse tous les quatre traits.
        const level = h / 3, near = Math.abs(level - Math.round(level)) * 3 / steep / metres;
        if (h > 1.5 && steep > 0.04) ink = (Math.round(level) % 4 ? 0.16 : 0.3) * smoothstep(1.15, 0.3, near);
        // Le jour vient du haut à gauche.
        const shade = Math.max(-0.5, Math.min(0.42, (dx + dy) * 0.52));
        wash = [wash[0] * (1 - shade * 0.62), wash[1] * (1 - shade * 0.62), wash[2] * (1 - shade * 0.5)];
      }
      // Le trait de côte.
      ink = Math.max(ink, 0.92 * smoothstep(1.5, 0.5, Math.abs(h) / Math.max(steep, 0.03) / metres));
      const a = clear * much * (0.9 + spot * 0.5);
      r += (wash[0] + age * 0.5 - r) * a;
      gr += (wash[1] + age * 0.5 - gr) * a;
      b += (wash[2] + age * 0.5 - b) * a;
      // L'encre bave un peu au bord du connu.
      const rim = 0.2 * smoothstep(0.02, 0.3, clear) * smoothstep(0.75, 0.35, clear);
      const t = Math.max(ink * clear, rim);
      r += (INK[0] - r) * t;
      gr += (INK[1] - gr) * t;
      b += (INK[2] - b) * t;
    }
    out[k] = r;
    out[k + 1] = gr;
    out[k + 2] = b;
    out[k + 3] = 255;
  }
  g.putImageData(image, 0, 0);

  // Les arbres : de petites houppes à l'encre, semées toujours pareil.
  const rand = rng(77), gap = 7.5, step = gap / size, r = 2.9 / metres;
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgb(58 44 32 / 0.7)';
  for (let v = step / 2; v < 1; v += step) for (let u = step / 2; u < 1; u += step) {
    const a = u + (rand() - 0.5) * step * 0.9, b = v + (rand() - 0.5) * step * 0.9, big = 0.8 + rand() * 0.45, much = wood(a, b);
    if (seen(a, b) < 0.55 || high(a, b) < 0.8 || much < 0.2 + rand() * 0.55) continue;
    const x = ((a - 0.5) / lens + 0.5) * P, y = ((b - 0.5) / lens + 0.5) * P, R = r * big;
    if (Math.min(x, y, P - x, P - y) < 30) continue;
    g.fillStyle = much > 0.7 ? '#8fa268' : '#a3b078';
    g.beginPath();
    g.arc(x - R * 0.55, y, R * 0.55, Math.PI * 0.75, Math.PI * 1.65);
    g.arc(x, y - R * 0.45, R * 0.6, Math.PI * 1.15, Math.PI * 1.9);
    g.arc(x + R * 0.55, y, R * 0.55, Math.PI * 1.35, Math.PI * 0.25);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(x, y + R * 0.4);
    g.lineTo(x, y + R * 1.05);
    g.stroke();
  }
  frame(g, P, view);
  return land ? met / land : 0;
}

/** Double filet, rose des vents et échelle. */
function frame(g: CanvasRenderingContext2D, P: number, size: number): void {
  g.strokeStyle = 'rgb(58 44 32 / 0.75)';
  g.lineWidth = 2.5;
  g.strokeRect(12, 12, P - 24, P - 24);
  g.lineWidth = 1;
  g.strokeRect(18, 18, P - 36, P - 36);
  const x = P - 72, y = 78;
  g.fillStyle = '#3a2c20';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(x, y);
    g.rotate((i * Math.PI) / 2);
    const long = i ? 24 : 34;
    g.beginPath();
    g.moveTo(0, -long);
    g.lineTo(5, -5);
    g.lineTo(0, 0);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0, -long);
    g.lineTo(-5, -5);
    g.lineTo(0, 0);
    g.closePath();
    g.stroke();
    g.restore();
  }
  g.font = 'italic 20px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('N', x, y - 40);
  const bar = (50 / size) * P, left = 40, low = P - 42;
  g.fillRect(left, low, bar / 2, 5);
  g.strokeRect(left, low, bar, 5);
  g.textAlign = 'left';
  g.font = 'italic 17px Georgia, serif';
  g.fillText('cinquante pas', left, low - 8);
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};
/** Dessin d'un signe, en contour. */
const drawnSign = (glyph: Exclude<Glyph, 'matiere'>): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPHS[glyph]}"/></svg>`;

export class ChartView {
  private shown: Place | null = null;
  private near = false;
  private sought: string | null = null;
  /** Endroit touché : un signe, ou un point où poser un repère. */
  private touched: { sign?: Sign; x: number; z: number } | null = null;
  private readonly reliefs = new Map<string, Float32Array | 'attendu'>();
  private readonly papers = new Map<Place, { canvas: HTMLCanvasElement; age: number; share: number }>();
  /** Où l'on avait fait glisser la carte agrandie. */
  private scroll: [number, number] | null = null;

  constructor(private readonly actions: ChartActions, private readonly redraw: () => void) {}

  /** À l'ouverture : l'île où l'on est, vue d'ensemble. */
  open(): void {
    this.shown = this.sought = this.touched = this.scroll = null;
    this.near = false;
  }

  /** Dessine le fond si besoin ; null tant que le relief se calcule. */
  private paper(s: Sheet): { canvas: HTMLCanvasElement; share: number } | null {
    const key = `${s.id}/${s.seed}`, relief = this.reliefs.get(key), old = this.papers.get(s.id);
    if (!relief) {
      this.reliefs.set(key, 'attendu');
      void this.actions.relief(s.id, s.seed, POINTS).then((r) => {
        this.reliefs.set(key, r);
        this.redraw();
      });
    }
    if (!relief || relief === 'attendu') return null;
    if (old?.age === s.chart.age) return old;
    const canvas = old?.canvas ?? make('canvas'), made = { canvas, age: s.chart.age, share: paint(canvas, relief, s) };
    this.papers.set(s.id, made);
    return made;
  }

  render(): HTMLElement[] {
    const sheets = this.actions.sheets(), s = sheets.find((o) => o.id === this.shown) ?? sheets.find((o) => o.here) ?? sheets[0], paper = this.paper(s);
    const chips = make('div', 'chips');
    if (sheets.length > 1) for (const o of sheets) {
      const b = make('button', '', o.name[0].toUpperCase() + o.name.slice(1));
      b.onclick = () => {
        this.open();
        this.shown = o.id;
        this.redraw();
      };
      b.setAttribute('aria-pressed', String(o === s));
      chips.append(b);
    }
    const map = make('div', this.near ? 'map near' : 'map'), sheet = make('div', 'sheet');
    map.setAttribute('aria-label', `Carte : ${s.name}`);
    if (paper) sheet.append(paper.canvas);
    else sheet.append(make('p', 'none', 'L’encre sèche…'));
    const put = (e: HTMLElement, x: number, z: number) => {
      // Ce qui est au large se tient au bord.
      const at = (v: number) => `${(Math.min(0.955, Math.max(0.045, v / s.view + 0.5)) * 100).toFixed(2)}%`;
      e.style.left = at(x);
      e.style.top = at(z);
      sheet.append(e);
    };
    for (const o of s.signs) {
      const b = make('button', `sign ${o.glyph}${o.faint ? ' faint' : ''}${this.sought && this.sought !== o.name ? ' aside' : ''}${this.touched?.sign && this.touched.x === o.x && this.touched.z === o.z ? ' chosen' : ''}`);
      b.append(this.picture(o));
      b.setAttribute('aria-label', o.name);
      b.onclick = (e) => {
        e.stopPropagation();
        this.touched = { sign: o, x: o.x, z: o.z };
        this.redraw();
      };
      put(b, o.x, o.z);
    }
    if (s.here) {
      const me = make('i', 'me');
      me.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 19-7-4.500L5 21z"/></svg>';
      // Le nord est en haut : z va vers le sud.
      me.style.transform = `translate(-50%, -50%) rotate(${(180 - (s.here.yaw * 180) / Math.PI).toFixed(1)}deg)`;
      put(me, s.here.x, s.here.z);
    }
    if (this.touched && !this.touched.sign) put(make('i', 'spot'), this.touched.x, this.touched.z);
    map.append(sheet);
    this.handle(map, sheet, s);

    const side = make('div', 'legend');
    side.append(make('strong', '', s.name[0].toUpperCase() + s.name.slice(1)), make('p', '', paper ? known(paper.share) : ' '), this.word(s));
    const zoom = make('button', 'again', this.near ? 'Voir toute l’île' : 'Voir de plus près');
    zoom.onclick = () => {
      this.near = !this.near;
      this.scroll = null;
      this.redraw();
    };
    side.append(zoom, this.key(s));
    const box = make('div', 'chart');
    box.append(map, side);
    return sheets.length > 1 ? [chips, box] : [box];
  }

  private picture(o: Sign): HTMLElement {
    const i = make('i');
    if (o.glyph === 'matiere') {
      i.className = 'thumb';
      this.actions.paint(i, o.matter!);
    } else {
      i.innerHTML = drawnSign(o.glyph);
      if (o.glyph === 'filon') i.style.setProperty('--tint', VEINS[Object.keys(o.matter!.content)[0] as BaseId] ?? '#3a2c20');
    }
    return i;
  }

  /** Ce que l'on vient de toucher, et ce qu'on peut en faire. */
  private word(s: Sheet): HTMLElement {
    const line = make('div', 'word'), t = this.touched;
    if (!t) line.append(make('p', '', s.here ? 'Touche un signe pour le lire, ou un endroit pour y poser un repère.' : 'Touche un signe pour le lire.'));
    else if (t.sign) {
      line.append(make('p', 'named', t.sign.name));
      if (t.sign.own && s.here) line.append(this.act('Ôter ce repère', () => this.actions.unpin(t.x, t.z)));
    } else if (s.here) line.append(this.act('Poser un repère ici', () => this.actions.pin(t.x, t.z)));
    return line;
  }
  private act(text: string, run: () => void): HTMLElement {
    const b = make('button', '', text);
    b.onclick = () => {
      run();
      this.touched = null;
      this.redraw();
    };
    return b;
  }

  /** La légende : chaque sorte de signe, une fois. En toucher une efface les autres. */
  private key(s: Sheet): HTMLElement {
    const list = make('div', 'key'), kinds = new Map<string, Sign[]>();
    for (const o of s.signs) kinds.set(o.name, [...(kinds.get(o.name) ?? []), o]);
    for (const [name, all] of [...kinds].reverse()) {
      const b = make('button', all[0].faint ? 'faint' : '');
      b.append(this.picture(all[0]), make('span', '', name), ...(all.length > 1 ? [make('b', '', String(all.length))] : []));
      b.setAttribute('aria-pressed', String(this.sought === name));
      b.onclick = () => {
        this.sought = this.sought === name ? null : name;
        this.redraw();
      };
      list.append(b);
    }
    return list;
  }

  /** Toucher, faire glisser à la souris, et retrouver sa place d'un dessin à l'autre. */
  private handle(map: HTMLElement, sheet: HTMLElement, s: Sheet): void {
    let from: [number, number, number, number] | null = null, moved = false;
    map.addEventListener('pointerdown', (e) => {
      moved = false;
      if (e.pointerType === 'mouse') from = [e.clientX, e.clientY, map.scrollLeft, map.scrollTop];
    });
    map.addEventListener('pointermove', (e) => {
      if (!from || !e.buttons) return void (from = null);
      if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5) moved = true;
      if (moved) map.scrollTo(from[2] + from[0] - e.clientX, from[3] + from[1] - e.clientY);
    });
    map.addEventListener('scroll', () => (this.scroll = [map.scrollLeft, map.scrollTop]), { passive: true });
    sheet.addEventListener('click', (e) => {
      if (moved || !s.here) return;
      const r = sheet.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * s.view, z = ((e.clientY - r.top) / r.height - 0.5) * s.view;
      this.touched = s.chart.seen(x, z) ? { x, z } : null;
      this.redraw();
    });
    // Une fois en place seulement : avant, elle n'a pas de taille.
    requestAnimationFrame(() => {
      if (!this.near) return;
      if (this.scroll) return map.scrollTo(...this.scroll);
      const at = s.here ?? { x: 0, z: 0 };
      map.scrollTo((at.x / s.view + 0.5) * sheet.clientWidth - map.clientWidth / 2, (at.z / s.view + 0.5) * sheet.clientHeight - map.clientHeight / 2);
    });
  }
}
