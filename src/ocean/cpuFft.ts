import { CHOPPINESS, LOOP_SECONDS, bitReverse, omega, waveNumber } from './spectrum';

/**
 * Même simulation que gpuFft.ts, sur le processeur : c'est le repli WebGL2, qui n'a pas de compute.
 * Quatre transformées complexes portent huit champs réels (deux par transformée).
 */
export class CpuCascade {
  /** (Dx, h, Dz, dDx/dz) puis (dh/dx, dh/dz, dDx/dx, dDz/dz), par texel. */
  readonly displacement: Float32Array;
  readonly derivatives: Float32Array;
  private readonly re: Float32Array[];
  private readonly im: Float32Array[];
  private readonly rev: Uint32Array;
  private readonly cos: Float32Array;
  private readonly sin: Float32Array;

  /** Par onde : pulsation, puis son nombre d'onde (kx, kz) et sa direction. Tout ce qui ne change pas d'une image à l'autre. */
  private readonly waves: Float64Array;

  constructor(readonly N: number, readonly L: number, private readonly h0: Float32Array) {
    const n2 = N * N;
    this.displacement = new Float32Array(n2 * 4);
    this.derivatives = new Float32Array(n2 * 4);
    this.re = Array.from({ length: 4 }, () => new Float32Array(n2));
    this.im = Array.from({ length: 4 }, () => new Float32Array(n2));
    this.rev = bitReverse(N);
    const w0 = (2 * Math.PI) / LOOP_SECONDS;
    this.waves = new Float64Array(n2 * 5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const kx = waveNumber(x, N, L), kz = waveNumber(y, N, L), k = Math.hypot(kx, kz);
      if (k >= 1e-5) this.waves.set([Math.floor(omega(k) / w0) * w0, kx, kz, (CHOPPINESS * kx) / k, (CHOPPINESS * kz) / k], (y * N + x) * 5);
    }
    this.cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
    this.sin = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
  }

  update(t: number): void {
    this.evolve(t);
    for (let f = 0; f < 4; f++) this.inverse(this.re[f], this.im[f]);
    const { displacement: d, derivatives: v, re, im } = this;
    for (let i = 0; i < this.N * this.N; i++) {
      const o = i * 4;
      d[o] = re[0][i]; d[o + 1] = re[1][i]; d[o + 2] = im[0][i]; d[o + 3] = im[1][i];
      v[o] = re[2][i]; v[o + 1] = im[2][i]; v[o + 2] = re[3][i]; v[o + 3] = im[3][i];
    }
  }

  private evolve(t: number): void {
    const { h0, waves, re: [r0, r1, r2, r3], im: [i0, i1, i2, i3] } = this;
    for (let i = 0, n = this.N * this.N; i < n; i++) {
      const o = i * 4, q = i * 5, phase = waves[q] * t, kx = waves[q + 1], kz = waves[q + 2], ux = waves[q + 3], uz = waves[q + 4];
      const c = Math.cos(phase), s = Math.sin(phase);
      const hr = (h0[o] + h0[o + 2]) * c + (h0[o + 1] - h0[o + 3]) * s;
      const hi = (h0[o + 1] + h0[o + 3]) * c + (h0[o + 2] - h0[o]) * s;
      // Champ réel A dans la partie réelle, B dans l'imaginaire : A + iB. (i·h = (-hi, hr))
      r0[i] = -hi * ux - hr * uz;  i0[i] = hr * ux - hi * uz;
      const xz = -ux * kz;
      r1[i] = hr - hi * xz;        i1[i] = hi + hr * xz;
      r2[i] = -hi * kx - hr * kz;  i2[i] = hr * kx - hi * kz;
      const xx = -ux * kx, zz = -uz * kz;
      r3[i] = hr * xx - hi * zz;   i3[i] = hi * xx + hr * zz;
    }
  }

  private inverse(re: Float32Array, im: Float32Array): void {
    const N = this.N;
    for (let y = 0; y < N; y++) this.line(re, im, y * N, 1);
    for (let x = 0; x < N; x++) this.line(re, im, x, N);
  }

  private line(re: Float32Array, im: Float32Array, start: number, stride: number): void {
    const { N, rev, cos, sin } = this;
    for (let i = 0; i < N; i++) {
      const j = rev[i];
      if (j <= i) continue;
      const a = start + i * stride, b = start + j * stride;
      const r = re[a]; re[a] = re[b]; re[b] = r;
      const m = im[a]; im[a] = im[b]; im[b] = m;
    }
    for (let half = 1; half < N; half *= 2) {
      const step = N / (2 * half);
      for (let i = 0; i < N; i += 2 * half) {
        for (let p = 0; p < half; p++) {
          const a = start + (i + p) * stride, b = a + half * stride;
          const wr = cos[p * step], wi = sin[p * step];
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }
}
