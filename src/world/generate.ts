import { fbm, noise, smoothstep } from '../core/noise';
import { isle, setIsle, visiting, type IsleId } from './isle';
import { WORLD_SIZE, calm, heightAt, jungle, meadow } from './terrain';

/**
 * Tout ce que l'île calcule de lourd au démarrage, en fonctions pures : ni Three.js ni page web.
 * `generate.worker.ts` les exécute dans des fils séparés, `forge()` sur place si les fils manquent.
 */
export type Job =
  /** RGBA. R : fBm large, G : fBm fin, B : mousse alvéolée, A : traînées. */
  | { kind: 'noise'; size: number }
  /** RGBA. Normale puis relief. */
  | { kind: 'sand'; size: number }
  /** Altitude, densité d'herbe (sous l'eau et au ras d'elle : calme, en négatif) et de jungle au centre des texels, trois nombres par texel. */
  | { kind: 'depth'; size: number }
  /** Altitudes aux sommets d'une grille de `size` mailles de côté. */
  | { kind: 'ground'; size: number };

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Normale (RGB) et relief (A) tirés d'une fonction de hauteur raccordable. */
function reliefMap(size: number, strength: number, heightOf: (u: number, v: number) => number): Uint8Array {
  const h = new Float32Array(size * size), out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = heightOf(x / size, y / size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  const k = (strength * size) / 256;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k;
      const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      out[i] = byte(dx * l * 0.5 + 0.5);
      out[i + 1] = byte(dy * l * 0.5 + 0.5);
      out[i + 2] = byte(l * 0.5 + 0.5);
      out[i + 3] = byte(at(x, y));
    }
  }
  return out;
}

/** Sable : rides du vent qui serpentent et se rejoignent, puis le grain. */
function sandHeight(u: number, v: number): number {
  const warp = fbm(u * 3, v * 3, 5, 3, 3) * 1.5 + fbm(u * 9, v * 9, 8, 2, 9) * 0.35;
  const wave = 0.5 + 0.5 * Math.sin((v * 22 + warp) * Math.PI * 2);
  const strength = 0.35 + 0.65 * smoothstep(-0.25, 0.3, fbm(u * 4, v * 4, 12, 2, 4));
  // Crête plus aiguë que le creux, comme une vraie ride.
  return 0.42 + 0.3 * (wave ** 1.6 - 0.4) * strength + 0.14 * fbm(u * 16, v * 16, 2, 3, 16) + 0.1 * noise(u * 128, v * 128, 6, 128);
}

/** Écume : grandes nappes déchirées et petites bulles (motif adapté de web-ocean, MIT). */
function foam(u: number, v: number): number {
  const wx = fbm(u * 5, v * 5, 1, 2, 5), wy = fbm(u * 5, v * 5, 4, 2, 5);
  const sheet = smoothstep(-0.12, 0.08, fbm(u * 10 + wx * 1.4, v * 10 + wy * 1.4, 6, 4, 10));
  const holes = smoothstep(-0.16, 0.06, fbm(u * 28 + wx, v * 28 + wy, 8, 3, 28));
  return sheet * (0.45 + 0.55 * holes);
}

function noiseMap(S: number): Uint8Array {
  const n = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = (y * S + x) * 4;
      n[i] = byte(0.5 + 0.7 * fbm(u * 4, v * 4, 0, 6, 4));
      n[i + 1] = byte(0.5 + 0.7 * fbm(u * 24, v * 24, 2, 4, 24));
      n[i + 2] = byte(foam(u, v));
      n[i + 3] = byte(0.5 + 0.7 * fbm(u * 4, v * 32, 5, 1, 4) + 0.2 * noise(u * 64, v * 64, 3, 64));
    }
  }
  return n;
}

function survey(points: number, at: (i: number) => number): Float32Array {
  const h = new Float32Array(points * points);
  for (let j = 0; j < points; j++) for (let i = 0; i < points; i++) h[j * points + i] = heightAt(at(i), at(j));
  return h;
}

function relief(size: number): Float32Array {
  const out = new Float32Array(size * size * 3), at = (i: number) => ((i + 0.5) / size - 0.5) * WORLD_SIZE;
  for (let j = 0, k = 0; j < size; j++) {
    for (let i = 0; i < size; i++, k += 3) {
      out[k] = heightAt(at(i), at(j));
      // Le calme déborde un peu sur le rivage : la nappe d'eau y monte aussi peu que devant.
      out[k + 1] = (out[k] < 0.6 && -calm(at(i), at(j))) || meadow(at(i), at(j), out[k]);
      out[k + 2] = jungle(at(i), at(j), out[k]);
    }
  }
  return out;
}

/** Un fil séparé ne sait pas quelle île est chargée : on le lui dit. */
export interface Order { job: Job; isle: IsleId; seed: number }
export function obey({ job, isle: id, seed }: Order): Uint8Array | Float32Array {
  setIsle(id, seed);
  return generate(job);
}

export function generate(job: Job): Uint8Array | Float32Array {
  const { size } = job;
  switch (job.kind) {
    case 'noise': return noiseMap(size);
    case 'sand': return reliefMap(size, 7, sandHeight);
    case 'depth': return relief(size);
    case 'ground': return survey(size + 1, (i) => (i / size - 0.5) * WORLD_SIZE);
  }
}

/** Répartit les tâches entre quelques fils, dans l'ordre donné. */
export function forge(jobs: readonly Job[]): Promise<Uint8Array | Float32Array>[] {
  const results = jobs.map(() => {
    let done!: (v: Uint8Array | Float32Array) => void;
    return { promise: new Promise<Uint8Array | Float32Array>((r) => (done = r)), done };
  });
  let next = 0, busy = Math.max(1, Math.min(jobs.length, (navigator.hardwareConcurrency || 2) - 1, 4));
  const run = (): void => {
    let current = -1;
    const worker = new Worker(new URL('./generate.worker.ts', import.meta.url), { type: 'module' });
    const feed = () => {
      if (next >= jobs.length) return worker.terminate();
      current = next++;
      worker.postMessage({ job: jobs[current], isle: isle.id, seed: isle.seed });
    };
    worker.onmessage = (e: MessageEvent<Uint8Array | Float32Array>) => {
      results[current].done(e.data);
      feed();
    };
    // Fil refusé (politique du navigateur, réseau) : on calcule ici plutôt que d'attendre pour rien.
    worker.onerror = () => {
      worker.terminate();
      if (current >= 0) results[current].done(generate(jobs[current]));
      while (next < jobs.length) {
        const i = next++;
        results[i].done(generate(jobs[i]));
      }
    };
    feed();
  };
  while (busy--) run();
  return results.map((r) => r.promise);
}

/** Le relief d'une île quelconque, pour sa carte : dans un fil à part, sans toucher à celle qui est chargée. */
export function sketch(id: IsleId, seed: number, size: number): Promise<Float32Array> {
  const job: Job = { kind: 'depth', size };
  return new Promise((done) => {
    const here = () => done(visiting(id, seed, () => generate(job)) as Float32Array);
    let worker: Worker;
    try {
      worker = new Worker(new URL('./generate.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return here();
    }
    worker.onmessage = (e: MessageEvent<Float32Array>) => {
      worker.terminate();
      done(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      here();
    };
    worker.postMessage({ job, isle: id, seed });
  });
}
