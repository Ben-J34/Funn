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

  constructor(readonly N: number, readonly L: number, private readonly h0: Float32Array) {
    const n2 = N * N;
    this.displacement = new Float32Array(n2 * 4);
    this.derivatives = new Float32Array(n2 * 4);
    this.re = Array.from({ length: 4 }, () => new Float32Array(n2));
    this.im = Array.from({ length: 4 }, () => new Float32Array(n2));
    this.rev = bitReverse(N);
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
    const { N, L, h0, re, im } = this;
    const w0 = (2 * Math.PI) / LOOP_SECONDS;
    for (let y = 0; y < N; y++) {
      const kz = waveNumber(y, N, L);
      for (let x = 0; x < N; x++) {
        const kx = waveNumber(x, N, L), k = Math.hypot(kx, kz), i = y * N + x, o = i * 4;
        if (k < 1e-5) {
          for (let f = 0; f < 4; f++) re[f][i] = im[f][i] = 0;
          continue;
        }
        const phase = Math.floor(omega(k) / w0) * w0 * t;
        const c = Math.cos(phase), s = Math.sin(phase);
        const hr = h0[o] * c + h0[o + 1] * s + h0[o + 2] * c - h0[o + 3] * s;
        const hi = h0[o + 1] * c - h0[o] * s + h0[o + 2] * s + h0[o + 3] * c;
        const ux = (CHOPPINESS * kx) / k, uz = (CHOPPINESS * kz) / k;
        // Champ réel A dans la partie réelle, B dans l'imaginaire : A + iB. (i·h = (-hi, hr))
        re[0][i] = -hi * ux - hr * uz;  im[0][i] = hr * ux - hi * uz;
        const xz = -ux * kz;
        re[1][i] = hr - hi * xz;        im[1][i] = hi + hr * xz;
        re[2][i] = -hi * kx - hr * kz;  im[2][i] = hr * kx - hi * kz;
        const xx = -ux * kx, zz = -uz * kz;
        re[3][i] = hr * xx - hi * zz;   im[3][i] = hi * xx + hr * zz;
      }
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
