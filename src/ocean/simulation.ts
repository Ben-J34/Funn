import * as THREE from 'three/webgpu';
import {
  Fn, attributeArray, cos, float, floor, instancedArray, int, invocationLocalIndex, select, sin, sqrt, textureStore,
  uint, uniform, uvec2, vec2, vec4, workgroupArray, workgroupBarrier, workgroupId,
} from 'three/tsl';
import type { N as Node } from '../world/tsl';
import { CpuCascade } from './cpuFft';
import { CHOPPINESS, LOOP_SECONDS, ROUGH_SEA, bitReverse, initialSpectrum } from './spectrum';

export interface Cascade {
  L: number;
  /** Côté de la texture, pour choisir le niveau de mipmap. */
  N: number;
  /** (Dx, h, Dz, dDx/dz) */
  displacement: THREE.Texture;
  /** (dh/dx, dh/dz, dDx/dx, dDz/dz) */
  derivatives: THREE.Texture;
}

export interface Simulation {
  cascades: Cascade[];
  update(renderer: THREE.WebGPURenderer, time: number): void;
}

function setup(t: THREE.Texture): void {
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
}

/** FFT inverse radix-2 en mémoire de groupe, adaptée de web-ocean (MIT) en TSL. */
export function gpuSimulation(N: number, sizes: number[]): Simulation {
  const bits = Math.log2(N);
  const now: Node = uniform(0);
  const reversed: Node = attributeArray(bitReverse(N), 'uint');
  const kernels: Node[] = [];

  const cmul = (a: Node, b: Node): Node => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x)));
  const mulI = (a: Node): Node => vec2(a.y.negate(), a.x);

  /** Papillons : entrée déjà rangée en ordre binaire inversé. */
  const butterflies = (A: Node, B: Node, t: Node) => {
    for (let s = 0; s < bits; s++) {
      const half = 1 << s;
      const pos: Node = t.bitAnd(uint(half - 1)).toVar();
      const i0: Node = t.shiftRight(uint(s)).shiftLeft(uint(s + 1)).add(pos).toVar();
      const i1: Node = i0.add(uint(half)).toVar();
      const angle: Node = float(pos).mul(Math.PI / half).toVar();
      const w: Node = vec2(cos(angle), sin(angle)).toVar();
      for (const M of [A, B]) {
        const a: Node = M.element(i0).toVar(), b: Node = M.element(i1).toVar();
        const rot: Node = vec4(cmul(b.xy, w), cmul(b.zw, w)).toVar();
        M.element(i0).assign(a.add(rot));
        M.element(i1).assign(a.sub(rot));
      }
      workgroupBarrier();
    }
  };

  const cascades = sizes.map((L, index): Cascade => {
    const h0: Node = attributeArray(initialSpectrum(N, sizes, index, ROUGH_SEA), 'vec4');
    const bufA: Node = instancedArray(N * N, 'vec4');
    const bufB: Node = instancedArray(N * N, 'vec4');
    const displacement = new THREE.StorageTexture(N, N);
    const derivatives = new THREE.StorageTexture(N, N);
    setup(displacement);
    setup(derivatives);

    // Passe 1 : évolution du spectre puis FFT des lignes.
    const rows = Fn(() => {
      const A: Node = workgroupArray('vec4', N), B: Node = workgroupArray('vec4', N);
      const t: Node = invocationLocalIndex, y: Node = workgroupId.x;
      const load = (x: Node) => {
        const wave = (i: Node): Node => float(select(i.greaterThanEqual(uint(N / 2)), int(i).sub(N), int(i))).mul((2 * Math.PI) / L);
        const k: Node = vec2(wave(x), wave(y)).toVar();
        const kl: Node = k.length().max(1e-5).toVar();
        const w0 = (2 * Math.PI) / LOOP_SECONDS;
        const phase: Node = floor(sqrt(kl.mul(9.81).add(kl.mul(kl).mul(kl).mul(7.4e-5))).div(w0)).mul(w0).mul(now).toVar();
        const e: Node = vec2(cos(phase), sin(phase)).toVar();
        const a: Node = h0.element(y.mul(uint(N)).add(x)).toVar();
        const h: Node = cmul(a.xy, vec2(e.x, e.y.negate())).add(cmul(a.zw, e)).toVar();
        const ih: Node = mulI(h).toVar();
        const u: Node = k.div(kl).mul(CHOPPINESS).toVar();
        const slot: Node = reversed.element(x).toVar();
        A.element(slot).assign(vec4(ih.mul(u.x).add(mulI(ih.mul(u.y))), h.add(mulI(h.mul(u.x.mul(k.y).negate())))));
        B.element(slot).assign(vec4(ih.mul(k.x).add(mulI(ih.mul(k.y))), h.mul(u.x.mul(k.x).negate()).add(mulI(h.mul(u.y.mul(k.y).negate())))));
      };
      const x1: Node = t.add(uint(N / 2)).toVar();
      load(t);
      load(x1);
      workgroupBarrier();
      butterflies(A, B, t);
      for (const x of [t, x1]) {
        const i: Node = y.mul(uint(N)).add(x).toVar();
        bufA.element(i).assign(A.element(x));
        bufB.element(i).assign(B.element(x));
      }
    })() as Node;
    kernels.push(rows.compute([N, 1, 1], [N / 2]));

    // Passe 2 : FFT des colonnes, puis écriture des deux textures.
    const columns = Fn(() => {
      const A: Node = workgroupArray('vec4', N), B: Node = workgroupArray('vec4', N);
      const t: Node = invocationLocalIndex, x: Node = workgroupId.x;
      const y1: Node = t.add(uint(N / 2)).toVar();
      for (const y of [t, y1]) {
        const i: Node = y.mul(uint(N)).add(x).toVar(), slot: Node = reversed.element(y).toVar();
        A.element(slot).assign(bufA.element(i));
        B.element(slot).assign(bufB.element(i));
      }
      workgroupBarrier();
      butterflies(A, B, t);
      for (const y of [t, y1]) {
        const a: Node = A.element(y).toVar();
        textureStore(displacement, uvec2(x, y), vec4(a.x, a.z, a.y, a.w)).toWriteOnly();
        textureStore(derivatives, uvec2(x, y), B.element(y)).toWriteOnly();
      }
    })() as Node;
    kernels.push(columns.compute([N, 1, 1], [N / 2]));
    return { L, N, displacement, derivatives };
  });

  return {
    cascades,
    update(renderer, time) {
      now.value = time % LOOP_SECONDS;
      for (const k of kernels) renderer.compute(k);
    },
  };
}

/** Repli WebGL2 : 64², deux cascades, envoyées comme textures à chaque image. */
export function cpuSimulation(sizes: number[]): Simulation {
  const N = 64;
  const used = [sizes[0] > 180 ? 151.3 : sizes[0], 17.9];
  const parts = used.map((L, i) => {
    const sim = new CpuCascade(N, L, initialSpectrum(N, used, i, ROUGH_SEA));
    const make = () => {
      const t = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N);
      setup(t);
      return t;
    };
    return { sim, displacement: make(), derivatives: make() };
  });
  // Les navigateurs récents savent convertir d'un bloc, bien plus vite que valeur par valeur.
  const Half = (globalThis as { Float16Array?: new (b: ArrayBufferLike) => { set(from: Float32Array): void } }).Float16Array;
  const upload = (from: Float32Array, to: THREE.DataTexture) => {
    const out = to.image.data as unknown as Uint16Array;
    if (Half) new Half(out.buffer).set(from);
    else for (let i = 0; i < from.length; i++) out[i] = THREE.DataUtils.toHalfFloat(from[i]);
    to.needsUpdate = true;
  };
  return {
    cascades: parts.map((p) => ({ L: p.sim.L, N, displacement: p.displacement, derivatives: p.derivatives })),
    update(_renderer, time) {
      for (const p of parts) {
        p.sim.update(time % LOOP_SECONDS);
        upload(p.sim.displacement, p.displacement);
        upload(p.sim.derivatives, p.derivatives);
      }
    },
  };
}
