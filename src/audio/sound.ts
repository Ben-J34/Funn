/**
 * Paysage sonore entièrement synthétisé : du bruit filtré et quelques oscillateurs, aucun fichier.
 * `update` règle les nappes continues d'après le lieu et le temps ; `play` déclenche un son bref.
 */
export type Ground = 'sable' | 'roche' | 'herbe' | 'eau' | 'bois';
export type Cue =
  | 'prendre' | 'assembler' | 'entailler' | 'affuter' | 'frapper' | 'lancer' | 'manger' | 'batir' | 'allumer' | 'cuire'
  | 'ere' | 'decouverte' | 'detonation' | 'resonance' | 'levitation' | 'croissance' | 'eau' | 'plouf' | 'fremit' | 'rame' | 'fouiller' | 'creuser' | 'defourner' | 'filer' | 'grincer' | 'casse' | 'reflux' | 'flot' | 'meteore' | 'pierre' | 'grognement' | 'bele' | 'brame' | 'cri' | 'aboi' | 'carapace' | 'souffle';

export interface Ambience {
  /** Proximité de la mer, 0 à 1, et côté où elle se trouve (-1 gauche, 1 droite). */
  sea: number;
  seaPan: number;
  wind: number;
  /** Rafale du moment, là où l'on est, autour de 0,7. */
  gust: number;
  rain: number;
  /** Proximité et côté du feu le plus proche. */
  fire: number;
  firePan: number;
  night: boolean;
  /** Part des insectes et des oiseaux qu'on entend à cette saison. */
  stir: number;
  /** Épaisseur de la jungle alentour, 0 à 1. */
  jungle: number;
}

interface Layer { filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode }
interface Burst { type: BiquadFilterType; freq: number; to?: number; q?: number; dur: number; gain: number; attack?: number; pan?: number; at?: number }
interface Tone { wave?: OscillatorType; freq: number; to?: number; dur: number; gain: number; attack?: number; pan?: number; at?: number }

const VOLUME = 1.5;
/** Un bruit filtré perd l'essentiel de son énergie : on la lui rend, pour passer au-dessus du ressac. */
const BURST_GAIN = 3.2;
const KEY = 'funn.sound';

export class Sound {
  muted = false;
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private layers!: Record<'grondement' | 'vague1' | 'vague2' | 'vent' | 'pluie' | 'feu' | 'insectes', Layer>;
  private nextGull = 5;
  private nextSong = 4;
  private last = 0;
  /** Muet ou en arrière-plan, le son ne tourne plus du tout. */
  private follow = (): void => {};

  constructor() {
    try {
      this.muted = localStorage.getItem(KEY) === '0';
    } catch {
      /* stockage bloqué : le son reste actif */
    }
  }

  /** À appeler depuis un geste du joueur : les navigateurs interdisent le son avant. */
  start(ctx: BaseAudioContext = new AudioContext({ latencyHint: 'balanced' })): void {
    if (this.ctx) return;
    this.ctx = ctx;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    this.master.connect(limiter);

    const layer = (type: BiquadFilterType, freq: number, q: number, rate: number): Layer => {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      source.buffer = this.noise;
      source.loop = true;
      source.playbackRate.value = rate;
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(pan).connect(this.master);
      source.start(0, Math.random() * 4);
      return { filter, gain, pan };
    };
    this.layers = {
      grondement: layer('lowpass', 170, 0.4, 0.8),
      vague1: layer('bandpass', 620, 0.35, 1),
      vague2: layer('bandpass', 1150, 0.4, 0.93),
      vent: layer('bandpass', 330, 1.1, 0.71),
      pluie: layer('highpass', 2200, 0.2, 0.97),
      feu: layer('bandpass', 190, 0.7, 0.6),
      insectes: layer('bandpass', 5200, 9, 1),
    };
    // Une fois en arrière-plan, le jeu se tait et ne vide pas la batterie.
    if (ctx instanceof AudioContext) {
      const follow = (this.follow = () => void (document.hidden || this.muted ? ctx.suspend() : ctx.resume()).catch(() => {}));
      document.addEventListener('visibilitychange', follow);
      // iOS coupe parfois le son après un appel : le prochain toucher le relance.
      addEventListener('pointerdown', () => ctx.state !== 'running' && !this.muted && follow());
      follow();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(KEY, muted ? '0' : '1');
    } catch {
      /* idem */
    }
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(muted ? 0 : VOLUME, this.ctx.currentTime, 0.05);
    // Le temps de s'éteindre sans claquer.
    if (muted) setTimeout(this.follow, 400);
    else this.follow();
  }

  update(a: Ambience): void {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, dt = Math.min(0.25, t - this.last);
    // Vingt retouches par seconde : les nappes glissent d'elles-mêmes de l'une à l'autre.
    if (dt >= 0 && dt < 0.045) return;
    this.last = t;
    const L = this.layers;
    const set = (l: Layer, gain: number, freq?: number, pan?: number) => {
      l.gain.gain.setTargetAtTime(gain, t, 0.12);
      if (freq !== undefined) l.filter.frequency.setTargetAtTime(freq, t, 0.15);
      if (pan !== undefined) l.pan.pan.setTargetAtTime(pan, t, 0.12);
    };
    // Deux trains de vagues : montée brève et sourde, longue retombée chuintante.
    const wave = (period: number, shift: number) => {
      const p = (((t + shift) / period) % 1 + 1) % 1;
      return p < 0.28 ? (p / 0.28) ** 2 : ((1 - p) / 0.72) ** 1.7;
    };
    const w1 = wave(7.3, 0), w2 = wave(11.9, 4);
    set(L.grondement, a.sea * (0.3 + 0.2 * w1), undefined, a.seaPan * 0.4);
    set(L.vague1, a.sea * (0.03 + 0.2 * w1), 380 + 700 * w1, a.seaPan * 0.7);
    set(L.vague2, a.sea * (0.015 + 0.11 * w2), 800 + 1100 * w2, a.seaPan * 0.7);
    // Les mêmes rafales que celles qui couchent l'herbe autour de soi.
    const gust = a.gust;
    set(L.vent, a.wind * gust * 0.2, 230 + 260 * gust * a.wind);
    set(L.pluie, a.rain * 0.11);
    set(L.feu, a.fire * 0.16, 170 + 60 * Math.sin(t * 5), a.firePan * 0.7);
    // Stridulation : plus grave et plus dense la nuit, par vagues ; la pluie la fait taire.
    const buzz = 0.55 + 0.45 * Math.sin(t * 0.21) * Math.sin(t * 0.083 + 1), rasp = 0.6 + 0.4 * Math.sin(t * (a.night ? 19 : 31));
    set(L.insectes, a.jungle * buzz * rasp * (1 - Math.min(1, a.rain * 2)) * a.stir * (a.night ? 0.1 : 0.055), a.night ? 4100 : 5600);
    if (a.jungle > 0.1 && a.rain < 0.3 && (this.nextSong -= dt) <= 0) {
      this.nextSong = ((a.night ? 5 : 2.5) + Math.random() * 9) / (0.25 + 0.75 * a.stir);
      this.song(a.night, 0.02 + 0.02 * a.jungle);
    }
    if (Math.random() < a.fire * dt * 13) {
      const snap = Math.random();
      this.burst({ type: 'bandpass', freq: 900 + snap * 3600, q: 2, dur: 0.015 + snap * 0.03, gain: a.fire * (0.04 + snap * snap * 0.17), pan: a.firePan * 0.7 });
    }
    if (!a.night && a.rain < 0.1 && (this.nextGull -= dt) <= 0) {
      this.nextGull = 14 + Math.random() * 30;
      this.gull(0.022 * (0.4 + a.sea));
    }
  }

  step(ground: Ground, running: boolean): void {
    const k = (running ? 1.35 : 1) * (0.85 + Math.random() * 0.3), v = 0.9 + Math.random() * 0.2, pan = (Math.random() - 0.5) * 0.2;
    if (ground === 'sable') {
      this.burst({ type: 'lowpass', freq: 420 * v, dur: 0.13, gain: 0.3 * k, attack: 0.02, pan });
      this.burst({ type: 'bandpass', freq: 2600 * v, q: 0.6, dur: 0.16, gain: 0.05 * k, attack: 0.05, pan });
    } else if (ground === 'roche') {
      this.burst({ type: 'bandpass', freq: 1500 * v, q: 1.2, dur: 0.05, gain: 0.3 * k, pan });
      this.burst({ type: 'lowpass', freq: 260 * v, dur: 0.08, gain: 0.35 * k, pan });
    } else if (ground === 'herbe') {
      this.burst({ type: 'bandpass', freq: 3400 * v, q: 0.7, dur: 0.17, gain: 0.08 * k, attack: 0.04, pan });
      this.burst({ type: 'lowpass', freq: 330 * v, dur: 0.1, gain: 0.25 * k, pan });
    } else if (ground === 'eau') {
      this.burst({ type: 'bandpass', freq: 700 * v, to: 1500, q: 0.8, dur: 0.3, gain: 0.3 * k, attack: 0.05, pan });
    } else {
      this.tone({ freq: 125 * v, to: 85, dur: 0.1, gain: 0.25 * k, pan });
      this.burst({ type: 'bandpass', freq: 800 * v, q: 1.5, dur: 0.05, gain: 0.2 * k, pan });
    }
  }

  /** Le tonnerre suit l'éclair avec un retard proportionnel à la distance. */
  thunder(far: number): void {
    const at = 0.5 + far * 4, gain = 1 - far * 0.6;
    if (far < 0.4) this.burst({ type: 'bandpass', freq: 900, to: 200, q: 0.5, dur: 0.5, gain: 0.5 * gain, at });
    for (let i = 0; i < 5; i++) {
      this.burst({ type: 'lowpass', freq: 210 - far * 90, to: 70, dur: 1.4 + Math.random() * 1.6, gain: gain * (1 - i * 0.16), attack: 0.08 + i * 0.05, at: at + i * (0.35 + Math.random() * 0.4), pan: Math.random() - 0.5 });
    }
  }

  play(cue: Cue): void {
    const b = (o: Burst) => this.burst(o), n = (o: Tone) => this.tone(o);
    switch (cue) {
      case 'prendre':
        b({ type: 'bandpass', freq: 1300, q: 1, dur: 0.07, gain: 0.22 });
        b({ type: 'lowpass', freq: 380, dur: 0.1, gain: 0.3, at: 0.05 });
        break;
      case 'assembler':
        for (let i = 0; i < 3; i++) b({ type: 'bandpass', freq: 700 + i * 450, q: 2.5, dur: 0.06, gain: 0.4, at: i * 0.13 });
        b({ type: 'bandpass', freq: 2400, q: 1, dur: 0.22, gain: 0.08, attack: 0.08, at: 0.1 });
        break;
      case 'entailler':
        n({ freq: 190, to: 110, dur: 0.12, gain: 0.5, at: 0.12 });
        b({ type: 'bandpass', freq: 1100, q: 1.4, dur: 0.07, gain: 0.6, at: 0.12 });
        break;
      case 'affuter':
        // La lame glisse sur le grain, deux fois.
        for (const at of [0, 0.42]) {
          b({ type: 'bandpass', freq: 2600, to: 4200, q: 2.2, dur: 0.3, gain: 0.13, attack: 0.06, at });
          b({ type: 'highpass', freq: 5200, dur: 0.22, gain: 0.035, attack: 0.05, at: at + 0.04 });
        }
        break;
      case 'frapper':
        b({ type: 'lowpass', freq: 500, dur: 0.12, gain: 0.7, at: 0.1 });
        break;
      case 'lancer':
        b({ type: 'bandpass', freq: 500, to: 1700, q: 1.6, dur: 0.24, gain: 0.25, attack: 0.09 });
        break;
      case 'creuser':
        b({ type: 'lowpass', freq: 700, to: 260, dur: 0.16, gain: 0.6, at: 0.08 });
        b({ type: 'bandpass', freq: 1900, q: 0.8, dur: 0.12, gain: 0.12, attack: 0.03, at: 0.18 });
        break;
      case 'defourner':
        // La terre cuite sonne clair.
        n({ freq: 1180, dur: 0.5, gain: 0.07, at: 0.12 });
        n({ freq: 1765, dur: 0.32, gain: 0.035, at: 0.13 });
        b({ type: 'lowpass', freq: 420, dur: 0.14, gain: 0.3 });
        break;
      case 'manger':
        for (let i = 0; i < 3; i++) b({ type: 'bandpass', freq: 850 - i * 90, q: 1.2, dur: 0.07, gain: 0.25, at: i * 0.2 });
        break;
      case 'batir':
        for (let i = 0; i < 4; i++) {
          n({ freq: 130 + i * 14, to: 80, dur: 0.12, gain: 0.35, at: i * 0.19 });
          b({ type: 'bandpass', freq: 900 + i * 130, q: 1.3, dur: 0.06, gain: 0.3, at: i * 0.19 });
        }
        break;
      case 'allumer':
        for (let i = 0; i < 2; i++) b({ type: 'highpass', freq: 3800, dur: 0.04, gain: 0.13, at: i * 0.22 });
        b({ type: 'lowpass', freq: 200, to: 900, dur: 0.9, gain: 0.5, attack: 0.3, at: 0.35 });
        break;
      case 'cuire':
        b({ type: 'highpass', freq: 3200, dur: 1.3, gain: 0.04, attack: 0.05 });
        break;
      case 'decouverte':
        // Trois notes graves et lentes, à peine posées sur le ressac.
        [220, 330, 495].forEach((freq, i) => n({ freq, dur: 2.2 - i * 0.3, gain: 0.075, attack: 0.05, at: i * 0.2 }));
        break;
      case 'ere':
        // Un accord grave qui s'ouvre, et un tambour très loin dessous.
        [110, 165, 220, 277, 330, 440].forEach((freq, i) => n({ freq, dur: 5 - i * 0.35, gain: 0.06, attack: 0.3, at: i * 0.28 }));
        [0, 0.7, 1.4].forEach((at) => n({ freq: 70, to: 44, dur: 0.6, gain: 0.35, at }));
        break;
      case 'detonation':
        b({ type: 'lowpass', freq: 1400, to: 60, dur: 1.6, gain: 0.9 });
        n({ freq: 90, to: 28, dur: 0.9, gain: 0.9 });
        break;
      case 'resonance':
        [196, 197.6, 588].forEach((freq, i) => n({ freq, dur: 5, gain: i < 2 ? 0.13 : 0.03, attack: 0.6 }));
        break;
      case 'pierre':
        // Deux battements sourds, au rythme de la gravure.
        for (const at of [0, 0.42]) n({ freq: 98, to: 82, dur: 0.5, gain: 0.3 - at * 0.25, attack: 0.02, at });
        n({ freq: 392, dur: 1.4, gain: 0.02, attack: 0.3 });
        break;
      case 'grognement':
        // Un ronflement rauque, deux fois, et les sabots qui grattent.
        for (const at of [0, 0.3]) n({ wave: 'sawtooth', freq: 88, to: 58, dur: 0.24, gain: 0.2, attack: 0.02, at });
        for (const at of [0, 0.3]) b({ type: 'bandpass', freq: 420, to: 240, q: 1.6, dur: 0.24, gain: 0.32, attack: 0.03, at });
        break;
      case 'bele':
        for (let i = 0; i < 6; i++) n({ wave: 'sawtooth', freq: 520 - i * 14, to: 470 - i * 14, dur: 0.085, gain: 0.05, attack: 0.012, at: i * 0.075 });
        break;
      case 'brame':
        // L'alarme du cerf : un aboiement rauque, une fois.
        n({ wave: 'sawtooth', freq: 260, to: 150, dur: 0.2, gain: 0.07, attack: 0.012 });
        b({ type: 'bandpass', freq: 700, to: 380, q: 1.2, dur: 0.22, gain: 0.16, attack: 0.01 });
        break;
      case 'cri':
        for (let i = 0; i < 3; i++) n({ wave: 'sawtooth', freq: 980 - i * 90, to: 620 - i * 60, dur: 0.2, gain: 0.028, attack: 0.015, at: i * 0.27 });
        break;
      case 'aboi':
        for (let i = 0; i < 2; i++) n({ wave: 'sawtooth', freq: 210, to: 130, dur: 0.24, gain: 0.05, attack: 0.03, at: i * 0.34 });
        break;
      case 'carapace':
        n({ freq: 410, to: 300, dur: 0.14, gain: 0.25 });
        b({ type: 'bandpass', freq: 1300, q: 3, dur: 0.07, gain: 0.35 });
        break;
      case 'souffle':
        b({ type: 'bandpass', freq: 1500, to: 700, q: 0.7, dur: 0.4, gain: 0.08, attack: 0.05 });
        break;
      case 'filer':
        // Le fil court et fend l'eau.
        b({ type: 'bandpass', freq: 2300, to: 3600, q: 3, dur: 0.5, gain: 0.13, attack: 0.05 });
        b({ type: 'bandpass', freq: 700, to: 1200, q: 1, dur: 0.3, gain: 0.2, attack: 0.03 });
        break;
      case 'grincer':
        n({ wave: 'sawtooth', freq: 150, to: 190, dur: 0.11, gain: 0.035, attack: 0.03 });
        b({ type: 'bandpass', freq: 900, to: 1300, q: 6, dur: 0.1, gain: 0.1, attack: 0.02 });
        break;
      case 'casse':
        b({ type: 'highpass', freq: 2600, dur: 0.05, gain: 0.5 });
        n({ freq: 900, to: 180, dur: 0.12, gain: 0.18 });
        b({ type: 'bandpass', freq: 1800, to: 500, q: 1.4, dur: 0.35, gain: 0.12, at: 0.04 });
        break;
      case 'reflux':
        // Un long souffle qui s'éloigne, puis plus rien.
        b({ type: 'lowpass', freq: 1500, to: 160, dur: 5.5, gain: 0.34, attack: 0.8 });
        b({ type: 'bandpass', freq: 2600, to: 700, q: 0.7, dur: 4, gain: 0.07, attack: 0.5, at: 0.4 });
        break;
      case 'flot':
        b({ type: 'lowpass', freq: 90, to: 420, dur: 6, gain: 0.75, attack: 3 });
        n({ freq: 38, to: 52, dur: 5, gain: 0.3, attack: 2.5 });
        break;
      case 'meteore':
        // Un déchirement, et le coup qui arrive après la lumière.
        b({ type: 'bandpass', freq: 4200, to: 500, q: 1.3, dur: 1.9, gain: 0.16, attack: 0.9 });
        b({ type: 'lowpass', freq: 900, to: 50, dur: 1.8, gain: 0.7, at: 1.9 });
        n({ freq: 70, to: 26, dur: 1.1, gain: 0.7, at: 1.9 });
        break;
      case 'levitation':
        n({ freq: 140, to: 420, dur: 2.4, gain: 0.12, attack: 0.5 });
        n({ freq: 211, to: 634, dur: 2.4, gain: 0.06, attack: 0.7 });
        break;
      case 'croissance':
        for (let i = 0; i < 7; i++) b({ type: 'bandpass', freq: 400 + Math.random() * 900, q: 4, dur: 0.09, gain: 0.3, at: i * 0.09 });
        break;
      case 'plouf':
        b({ type: 'bandpass', freq: 500, to: 1300, q: 1, dur: 0.22, gain: 0.35, attack: 0.02 });
        n({ freq: 260, to: 520, dur: 0.09, gain: 0.12, at: 0.03 });
        break;
      case 'rame':
        b({ type: 'lowpass', freq: 500, to: 1100, dur: 0.5, gain: 0.3, attack: 0.12 });
        n({ wave: 'triangle', freq: 150, to: 120, dur: 0.12, gain: 0.05 });
        break;
      case 'fremit':
        n({ freq: 420, to: 640, dur: 0.06, gain: 0.07 });
        b({ type: 'bandpass', freq: 1500, q: 1.5, dur: 0.06, gain: 0.05 });
        break;
      case 'fouiller':
        n({ wave: 'sawtooth', freq: 95, to: 130, dur: 0.45, gain: 0.05, attack: 0.15 });
        b({ type: 'bandpass', freq: 600, to: 900, q: 3, dur: 0.4, gain: 0.12, attack: 0.1 });
        b({ type: 'lowpass', freq: 420, dur: 0.12, gain: 0.35, at: 0.5 });
        break;
      case 'eau':
        b({ type: 'lowpass', freq: 300, to: 1600, dur: 0.6, gain: 0.7, attack: 0.04 });
        break;
    }
  }

  /** Envol d'une volée : froissement d'ailes et cris d'alarme. */
  flush(near: number): void {
    const pan = Math.random() - 0.5;
    for (let i = 0; i < 12; i++) this.burst({ type: 'bandpass', freq: 900 + Math.random() * 700, q: 0.9, dur: 0.045, gain: 0.13 * near * (1 - i / 15), pan, at: i * 0.052 + Math.random() * 0.015 });
    for (let i = 0; i < 4; i++) this.tone({ freq: 3100 + Math.random() * 500, to: 2300, dur: 0.07, gain: 0.035 * near, pan, at: 0.1 + i * 0.13 });
  }

  /** Un oiseau caché le jour, une grenouille la nuit ; jamais deux fois le même air. */
  private song(night: boolean, gain: number): void {
    const pan = Math.random() * 1.8 - 0.9, kind = Math.random();
    if (night) {
      const f = 620 + Math.random() * 500, many = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < many; i++) this.tone({ wave: 'triangle', freq: f, to: f * 1.18, dur: 0.09, gain: gain * 0.9, attack: 0.02, pan, at: i * 0.27 });
    } else if (kind < 0.4) {
      const f = 1700 + Math.random() * 900;
      [1, 1.26, 0.94].forEach((k, i) => this.tone({ freq: f * k, to: f * k * (i === 2 ? 0.8 : 1.06), dur: 0.2 + 0.1 * i, gain, attack: 0.04, pan, at: i * 0.27 }));
    } else if (kind < 0.75) {
      const f = 2600 + Math.random() * 900, many = 5 + Math.floor(Math.random() * 7);
      for (let i = 0; i < many; i++) this.tone({ freq: f, to: f * 0.78, dur: 0.05, gain: gain * 0.8, attack: 0.012, pan, at: i * 0.085 });
    } else {
      // Un long sifflement qui monte, loin dans les arbres.
      const f = 900 + Math.random() * 300;
      this.tone({ freq: f, to: f * 1.9, dur: 0.85, gain: gain * 0.8, attack: 0.25, pan });
    }
  }

  private gull(gain: number): void {
    const pan = Math.random() * 1.6 - 0.8, pitch = 0.9 + Math.random() * 0.25, cries = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < cries; i++) {
      this.tone({ wave: 'sawtooth', freq: 1450 * pitch, to: 880 * pitch, dur: 0.34 - i * 0.02, gain: gain * (1 - i * 0.13), attack: 0.07, pan, at: i * 0.42 });
    }
  }

  private envelope(at: number, dur: number, gain: number, attack: number, pan: number): { input: GainNode; from: number } {
    const ctx = this.ctx!, from = ctx.currentTime + at, g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.setValueAtTime(0.0001, from);
    g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), from + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, from + attack + dur);
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(this.master);
    return { input: g, from };
  }

  private burst({ type, freq, to, q = 0.7, dur, gain, attack = 0.004, pan = 0, at = 0 }: Burst): void {
    if (!this.ctx || this.muted) return;
    const { input, from } = this.envelope(at, dur, gain * BURST_GAIN, attack, pan);
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, from);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, from + attack + dur);
    source.connect(filter).connect(input);
    source.start(from, Math.random() * 4);
    source.stop(from + attack + dur + 0.02);
  }

  private tone({ wave = 'sine', freq, to, dur, gain, attack = 0.005, pan = 0, at = 0 }: Tone): void {
    if (!this.ctx || this.muted) return;
    const { input, from } = this.envelope(at, dur, gain, attack, pan);
    const o = this.ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(freq, from);
    if (to) o.frequency.exponentialRampToValueAtTime(to, from + attack + dur);
    o.connect(input);
    o.start(from);
    o.stop(from + attack + dur + 0.02);
  }
}
