import type * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FORE, HEAD, HIND, LEG, TAIL, WING, end, loft, lump, wings, type Joint, type Ring, type Tint } from './beasts';

/** Seconde moitié du bestiaire : mêmes outils et mêmes attitudes que `beasts.ts`, aucune matière de plus. */

/** Cerf roux, ou sa biche : hautes pattes, long cou, croupe pâle. Seul le mâle porte des bois. */
export function deer(stag = true): THREE.BufferGeometry {
  const coat = 0x8a6546, pale = 0xdcc7a4, dark = 0x3c2618, neck: Joint = [0, 0.93, 0.36, HEAD], thick = stag ? 1.15 : 0.92;
  const trunk: Ring[] = [[0, 0.98, -0.52, 0.085, 0.11], [0, 0.96, -0.42, 0.14, 0.185], [0, 0.91, -0.18, 0.165, 0.215], [0, 0.9, 0.1, 0.165, 0.23], [0, 0.94, 0.34, 0.12, 0.185]];
  const parts = [
    loft([end(trunk[0], -0.045), ...trunk, end(trunk[4], 0.09, 0.02)], (up, t) => (t < 0.13 ? pale : up > 0.92 ? 0x644732 : up < -0.6 ? pale : coat), undefined, 18),
    loft([[0, 0.88, 0.24, 0.075 * thick, 0.11 * thick], [0, 1, 0.37, 0.095 * thick, 0.13 * thick], [0, 1.18, 0.48, 0.068 * thick, 0.095 * thick], [0, 1.34, 0.55, 0.05, 0.062], [0, 1.4, 0.57, 0.003, 0.003]], (up) => (up < -0.75 ? pale : stag ? 0x6d4e36 : coat), neck, 14),
    loft([[0, 1.36, 0.49, 0.004, 0.004], [0, 1.385, 0.525, 0.054, 0.056], [0, 1.37, 0.61, 0.058, 0.063], [0, 1.325, 0.72, 0.04, 0.046], [0, 1.285, 0.81, 0.03, 0.031], [0, 1.275, 0.84, 0.024, 0.023], [0, 1.273, 0.846, 0.002, 0.002]], (up, t) => (t > 0.9 ? 0x17100c : up < -0.6 ? pale : coat), neck, 14),
    loft([[0, 1.02, -0.55, 0.028, 0.02], [0, 0.97, -0.6, 0.03, 0.016], [0, 0.89, -0.61, 0.002, 0.002]], (up) => (up > 0 ? coat : pale), undefined, 8, 3),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(coat, 0.066, 0.014, 0.034, s * 0.108, 1.405, 0.53, 0.35, 10, neck), lump(pale, 0.046, 0.009, 0.022, s * 0.108, 1.404, 0.541, 0.35, 8, neck), lump(0x120d09, 0.011, 0.015, 0.016, s * 0.052, 1.375, 0.645, 0, 8, neck));
    if (stag) {
      const horn = (rings: Ring[]) => parts.push(loft(rings, (_, t) => (t > 0.8 ? 0xcdbb98 : Math.sin(t * 40) > 0 ? 0x6b5238 : 0x59422c), neck, 7, 4));
      // Une perche courbée vers l'arrière puis vers l'avant, et trois andouillers.
      horn([[s * 0.03, 1.42, 0.53, 0.02, 0.02], [s * 0.1, 1.55, 0.47, 0.017, 0.017], [s * 0.2, 1.7, 0.42, 0.015, 0.015], [s * 0.25, 1.87, 0.45, 0.011, 0.011], [s * 0.22, 2.02, 0.52, 0.001, 0.001]]);
      horn([[s * 0.045, 1.45, 0.52, 0.012, 0.012], [s * 0.07, 1.48, 0.62, 0.01, 0.01], [s * 0.085, 1.57, 0.7, 0.001, 0.001]]);
      horn([[s * 0.16, 1.63, 0.44, 0.012, 0.012], [s * 0.19, 1.68, 0.54, 0.009, 0.009], [s * 0.2, 1.77, 0.61, 0.001, 0.001]]);
      horn([[s * 0.24, 1.83, 0.44, 0.011, 0.011], [s * 0.3, 1.9, 0.38, 0.008, 0.008], [s * 0.34, 2, 0.35, 0.001, 0.001]]);
    }
    for (const [z, part, y] of [[0.28, FORE, 0.82], [-0.4, HIND, 0.84]] as const) {
      const x = s * 0.082, k = part === HIND ? -0.09 : 0.005;
      parts.push(loft([[x, y + 0.12, z, 0.026, 0.05], [x, y, z, 0.05, part === HIND ? 0.105 : 0.07], [x, y - 0.24, z + 0.015, 0.03, 0.045], [x, 0.44, z + k, 0.019, 0.026], [x, 0.2, z + k * 0.75, 0.014, 0.017], [x, 0.09, z + k * 0.65 + 0.008, 0.02, 0.025], [x, 0, z + k * 0.6 + 0.02, 0.021, 0.034], [x, 0, z + k * 0.6 + 0.02, 0.002, 0.002]],
        (_, t) => (t > 0.86 ? 0x14100d : t > 0.55 ? dark : coat), [x, y, z, part], 10, 3));
    }
  }
  return mergeGeometries(parts);
}

/** Renard : bas sur pattes, une queue aussi longue que lui, le bout blanc. */
export function fox(): THREE.BufferGeometry {
  const coat = 0xa86a42, white = 0xe8dfd0, black = 0x1d1512, neck: Joint = [0, 0.35, 0.17, HEAD];
  const trunk: Ring[] = [[0, 0.36, -0.24, 0.045, 0.055], [0, 0.345, -0.18, 0.07, 0.085], [0, 0.335, -0.04, 0.072, 0.088], [0, 0.34, 0.1, 0.075, 0.1], [0, 0.36, 0.19, 0.055, 0.075]];
  const parts = [
    loft([end(trunk[0], -0.02), ...trunk, end(trunk[4], 0.04, 0.02)], (up) => (up < -0.72 ? white : coat), undefined, 14),
    loft([[0, 0.34, 0.13, 0.04, 0.055], [0, 0.4, 0.22, 0.05, 0.06], [0, 0.445, 0.27, 0.04, 0.042], [0, 0.46, 0.29, 0.002, 0.002]], (up) => (up < -0.2 ? white : coat), neck, 12),
    loft([[0, 0.455, 0.225, 0.003, 0.003], [0, 0.46, 0.25, 0.05, 0.044], [0, 0.453, 0.3, 0.048, 0.042], [0, 0.435, 0.35, 0.024, 0.023], [0, 0.425, 0.41, 0.014, 0.014], [0, 0.425, 0.425, 0.002, 0.002]], (up, t) => (t > 0.94 ? black : up < -0.15 ? white : coat), neck, 14),
    // La queue, touffue, tenue presque à l'horizontale.
    loft([[0, 0.375, -0.24, 0.018, 0.018], [0, 0.35, -0.33, 0.042, 0.042], [0, 0.31, -0.46, 0.056, 0.056], [0, 0.29, -0.58, 0.046, 0.046], [0, 0.295, -0.68, 0.003, 0.003]], (_, t) => (t > 0.76 ? white : coat), undefined, 12),
  ];
  for (const s of [-1, 1]) {
    parts.push(loft([[s * 0.03, 0.49, 0.262, 0.02, 0.012], [s * 0.037, 0.53, 0.262, 0.015, 0.008], [s * 0.043, 0.572, 0.262, 0.001, 0.001]], (_, t) => (t > 0.5 ? black : coat), neck, 8, 3), lump(0x0c0907, 0.006, 0.008, 0.008, s * 0.03, 0.462, 0.332, 0, 7, neck));
    for (const [z, part, y] of [[0.14, FORE, 0.3], [-0.18, HIND, 0.31]] as const) {
      const x = s * 0.042, k = part === HIND ? -0.03 : 0;
      parts.push(loft([[x, y + 0.04, z, 0.014, 0.026], [x, y, z, 0.026, part === HIND ? 0.05 : 0.034], [x, y - 0.1, z + 0.004, 0.015, 0.02], [x, 0.1, z + k, 0.011, 0.013], [x, 0.02, z + k * 0.6 + 0.008, 0.013, 0.02], [x, 0, z + k * 0.6 + 0.012, 0.012, 0.022], [x, 0, z + k * 0.6 + 0.012, 0.001, 0.001]],
        (_, t) => (t > 0.42 ? black : coat), [x, y, z, part], 9, 3));
    }
  }
  return mergeGeometries(parts);
}

/** Faisan : la tête verte et rouge, la queue plus longue que le corps. L'origine est au milieu du corps. */
export const PHEASANT_LEGS = 0.2;
export function pheasant(): THREE.BufferGeometry {
  const neck: Joint = [0, 0.04, 0.12, HEAD], barred: Tint = (up, t) => (up < -0.5 ? 0x5a2c18 : Math.sin(t * 55) > 0.35 ? 0x4a2a1a : 0xa8602c);
  const parts = [
    loft([[0, 0.03, -0.24, 0.01, 0.008], [0, 0.015, -0.17, 0.055, 0.045], [0, 0, -0.04, 0.09, 0.09], [0, 0.015, 0.08, 0.078, 0.085], [0, 0.045, 0.16, 0.035, 0.04], [0, 0.05, 0.18, 0.002, 0.002]], barred, undefined, 16),
    loft([[0, 0.04, 0.09, 0.04, 0.05], [0, 0.11, 0.15, 0.036, 0.04], [0, 0.18, 0.165, 0.027, 0.028], [0, 0.22, 0.175, 0.002, 0.002]], (_, t) => (t < 0.36 ? 0x8a4020 : t < 0.5 ? 0xe6e2d6 : 0x1c5a48), neck, 12),
    loft([[0, 0.21, 0.13, 0.002, 0.002], [0, 0.215, 0.15, 0.028, 0.026], [0, 0.21, 0.185, 0.026, 0.025], [0, 0.2, 0.215, 0.009, 0.01], [0, 0.192, 0.24, 0.002, 0.002]], (up, t) => (t > 0.68 ? 0xc9b98a : Math.abs(up) < 0.6 && t > 0.3 ? 0xb3261e : 0x1c5a48), neck, 12),
    // Les longues plumes de la queue, barrées.
    loft([[0, 0.04, -0.19, 0.03, 0.014], [0, 0.07, -0.34, 0.03, 0.008], [0, 0.085, -0.52, 0.018, 0.005], [0, 0.08, -0.72, 0.002, 0.002]], (_, t) => (Math.sin(t * 75) > 0.5 ? 0x33211a : 0xb98a52), undefined, 8, 7),
    ...wings(0x9a5a2c, 0x7d5230, 0x4a3424, 0.095),
  ];
  for (const s of [-1, 1]) {
    const x = s * 0.035, hip: Joint = [x, -0.05, 0, LEG];
    parts.push(lump(0x0b0a08, 0.004, 0.006, 0.006, s * 0.026, 0.216, 0.185, 0, 6, neck));
    parts.push(loft([[x, -0.04, 0, 0.022, 0.03], [x, -0.1, 0.005, 0.012, 0.014], [x, -0.17, 0, 0.006, 0.006], [x, -0.196, 0.01, 0.006, 0.006], [x, -PHEASANT_LEGS, 0.012, 0.001, 0.001]], (_, t) => (t < 0.35 ? 0xa8602c : 0x8a7f70), hip, 7, 3), lump(0x8a7f70, 0.018, 0.004, 0.034, x, -0.197, 0.02, 0, 7, hip));
  }
  return mergeGeometries(parts);
}

/** Ara : rouge, le bras de l'aile jaune, la main bleue, et une traîne. */
export function macaw(): THREE.BufferGeometry {
  const red = 0xa8382c, parts = [
    lump(red, 0.075, 0.075, 0.2, 0, 0, 0), lump(red, 0.056, 0.058, 0.07, 0, 0.035, 0.2), lump(0xece4d4, 0.05, 0.034, 0.04, 0, 0.03, 0.235), lump(0x2a2320, 0.022, 0.036, 0.04, 0, 0.012, 0.275, 0.4),
    loft([[0, 0, -0.12, 0.05, 0.03], [0, -0.005, -0.3, 0.036, 0.014], [0, -0.01, -0.5, 0.022, 0.008], [0, -0.01, -0.72, 0.002, 0.002]], (_, t) => (t > 0.55 ? 0x1f56a8 : red), undefined, 8, 4),
  ];
  for (const s of [-1, 1]) {
    const j: Joint = [0, 0, 0, WING];
    parts.push(lump(red, 0.22, 0.014, 0.075, s * 0.22, 0.004, 0.03, 0, 14, j), lump(0xe0a81e, 0.2, 0.012, 0.05, s * 0.27, 0, -0.045, 0, 12, j), lump(0x2560b4, 0.23, 0.01, 0.07, s * 0.57, 0, -0.045, 0, 14, j), lump(0x183f86, 0.08, 0.008, 0.035, s * 0.79, 0, -0.08, 0, 10, j));
    parts.push(lump(0x0b0a08, 0.006, 0.009, 0.009, s * 0.05, 0.05, 0.235, 0, 6));
  }
  return mergeGeometries(parts);
}

/** L'iguane est modelé à sa taille, puis ramené à celle du lézard, dont il a les gestes : l'image le grandit d'autant. */
export const IGUANA = 4.2;
export function iguana(): THREE.BufferGeometry {
  const skin = 0x6f8256, dark = 0x3f4b36, pale = 0xb9b487, tail: Joint = [0, 0, 0, TAIL];
  const scaly: Tint = (up, _t, x, _y, z) => (up < -0.5 ? pale : Math.sin(z * 46 + x * 9) > 0.55 ? dark : skin);
  const parts = [
    loft([[0, 0.12, -0.26, 0.05, 0.05], [0, 0.125, -0.15, 0.08, 0.068], [0, 0.125, 0, 0.092, 0.075], [0, 0.135, 0.14, 0.072, 0.064], [0, 0.165, 0.24, 0.046, 0.046], [0, 0.19, 0.29, 0.044, 0.042], [0, 0.185, 0.35, 0.036, 0.034], [0, 0.175, 0.4, 0.022, 0.02], [0, 0.172, 0.415, 0.002, 0.002]], scaly, undefined, 14),
    loft([[0, 0.125, -0.2, 0.052, 0.05], [0, 0.1, -0.36, 0.034, 0.034], [0, 0.055, -0.56, 0.02, 0.02], [0, 0.028, -0.8, 0.011, 0.011], [0, 0.02, -1, 0.001, 0.001]], (_, t) => (Math.sin(t * 44) > 0.2 ? dark : skin), tail, 9, 5),
    // Le fanon sous la gorge.
    lump(pale, 0.008, 0.044, 0.04, 0, 0.125, 0.29, 0.2, 10),
  ];
  // La crête d'épines, de la nuque aux reins.
  for (let i = 0; i < 15; i++) parts.push(lump(0x8d8a62, 0.0045, 0.034 - Math.abs(i - 4) * 0.0018, 0.009, 0, 0.226 - Math.max(0, i - 2) * 0.0035 + (i < 3 ? 0.01 : 0), 0.24 - i * 0.032, -0.35, 6));
  for (const s of [-1, 1]) {
    parts.push(lump(0x14100a, 0.006, 0.009, 0.01, s * 0.039, 0.2, 0.325, 0, 7), lump(0xc9b98a, 0.004, 0.015, 0.015, s * 0.043, 0.17, 0.3, 0, 8));
    for (const [z, k] of [[0.14, 0.05], [-0.18, -0.02]] as const) {
      const j: Joint = [0, (s > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI), 0, LEG];
      parts.push(loft([[s * 0.05, 0.12, z, 0.026, 0.026], [s * 0.13, 0.115, z - 0.02, 0.022, 0.024], [s * 0.165, 0.05, z + k * 0.4, 0.014, 0.014], [s * 0.18, 0.012, z + k, 0.018, 0.012], [s * 0.19, 0.006, z + k + 0.05, 0.02, 0.005], [s * 0.19, 0.005, z + k + 0.07, 0.002, 0.002]], () => skin, j, 8, 3));
    }
  }
  return mergeGeometries(parts).scale(1 / IGUANA, 1 / IGUANA, 1 / IGUANA);
}

/** Phoque : un fuseau gris tacheté, couché sur le ventre. Il ondule comme le dauphin, et lève la tête. */
export function seal(): THREE.BufferGeometry {
  const spotted: Tint = (up, _t, x, y, z) => (up < -0.45 ? 0xb9b2a2 : Math.sin(x * 47 + z * 31) * Math.sin(y * 39 - z * 23) > 0.45 ? 0x45433f : 0x77736a), neck: Joint = [0, 0.2, 0.36, HEAD];
  const parts = [
    loft([[0, 0.07, -0.78, 0.003, 0.003], [0, 0.085, -0.7, 0.075, 0.06], [0, 0.14, -0.45, 0.16, 0.135], [0, 0.2, -0.1, 0.235, 0.2], [0, 0.205, 0.2, 0.215, 0.2], [0, 0.225, 0.42, 0.135, 0.145], [0, 0.24, 0.5, 0.003, 0.003]], spotted, undefined, 18),
    loft([[0, 0.2, 0.3, 0.13, 0.13], [0, 0.25, 0.46, 0.115, 0.12], [0, 0.3, 0.56, 0.11, 0.108], [0, 0.305, 0.65, 0.085, 0.082], [0, 0.285, 0.73, 0.05, 0.048], [0, 0.28, 0.76, 0.003, 0.003]], (up, t) => (t > 0.95 ? 0x15120f : up < -0.5 ? 0xb9b2a2 : 0x77736a), neck, 16),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(0x0a0908, 0.014, 0.02, 0.02, s * 0.075, 0.335, 0.65, 0, 9, neck), lump(0xb9b2a2, 0.026, 0.022, 0.028, s * 0.022, 0.268, 0.735, 0, 9, neck));
    parts.push(lump(0x55524b, 0.13, 0.018, 0.075, 0, 0, 0, 0, 12).rotateZ(s * -0.45).rotateY(s * 0.6).translate(s * 0.25, 0.08, 0.16));
    parts.push(lump(0x55524b, 0.05, 0.014, 0.13, 0, 0, 0, 0, 12).rotateY(s * -0.35).translate(s * 0.07, 0.065, -0.86));
  }
  return mergeGeometries(parts);
}

/** Bernard-l'ermite, taillé comme un crabe : une coquille en spirale, portée de travers. */
export function hermit(): THREE.BufferGeometry {
  const limb = 0xb0522e, parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const k = 0.74 ** i, a = i * 1.15;
    parts.push(lump(i % 2 ? 0xc9b08a : 0xa98860, 0.082 * k, 0.08 * k, 0.075 * k, Math.sin(a) * 0.016 * k + (1 - k) * 0.035, 0.098 + (1 - k) * 0.075, -0.03 - (1 - k) * 0.115, 0, 14));
  }
  parts.push(lump(limb, 0.04, 0.026, 0.045, 0, 0.05, 0.055, 0, 10));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const j: Joint = [0, i * Math.PI + (s > 0 ? 0 : Math.PI), 0, LEG], z = 0.075 - i * 0.045;
      parts.push(loft([[s * 0.03, 0.05, z, 0.011, 0.011], [s * 0.1, 0.075, z + 0.02, 0.009, 0.009], [s * 0.15, 0.004, z + 0.035, 0.003, 0.003]], () => limb, j, 7, 3));
    }
    parts.push(lump(limb, 0.02 + (s > 0 ? 0.012 : 0), 0.02 + (s > 0 ? 0.008 : 0), 0.038, s * 0.05, 0.045, 0.115, 0, 10), lump(limb, 0.0035, 0.024, 0.0035, s * 0.017, 0.088, 0.08, 0.2, 6), lump(0x0c0a08, 0.0075, 0.0075, 0.0075, s * 0.017, 0.112, 0.085, 0, 7));
  }
  return mergeGeometries(parts);
}

/** Baleine à bosse, au sixième de sa taille : la gorge plissée, de très longues nageoires, la caudale à plat. */
export const WHALE = 6;
export function whale(): THREE.BufferGeometry {
  const back = 0x27313a, throat: Tint = (up, t, x) => (up < -0.25 ? (t > 0.45 && Math.sin(x * 160) > 0.2 ? 0x8d9596 : 0xc4c8c4) : back);
  const parts = [
    loft([[0, 0.02, -0.98, 0.018, 0.03], [0, 0.015, -0.8, 0.04, 0.06], [0, 0.005, -0.5, 0.11, 0.12], [0, -0.01, -0.1, 0.19, 0.19], [0, -0.02, 0.28, 0.205, 0.195], [0, -0.01, 0.6, 0.165, 0.14], [0, 0.005, 0.84, 0.09, 0.07], [0, 0.005, 0.95, 0.004, 0.004]], throat, undefined, 24, 6),
    loft([[0, 0.09, -0.36, 0.016, 0.09], [0, 0.15, -0.43, 0.01, 0.05], [0, 0.175, -0.49, 0.001, 0.003]], () => back, undefined, 8),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(back, 0.17, 0.012, 0.07, s * 0.15, 0, 0, 0, 14).rotateY(s * 0.42).translate(0, 0.02, -1.02));
    parts.push(lump(0xb9bebb, 0.25, 0.014, 0.05, s * 0.23, 0, 0, 0, 14).rotateY(s * 0.75).rotateZ(s * -0.45).translate(s * 0.13, -0.08, 0.34), lump(0x0b0d0f, 0.007, 0.009, 0.012, s * 0.158, -0.02, 0.6, 0, 7));
  }
  return mergeGeometries(parts);
}
