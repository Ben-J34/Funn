import { CHOPPINESS, LOOP_SECONDS, ROUGH_SEA, initialSpectrum, omega, waveNumber } from './spectrum';
import { lerp, smoothstep } from '../core/noise';

/** Écrasement de la houle sur les hauts-fonds, par cascade ; le shader de la mer lit les mêmes valeurs. */
export const SHOAL_MIN = [0.07, 0.22, 0.5];
export const SHOAL_DEPTH = [4.6, 2, 1];

const STRIDE = 6;

/**
 * Hauteur de la mer en un point, côté processeur : somme des ondes les plus fortes du même spectre
 * que la surface dessinée. Évite de relire une texture GPU, et marche sur les deux moteurs.
 */
export class WaveProbe {
  private readonly waves: Float64Array;

  constructor(N: number, cascades: number[], keep = 120) {
    const list: number[][] = [];
    const w0 = (2 * Math.PI) / LOOP_SECONDS;
    cascades.forEach((L, c) => {
      const h0 = initialSpectrum(N, cascades, c, ROUGH_SEA);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const o = (y * N + x) * 4, amp = 2 * Math.hypot(h0[o], h0[o + 1]);
        if (amp < 1e-4) continue;
        const kx = waveNumber(x, N, L), kz = waveNumber(y, N, L);
        list.push([amp, kx, kz, Math.floor(omega(Math.hypot(kx, kz)) / w0) * w0, Math.atan2(h0[o + 1], h0[o]), c]);
      }
    });
    list.sort((a, b) => b[0] - a[0]);
    this.waves = Float64Array.from(list.slice(0, keep).flat());
  }

  height(x: number, z: number, t: number, depth = 99): number {
    // Les vagues déplacent aussi l'eau de côté : on cherche d'abord quel point est arrivé ici.
    const [dx, , dz] = this.sum(x, z, t, depth);
    return this.sum(x - dx, z - dz, t, depth)[1];
  }

  /** Déplacement (x, hauteur, z) du point d'eau au repos en (x, z). */
  sum(x: number, z: number, t: number, depth = 99): [number, number, number] {
    const w = this.waves, now = t % LOOP_SECONDS;
    const shoal = SHOAL_MIN.map((m, i) => lerp(m, 1, smoothstep(0.2, SHOAL_DEPTH[i], depth)));
    let dx = 0, h = 0, dz = 0;
    for (let i = 0; i < w.length; i += STRIDE) {
      const kx = w[i + 1], kz = w[i + 2], a = w[i] * shoal[w[i + 5]];
      const angle = kx * x + kz * z - w[i + 3] * now + w[i + 4];
      const side = (-a * Math.sin(angle) * CHOPPINESS) / Math.hypot(kx, kz);
      h += a * Math.cos(angle);
      dx += side * kx;
      dz += side * kz;
    }
    return [dx, h, dz];
  }
}
