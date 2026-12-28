import * as THREE from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { PROPERTIES, type Property } from '../craft/matter';
import type { N } from './tsl';

/** Ce que l'île montre d'elle-même une fois éveillée : lu par le ciel, la mer, le sol et les pierres. Sans autre dépendance. */

/** Force de chaque don, de 0 à 1. */
export const force = Object.fromEntries(PROPERTIES.map((k) => [k, uniform(0)])) as Record<Property, N>;
/** Lueur de l'âge en cours : une teinte par âge, jamais deux fois la même, du vert d'eau au violet, ou d'ambre. */
export const hue: N = uniform(new THREE.Vector3(0.08, 0.75, 0.6));

export function ageHue(age: number): THREE.Color {
  const f = (0.31 + age * 0.382) % 1;
  return new THREE.Color().setHSL(f < 0.84 ? 0.28 + f * 0.56 : 0.07 + (f - 0.84) * 0.35, 0.62, 0.42, THREE.LinearSRGBColorSpace);
}

/** Neuf pierres et la dalle : éclat, accord avec l'objet tenu, constance (1 : éveillée, elle ne bat plus). */
export const seats = Array.from({ length: 10 }, () => new THREE.Vector4(0.12, 0, 0, 0));
export const seatState: N = uniformArray(seats, 'vec4');
