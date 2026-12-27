import { rng } from '../core/noise';

/**
 * Spectre de la mer, adapté de web-ocean (MIT, © 2026 Maksymilian Dendura) :
 * mer de vent JONSWAP à fetch limité, étalement directionnel Donelan-Banner, plus une houle longue.
 */
const G = 9.81;
const TAU = Math.PI * 2;
/** La simulation boucle sur cette durée : chaque fréquence en est un multiple entier. */
export const LOOP_SECONDS = 200;
export const CHOPPINESS = 0.95;

export interface Sea {
  windSpeed: number;
  /** Direction vers laquelle vont les vagues, en radians, mesurée de +x vers +z. */
  windDir: number;
  fetch: number;
  swellHeight: number;
  swellDir: number;
  swellPeriod: number;
}

/** Mer agitée qui déferle vers la plage sud (les vagues vont vers -z). */
export const ROUGH_SEA: Sea = {
  windSpeed: 12.5, windDir: -Math.PI / 2 - 0.35, fetch: 80_000,
  swellHeight: 1.1, swellDir: -Math.PI / 2 + 0.2, swellPeriod: 8.5,
};

export const omega = (k: number) => Math.sqrt(G * k + 7.4e-5 * k * k * k);
const dOmega = (k: number) => (G + 3 * 7.4e-5 * k * k) / (2 * omega(k));
const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);

function jonswap(w: number, wp: number, alpha: number, gamma: number): number {
  const sigma = w <= wp ? 0.07 : 0.09;
  const d = (w - wp) / (sigma * wp);
  return ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * gamma ** Math.exp(-0.5 * d * d);
}

function donelanBanner(theta: number, w: number, wp: number): number {
  const r = w / wp;
  const beta = r < 0.95 ? 2.61 * r ** 1.3 : r < 1.6 ? 2.28 * r ** -1.3 : 10 ** (-0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r)));
  return beta / (2 * Math.tanh(beta * Math.PI)) / Math.cosh(beta * theta) ** 2;
}

function density(kx: number, kz: number, sea: Sea): number {
  const k = Math.hypot(kx, kz);
  const w = omega(k);
  const theta = Math.atan2(kz, kx);
  const { windSpeed: U, fetch: F } = sea;
  const wp = 22 * Math.cbrt((G * G) / (U * F));
  let s = jonswap(w, wp, 0.076 * ((U * U) / (F * G)) ** 0.22, 3.3) * donelanBanner(wrap(theta - sea.windDir), w, wp);
  if (sea.swellHeight > 0) {
    const ws = TAU / sea.swellPeriod, gs = 6, spread = 12;
    const alpha = (((sea.swellHeight / 4) ** 2 * 5 * ws ** 4) / (G * G)) * (1 - 0.287 * Math.log(gs));
    const q = Math.sqrt(spread + 0.25) / (2 * Math.sqrt(Math.PI));
    s += jonswap(w, ws, alpha, gs) * q * Math.abs(Math.cos(wrap(theta - sea.swellDir) / 2)) ** (2 * spread);
  }
  return ((s * dOmega(k)) / k) * Math.exp(-k * k * 1e-4);
}

/** Nombre d'onde signé d'un indice de grille. */
export const waveNumber = (i: number, N: number, L: number) => ((i >= N / 2 ? i - N : i) * TAU) / L;

/**
 * Amplitudes initiales d'une cascade : (h0(k), conj(h0(-k))) par texel.
 * Les bandes de fréquences des cascades se touchent sans se recouvrir.
 */
export function initialSpectrum(N: number, cascades: number[], index: number, sea: Sea): Float32Array {
  const L = cascades[index];
  const split = (l: number) => (TAU * 6) / l;
  const kMin = index === 0 ? 0 : split(L);
  const kMax = index === cascades.length - 1 ? ((Math.PI * N) / L) * 0.98 : split(cascades[index + 1]);
  const rand = rng(1000 + index);
  const a = new Float64Array(N * N * 2);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const r = Math.sqrt(-2 * Math.log(rand() + 1e-9)), phi = TAU * rand();
      const kx = waveNumber(x, N, L), kz = waveNumber(y, N, L), k = Math.hypot(kx, kz);
      if (k < 1e-5 || k < kMin || k >= kMax) continue;
      const amp = r * Math.sqrt(density(kx, kz, sea)) * (TAU / L) * 0.5;
      a[(y * N + x) * 2] = amp * Math.cos(phi);
      a[(y * N + x) * 2 + 1] = amp * Math.sin(phi);
    }
  }
  const out = new Float32Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, m = (((N - y) % N) * N + ((N - x) % N)) * 2;
      out.set([a[i * 2], a[i * 2 + 1], a[m], -a[m + 1]], i * 4);
    }
  }
  return out;
}

export function bitReverse(N: number): Uint32Array {
  const bits = Math.log2(N);
  return Uint32Array.from({ length: N }, (_, i) => {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    return r;
  });
}
