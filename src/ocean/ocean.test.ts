import { describe, expect, it } from 'vitest';
import { CpuCascade } from './cpuFft';
import { WaveProbe } from './probe';
import { selectTiles } from './tiles';
import { CHOPPINESS, ROUGH_SEA, initialSpectrum, omega, waveNumber, LOOP_SECONDS } from './spectrum';

describe('simulation de houle', () => {
  it('donne le même résultat qu’une somme directe des ondes', () => {
    const N = 16, L = 60, t = 3.7;
    const h0 = initialSpectrum(N, [L], 0, ROUGH_SEA);
    const c = new CpuCascade(N, L, h0);
    c.update(t);
    const w0 = (2 * Math.PI) / LOOP_SECONDS;
    for (const [px, pz] of [[0, 0], [3, 5], [11, 14]]) {
      let h = 0, dx = 0, sz = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const kx = waveNumber(x, N, L), kz = waveNumber(y, N, L), k = Math.hypot(kx, kz), o = (y * N + x) * 4;
        if (k < 1e-5) continue;
        const ph = Math.floor(omega(k) / w0) * w0 * t;
        const hr = h0[o] * Math.cos(ph) + h0[o + 1] * Math.sin(ph) + h0[o + 2] * Math.cos(ph) - h0[o + 3] * Math.sin(ph);
        const hi = h0[o + 1] * Math.cos(ph) - h0[o] * Math.sin(ph) + h0[o + 2] * Math.sin(ph) + h0[o + 3] * Math.cos(ph);
        const a = ((kx * px + kz * pz) * L) / N;
        const re = hr * Math.cos(a) - hi * Math.sin(a), im = hr * Math.sin(a) + hi * Math.cos(a);
        h += re;
        dx += -im * ((CHOPPINESS * kx) / k);
        sz += -im * kz;
      }
      const o = (pz * N + px) * 4;
      expect(c.displacement[o + 1]).toBeCloseTo(h, 4);
      expect(c.displacement[o]).toBeCloseTo(dx, 4);
      expect(c.derivatives[o + 1]).toBeCloseTo(sz, 4);
    }
  });

  it('produit une mer agitée : hauteur significative de 1,5 à 3,5 m', () => {
    const c = new CpuCascade(64, 211.3, initialSpectrum(64, [211.3], 0, ROUGH_SEA));
    let sum = 0, n = 0;
    for (const t of [0, 20, 40, 60]) {
      c.update(t);
      for (let i = 1; i < c.displacement.length; i += 4) { sum += c.displacement[i] ** 2; n++; }
    }
    const hs = 4 * Math.sqrt(sum / n);
    expect(hs).toBeGreaterThan(1.5);
    expect(hs).toBeLessThan(3.5);
  });
});

it('pave la mer sans trou ni recouvrement', () => {
  const tiles = selectTiles(12, 2, 50, 8, 24);
  let area = 0;
  for (let i = 0; i < tiles.count; i++) area += tiles.data[i * 4 + 2] ** 2;
  expect(area).toBe(1024 ** 2);
  expect(tiles.count).toBeLessThan(400);
});

it('la sonde suit la surface simulée', () => {
  const N = 32, L = 151.3, t = 12.3;
  const sim = new CpuCascade(N, L, initialSpectrum(N, [L], 0, ROUGH_SEA));
  sim.update(t);
  const probe = new WaveProbe(N, [L], 600);
  let err = 0, size = 0;
  for (let y = 0; y < N; y += 3) for (let x = 0; x < N; x += 3) {
    const o = (y * N + x) * 4;
    probe.sum((x * L) / N, (y * L) / N, t).forEach((v, i) => {
      err += (v - sim.displacement[o + i]) ** 2;
      size += sim.displacement[o + i] ** 2;
    });
  }
  expect(Math.sqrt(err / size)).toBeLessThan(0.05);
});
