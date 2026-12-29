import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, mix, normalLocal, positionGeometry, select, sin, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from '../core/noise';
import type { N } from './tsl';

/**
 * Articulations. Chaque sommet porte le numéro de son membre (`joint.w`) et son pivot (`joint.xyz`) ;
 * l'attitude de la bête tient en quatre nombres, `userData.pose`, lus par le vertex shader.
 * Une bête reste donc un seul maillage, un seul appel de dessin.
 */
export const BODY = 0, HEAD = 1, EAR = 2, FORE = 3, HIND = 4, LEG = 5, CLAW = 6, WING = 7, TAIL = 8;
/** Nuque du lapin : la tête et les oreilles tournent autour. */
const NAPE: [number, number, number] = [0, 0.18, 0.075];

const pose: N = (uniform(new THREE.Vector4()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }, self: { value: THREE.Vector4 }) => {
  if (object.userData.pose) self.value.copy(object.userData.pose);
});

/** Rotation de (y, z) autour de l'axe x. */
const pitchYZ = (v: N, a: N): N => vec3(v.x, v.y.mul(cos(a)).sub(v.z.mul(sin(a))), v.y.mul(sin(a)).add(v.z.mul(cos(a))));

/** Lapin : pose = (tête, oreilles, pattes avant, pattes arrière), en radians. */
export const rabbitPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w;
  const p: N = vec3(positionGeometry).toVar(), n: N = vec3(normalLocal).toVar();
  const own: N = select(part.equal(EAR), pose.y, select(part.equal(FORE), pose.z, select(part.equal(HIND), pose.w, float(0))));
  p.assign(j.xyz.add(pitchYZ(p.sub(j.xyz), own)));
  n.assign(pitchYZ(n, own));
  const nod: N = select(part.equal(HEAD).or(part.equal(EAR)), pose.x, float(0)), nape: N = vec3(...NAPE);
  p.assign(nape.add(pitchYZ(p.sub(nape), nod)));
  (normalLocal as N).assign(pitchYZ(n, nod));
  return p;
})();

/** Crabe : pose = (phase de marche, ampleur, pinces levées, -). Les pattes voisines alternent. */
export const crabPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w, p: N = vec3(positionGeometry).toVar();
  const reach: N = p.x.abs().sub(0.07).max(0).mul(9);
  const beat: N = pose.x.add(j.y);
  const step: N = vec3(cos(beat).mul(0.022), sin(beat).max(0).mul(0.026), 0).mul(reach.min(1)).mul(pose.y);
  p.addAssign(select(part.equal(LEG), step, vec3(0)));
  const raise: N = p.z.sub(0.045).max(0).mul(pose.z);
  p.addAssign(select(part.equal(CLAW), vec3(0, raise.mul(0.8), raise.mul(-0.25)), vec3(0)));
  return p;
})();

/** Oiseau en vol : pose = (battement du bras, retard de la main, ailes repliées, cou). L'aile plie, elle ne pivote pas d'un bloc. */
export const gullPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), p: N = vec3(positionGeometry).toVar();
  const shut: N = select(j.w.equal(WING), pose.z, float(0));
  // Repliées, les ailes se couchent le long du corps.
  p.assign(mix(p, vec3(p.x.mul(0.065).add(p.x.sign().mul(0.052)), p.y.add(0.03), p.z.sub(p.x.abs().mul(0.28))), shut));
  const span: N = p.x.abs(), hand: N = span.sub(0.4).max(0);
  p.addAssign(select(j.w.equal(WING), vec3(0, span.mul(pose.x).add(hand.mul(pose.y)), 0), vec3(0)));
  // Un cou qui plonge ; de longues pattes qui traînent derrière le vol.
  const bend: N = select(j.w.equal(HEAD), pose.w, select(j.w.equal(LEG), float(1).sub(pose.z).mul(1.45), float(0)));
  p.assign(j.xyz.add(pitchYZ(p.sub(j.xyz), bend)));
  return p;
})();

/** Lézard : pose = (phase de marche, ampleur, -, -). Le corps ondule d'un bloc, les pattes suivent. */
export const lizardPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), p: N = vec3(positionGeometry).toVar();
  const supple: N = select(j.w.equal(TAIL), float(0.02), float(0.008)), wave: N = sin(pose.x.add(p.z.mul(24))).mul(pose.y).mul(supple);
  const stepping: N = select(j.w.equal(LEG), sin(pose.x.add(j.y)).mul(0.016).mul(pose.y), float(0));
  p.addAssign(vec3(wave, 0, stepping));
  return p;
})();

/** Pièce de corps : une sphère étirée, teintée et légèrement tachetée. */
export function lump(color: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, tilt = 0, detail = 12, joint: [number, number, number, number] = [0, 0, 0, BODY]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, detail, Math.max(5, detail - 4)).scale(sx, sy, sz);
  if (tilt) g.rotateX(tilt);
  g.translate(x, y, z);
  const c = new THREE.Color(color), p = g.attributes.position, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + 0.55 * fbm(p.getX(i) * 22, p.getY(i) * 22, p.getZ(i) * 22, 3);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(p.count * 4).map((_, i) => joint[i % 4]), 4));
  return g;
}

export function rabbit(): THREE.BufferGeometry {
  const fur = 0x7d6a54, pale = 0xb9a88f, dark = 0x14100d;
  const head: [number, number, number, number] = [...NAPE, HEAD];
  const parts = [
    lump(fur, 0.085, 0.095, 0.15, 0, 0.13, -0.03, -0.15, 16),
    lump(fur, 0.075, 0.09, 0.09, 0, 0.125, -0.1),
    lump(fur, 0.05, 0.055, 0.07, 0, 0.225, 0.13, 0.2, 14, head),
    lump(pale, 0.032, 0.028, 0.03, 0, 0.205, 0.185, 0, 12, head),
    lump(0xe6dcc8, 0.04, 0.046, 0.032, 0, 0.168, -0.192),
    lump(pale, 0.055, 0.06, 0.06, 0, 0.12, 0.07),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(fur, 0.018, 0.075, 0.011, s * 0.024, 0.325, 0.095, -0.3, 12, [0, 0.265, 0.115, EAR]), lump(dark, 0.009, 0.01, 0.01, s * 0.044, 0.24, 0.155, 0, 7, head));
    parts.push(lump(fur, 0.034, 0.055, 0.07, s * 0.065, 0.08, -0.09, 0, 12, [0, 0.1, -0.11, HIND]), lump(pale, 0.02, 0.014, 0.065, s * 0.062, 0.014, -0.05, 0, 12, [0, 0.1, -0.11, HIND]), lump(fur, 0.017, 0.055, 0.02, s * 0.038, 0.05, 0.085, 0, 12, [0, 0.1, 0.085, FORE]));
  }
  return mergeGeometries(parts);
}

export function crab(): THREE.BufferGeometry {
  const shell = 0x8a4a34, limb = 0x9c6146, dark = 0x0e0c0b;
  const claw: [number, number, number, number] = [0, 0, 0, CLAW];
  const parts = [lump(shell, 0.085, 0.032, 0.062, 0, 0.065, 0, 0, 16), lump(0xb89a80, 0.075, 0.022, 0.053, 0, 0.052, 0)];
  const bone = (a: THREE.Vector3, b: THREE.Vector3, r: number, beat = 0, part = LEG) => {
    const d = b.clone().sub(a), g = lump(limb, r, d.length() * 0.56, r, 0, 0, 0, 0, 7, [0, beat, 0, part]);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = 0.035 - i * 0.026, spread = z * 2.6, beat = i * Math.PI + (s > 0 ? 0 : Math.PI) + i * 0.35;
      parts.push(bone(v(s * 0.07, 0.06, z), v(s * 0.125, 0.092, spread), 0.0085, beat), bone(v(s * 0.125, 0.092, spread), v(s * 0.175, 0.004, spread * 1.35), 0.006, beat));
    }
    parts.push(bone(v(s * 0.06, 0.06, 0.045), v(s * 0.105, 0.07, 0.095), 0.012, 0, CLAW), lump(shell, 0.024, 0.02, 0.036, s * 0.09, 0.07, 0.125, 0, 12, claw), lump(shell, 0.008, 0.009, 0.024, s * 0.072, 0.072, 0.158, 0, 12, claw));
    parts.push(lump(dark, 0.007, 0.012, 0.007, s * 0.022, 0.098, 0.055, 0, 7));
  }
  return mergeGeometries(parts);
}

/** Râle : oiseau trapu qui ne vole plus, hautes pattes, queue courte dressée. Mêmes articulations que le lapin. */
export function rail(): THREE.BufferGeometry {
  const back = 0x4a3523, breast = 0x5d5f60, bill = 0x9a3a20, leg = 0x8a5a3c;
  const head: [number, number, number, number] = [...NAPE, HEAD];
  const parts = [
    lump(back, 0.068, 0.075, 0.125, 0, 0.17, -0.02, 0.12, 16), lump(breast, 0.056, 0.066, 0.075, 0, 0.17, 0.055, 0, 14),
    lump(breast, 0.027, 0.062, 0.03, 0, 0.245, 0.095, 0.3, 12, head), lump(breast, 0.03, 0.029, 0.037, 0, 0.3, 0.118, 0, 12, head),
    lump(bill, 0.009, 0.01, 0.036, 0, 0.294, 0.168, 0.12, 8, head), lump(back, 0.026, 0.014, 0.036, 0, 0.32, 0.112, 0, 10, head),
    lump(0xd8d4c8, 0.02, 0.038, 0.022, 0, 0.235, -0.135, 0.5, 10), lump(back, 0.024, 0.045, 0.026, 0, 0.245, -0.122, 0.5, 10),
  ];
  for (const s of [-1, 1]) {
    parts.push(lump(back, 0.014, 0.048, 0.094, s * 0.063, 0.182, -0.03, 0.1, 12), lump(0x14100d, 0.005, 0.006, 0.006, s * 0.027, 0.306, 0.13, 0, 7, head));
    // Une patte par membre, avant et arrière : elles alternent.
    const hip: [number, number, number, number] = [0, 0.13, 0, s > 0 ? FORE : HIND];
    parts.push(lump(back, 0.019, 0.034, 0.024, s * 0.034, 0.125, 0, 0, 9, hip), lump(leg, 0.006, 0.06, 0.006, s * 0.034, 0.062, 0.002, 0, 7, hip), lump(leg, 0.015, 0.005, 0.036, s * 0.034, 0.006, 0.018, 0, 7, hip));
  }
  return mergeGeometries(parts);
}

export function lizard(): THREE.BufferGeometry {
  const skin = 0x59613a, pale = 0x9a8f63, tail: [number, number, number, number] = [0, 0, 0, TAIL];
  const parts = [lump(skin, 0.016, 0.012, 0.05, 0, 0.02, 0, 0, 12), lump(skin, 0.012, 0.009, 0.02, 0, 0.026, 0.06, -0.15, 10), lump(pale, 0.012, 0.008, 0.045, 0, 0.014, 0, 0, 9)];
  for (let i = 0; i < 5; i++) parts.push(lump(skin, 0.0105 - i * 0.0018, 0.008 - i * 0.0013, 0.022, 0, 0.016 - i * 0.002, -0.055 - i * 0.026, 0, 7, tail));
  for (const s of [-1, 1]) for (const z of [0.03, -0.03]) parts.push(lump(skin, 0.02, 0.004, 0.006, s * 0.026, 0.012, z, 0, 7, [0, (s > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI), 0, LEG]));
  return mergeGeometries(parts);
}

export function gull(white = 0xc9ccca, grey = 0x767d82, tip = 0x1a1c1e): THREE.BufferGeometry {
  const wing: [number, number, number, number] = [0, 0, 0, WING];
  const parts = [lump(white, 0.075, 0.07, 0.24, 0, 0, 0), lump(white, 0.05, 0.05, 0.07, 0, 0.025, 0.24), lump(0xb48a3a, 0.012, 0.013, 0.04, 0, 0.015, 0.32), lump(white, 0.055, 0.012, 0.11, 0, 0, -0.27)];
  for (const s of [-1, 1]) {
    parts.push(lump(grey, 0.24, 0.014, 0.085, s * 0.24, 0, 0.01, 0, 14, wing), lump(grey, 0.24, 0.01, 0.055, s * 0.58, 0, -0.035, 0, 14, wing), lump(tip, 0.07, 0.009, 0.03, s * 0.8, 0, -0.06, 0, 12, wing));
  }
  return mergeGeometries(parts);
}

export function butterfly(): THREE.BufferGeometry {
  const parts = [lump(0x1a1410, 0.012, 0.012, 0.07, 0, 0, 0), lump(0x1a1410, 0.013, 0.013, 0.016, 0, 0.004, 0.075)];
  for (const s of [-1, 1]) parts.push(lump(0xc07a1c, 0.075, 0.003, 0.055, s * 0.08, 0.012, 0.035), lump(0x9a4a10, 0.055, 0.003, 0.045, s * 0.06, 0.008, -0.045), lump(0x14100c, 0.014, 0.004, 0.05, s * 0.145, 0.013, 0.045), lump(0x1a1410, 0.0015, 0.0015, 0.03, s * 0.012, 0.012, 0.11));
  return mergeGeometries(parts);
}

export function firefly(): THREE.BufferGeometry {
  const parts = [lump(0x1c1712, 0.022, 0.016, 0.045, 0, 0, 0), lump(0x6a2414, 0.02, 0.013, 0.018, 0, 0.004, 0.05), lump(0xe8ff8a, 0.019, 0.015, 0.028, 0, -0.004, -0.05), lump(0xf6ffd0, 0.012, 0.01, 0.018, 0, 0.006, -0.056)];
  for (const s of [-1, 1]) parts.push(lump(0x1c1712, 0.0015, 0.0015, 0.025, s * 0.014, 0.012, 0.085));
  return mergeGeometries(parts);
}

/** Quadrupède : pose = (tête, phase de l'allure, ampleur du pas, galop). Au trot les pattes vont en diagonale ; au galop, devant puis derrière. */
export const beastPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w, p: N = vec3(positionGeometry).toVar(), n: N = vec3(normalLocal).toVar();
  const left: N = j.x.greaterThan(0), fore: N = part.equal(FORE), leg: N = fore.or(part.equal(HIND));
  const trot: N = select(fore, select(left, float(0), float(Math.PI)), select(left, float(Math.PI), float(0)));
  const gallop: N = select(fore, float(0), float(Math.PI)).add(select(left, float(0), float(0.55)));
  const beat: N = pose.y.add(mix(trot, gallop, pose.w)), swing: N = sin(beat).mul(pose.z);
  // Le genou plie quand la patte revient vers l'avant.
  const low: N = j.y.sub(p.y).div(j.y.max(0.01)).clamp(0, 1), lift: N = cos(beat).max(0).mul(pose.z).mul(low.mul(low)).mul(j.y);
  const a: N = select(leg, swing.negate(), select(part.equal(HEAD), pose.x, float(0)));
  p.assign(j.xyz.add(pitchYZ(p.sub(j.xyz), a)));
  n.assign(pitchYZ(n, a));
  p.addAssign(select(leg, vec3(0, lift.mul(0.42), lift.mul(-0.2)), vec3(0)));
  (normalLocal as N).assign(n);
  return p;
})();

/** Tortue : pose = (phase, ampleur, tête rentrée, -). Les nageoires rament, l'une après l'autre. */
export const turtlePose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), part: N = j.w, p: N = vec3(positionGeometry).toVar(), side: N = p.x.sign();
  const fin: N = part.equal(FORE).or(part.equal(HIND)), beat: N = pose.x.add(select(part.equal(HIND), float(2.2), float(0)));
  const a: N = select(fin, sin(beat).mul(pose.y).mul(select(part.equal(HIND), float(0.35), float(0.7))).mul(side), float(0)), q: N = p.sub(j.xyz);
  p.assign(j.xyz.add(vec3(q.x.mul(cos(a)).add(q.z.mul(sin(a))), q.y.add(cos(beat).max(0).mul(q.x.abs()).mul(pose.y).mul(0.35)), q.z.mul(cos(a)).sub(q.x.mul(sin(a))))));
  p.addAssign(select(part.equal(HEAD), vec3(0, pose.z.mul(-0.03), pose.z.mul(-0.2)), vec3(0)));
  return p;
})();

/** Dauphin, baleine, phoque : pose = (phase, ampleur, tête, -). Tout le corps ondule de haut en bas, la queue plus que la tête. */
export const swimPose: N = Fn(() => {
  const j: N = attribute('joint', 'vec4'), p: N = vec3(positionGeometry).toVar();
  p.assign(j.xyz.add(pitchYZ(p.sub(j.xyz), select(j.w.equal(HEAD), pose.z, float(0)))));
  p.y.addAssign(sin(pose.x.sub(p.z.mul(1.7))).mul(pose.y).mul(float(0.75).sub(p.z).max(0).mul(0.11)));
  return p;
})();

export type Joint = [number, number, number, number];
/** Un anneau du corps : son centre, sa demi-largeur, sa demi-épaisseur. */
export type Ring = [x: number, y: number, z: number, wide: number, thick: number];
export type Tint = (up: number, along: number, x: number, y: number, z: number) => number;
const spline = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Corps lisse tendu sur des anneaux : `tint` reçoit la hauteur sur l'anneau (-1 dessous, 1 dessus) et l'avancée (0 à 1). */
export function loft(rings: Ring[], tint: Tint, joint: Joint = [0, 0, 0, BODY], sides = 14, sub = 4): THREE.BufferGeometry {
  const path: number[][] = [], n = rings.length, get = (i: number) => rings[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) path.push([0, 1, 2, 3, 4].map((c) => {
    const v = spline(get(i - 1)[c], get(i)[c], get(i + 1)[c], get(i + 2)[c], k / sub);
    return c > 2 ? Math.max(0.001, v) : v;
  }));
  path.push([...rings[n - 1]]);
  const pos: number[] = [], col: number[] = [], index: number[] = [], t = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), c = new THREE.Color();
  path.forEach((q, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    up.crossVectors(t, side.set(1, 0, 0)).normalize();
    side.crossVectors(up, t).normalize();
    for (let k = 0; k < sides; k++) {
      const s = (k / sides) * Math.PI * 2, u = Math.cos(s) * q[4], w = Math.sin(s) * q[3];
      const x = q[0] + up.x * u + side.x * w, y = q[1] + up.y * u + side.y * w, z = q[2] + up.z * u + side.z * w;
      pos.push(x, y, z);
      const f = 0.86 + 0.42 * fbm(x * 14, y * 14, z * 9, 3);
      c.set(tint(Math.cos(s), i / (path.length - 1), x, y, z));
      col.push(c.r * f, c.g * f, c.b * f);
      if (i) {
        const l = (k + 1) % sides, e = (i - 1) * sides, g = i * sides;
        index.push(e + k, g + k, e + l, e + l, g + k, g + l);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Le sens des faces dépend de celui de l'échine : on le remet dehors.
  const nor = g.attributes.normal, mid = Math.floor(path.length / 2), o = mid * sides;
  if (nor.getX(o) * (pos[o * 3] - path[mid][0]) + nor.getY(o) * (pos[o * 3 + 1] - path[mid][1]) + nor.getZ(o) * (pos[o * 3 + 2] - path[mid][2]) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
    g.setIndex(index);
    g.computeVertexNormals();
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('joint', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 4).map((_, i) => joint[i % 4]), 4));
  return g;
}
export const end = ([x, y, z]: Ring, dz: number, dy = 0): Ring => [x, y + dy, z + dz, 0.002, 0.002];

/** Sanglier : tout en épaules, une crête de crins, le groin au ras du sol. */
export function boar(): THREE.BufferGeometry {
  const coat = 0x4a3a2c, dark = 0x241c16, pale = 0x7d6650, head: Joint = [0, 0.48, 0.24, HEAD];
  const hide: Tint = (up, _t, _x, y) => (up > 0.9 ? dark : up < -0.55 ? pale : y > 0.56 ? 0x3c2f25 : coat);
  const trunk: Ring[] = [[0, 0.45, -0.5, 0.07, 0.1], [0, 0.45, -0.4, 0.135, 0.165], [0, 0.435, -0.2, 0.155, 0.185], [0, 0.45, 0.02, 0.165, 0.205], [0, 0.49, 0.18, 0.155, 0.215], [0, 0.48, 0.32, 0.12, 0.16]];
  const skull: Ring[] = [[0, 0.49, 0.24, 0.125, 0.165], [0, 0.45, 0.4, 0.105, 0.125], [0, 0.39, 0.54, 0.07, 0.082], [0, 0.335, 0.66, 0.044, 0.048], [0, 0.32, 0.7, 0.046, 0.046]];
  const parts = [loft([end(trunk[0], -0.04), ...trunk, end(trunk[5], 0.05)], hide, undefined, 18), loft([end(skull[0], -0.05), ...skull, end(skull[4], 0.008)], (up, t) => (t > 0.93 ? 0x8a6a5c : t > 0.72 ? 0x33281f : up < -0.6 ? 0x5a4938 : coat), head, 16)];
  // La crête, touffe après touffe, de la nuque au milieu du dos.
  for (let i = 0; i < 9; i++) parts.push(lump(dark, 0.012, 0.055 - i * 0.003, 0.05, 0, 0.71 - i * 0.012 - (i < 2 ? 0.03 * (2 - i) : 0), 0.24 - i * 0.06, -0.45, 7));
  parts.push(loft([[0, 0.52, -0.5, 0.016, 0.016], [0, 0.44, -0.555, 0.011, 0.011], [0, 0.35, -0.55, 0.009, 0.009], [0, 0.29, -0.54, 0.022, 0.022], [0, 0.25, -0.54, 0.002, 0.002]], () => dark, undefined, 6, 3));
  for (const s of [-1, 1]) {
    parts.push(lump(0x3a2d23, 0.03, 0.075, 0.014, s * 0.085, 0.605, 0.33, -0.35, 9, head), lump(0x0c0907, 0.012, 0.013, 0.014, s * 0.079, 0.475, 0.475, 0, 8, head));
    parts.push(lump(0x0c0907, 0.009, 0.011, 0.005, s * 0.018, 0.325, 0.709, 0, 6, head));
    parts.push(loft([[s * 0.048, 0.33, 0.6, 0.012, 0.012], [s * 0.07, 0.345, 0.615, 0.01, 0.01], [s * 0.08, 0.385, 0.6, 0.006, 0.006], [s * 0.078, 0.415, 0.575, 0.001, 0.001]], () => 0xd9cfb6, head, 7, 3));
    for (const [z, part, y] of [[0.17, FORE, 0.4], [-0.33, HIND, 0.41]] as const) {
      const x = s * 0.095, k = part === HIND ? -0.045 : 0;
      parts.push(loft([[x, y + 0.08, z, 0.03, 0.05], [x, y, z, 0.056, 0.085], [x, y - 0.14, z + 0.01, 0.036, 0.05], [x, 0.16, z + k, 0.024, 0.028], [x, 0.06, z + k * 0.6 + 0.005, 0.021, 0.024], [x, 0.03, z + k * 0.6 + 0.015, 0.026, 0.034], [x, 0, z + k * 0.6 + 0.02, 0.024, 0.036], [x, 0, z + k * 0.6 + 0.02, 0.002, 0.002]],
        (_, t) => (t > 0.76 ? 0x14100d : t > 0.45 ? dark : coat), [x, y, z, part], 10, 3));
    }
  }
  return mergeGeometries(parts);
}

/** Chèvre sauvage : sèche, claire, une raie sombre sur l'échine, les cornes couchées en arrière. */
export function goat(): THREE.BufferGeometry {
  const coat = 0xc4b9a4, pale = 0xece6da, dark = 0x3a2a1d, neck: Joint = [0, 0.6, 0.24, HEAD];
  const trunk: Ring[] = [[0, 0.63, -0.38, 0.07, 0.085], [0, 0.61, -0.3, 0.115, 0.145], [0, 0.58, -0.12, 0.145, 0.175], [0, 0.585, 0.08, 0.138, 0.175], [0, 0.61, 0.24, 0.1, 0.145]];
  const parts = [
    loft([end(trunk[0], -0.035), ...trunk, end(trunk[4], 0.07, 0.02)], (up, t) => (up > 0.93 ? dark : up < -0.5 ? pale : t > 0.72 ? 0x9b8c76 : coat), undefined, 16),
    loft([[0, 0.57, 0.17, 0.06, 0.09], [0, 0.65, 0.27, 0.08, 0.108], [0, 0.78, 0.35, 0.06, 0.08], [0, 0.88, 0.4, 0.044, 0.052], [0, 0.93, 0.42, 0.002, 0.002]], (up) => (up < -0.7 ? pale : coat), neck, 12),
    loft([[0, 0.915, 0.35, 0.004, 0.004], [0, 0.925, 0.375, 0.044, 0.045], [0, 0.915, 0.44, 0.05, 0.054], [0, 0.875, 0.53, 0.036, 0.041], [0, 0.835, 0.61, 0.027, 0.028], [0, 0.825, 0.632, 0.021, 0.02], [0, 0.823, 0.637, 0.002, 0.002]], (up, t) => (t > 0.86 ? 0x54402e : up > 0.75 && t > 0.3 ? pale : coat), neck, 12),
    // La barbiche, et la queue courte.
    loft([[0, 0.85, 0.535, 0.014, 0.018], [0, 0.79, 0.525, 0.013, 0.015], [0, 0.71, 0.505, 0.001, 0.001]], () => pale, neck, 7, 3),
    loft([[0, 0.665, -0.4, 0.022, 0.018], [0, 0.7, -0.455, 0.022, 0.012], [0, 0.685, -0.51, 0.002, 0.002]], () => dark, undefined, 7, 3),
  ];
  for (const s of [-1, 1]) {
    // Cornes annelées.
    parts.push(loft([[s * 0.024, 0.95, 0.415, 0.017, 0.022], [s * 0.035, 1.05, 0.39, 0.016, 0.021], [s * 0.052, 1.135, 0.32, 0.013, 0.017], [s * 0.074, 1.165, 0.22, 0.009, 0.012], [s * 0.095, 1.145, 0.13, 0.001, 0.001]], (_, t) => (Math.sin(t * 60) > 0.2 ? 0x5e4d3b : 0x3d3026), neck, 8, 6));
    parts.push(lump(coat, 0.045, 0.012, 0.02, s * 0.082, 0.925, 0.395, 0.3, 9, neck), lump(0x120d09, 0.009, 0.012, 0.013, s * 0.045, 0.915, 0.47, 0, 7, neck));
    for (const [z, part, y] of [[0.19, FORE, 0.52], [-0.29, HIND, 0.53]] as const) {
      const x = s * 0.068, k = part === HIND ? -0.06 : 0.005;
      parts.push(loft([[x, y + 0.09, z, 0.02, 0.04], [x, y, z, 0.04, part === HIND ? 0.075 : 0.052], [x, y - 0.17, z + 0.01, 0.024, 0.034], [x, 0.27, z + k, 0.017, 0.021], [x, 0.1, z + k * 0.7, 0.013, 0.015], [x, 0.05, z + k * 0.6 + 0.006, 0.018, 0.022], [x, 0, z + k * 0.6 + 0.014, 0.019, 0.028], [x, 0, z + k * 0.6 + 0.014, 0.002, 0.002]],
        (_, t) => (t > 0.8 ? 0x14100d : t > 0.48 ? dark : coat), [x, y, z, part], 10, 3));
    }
  }
  return mergeGeometries(parts);
}

/** Tortue marine : une carapace en écailles, quatre rames. */
export function turtle(): THREE.BufferGeometry {
  const skin = 0x6d7752, shell = new THREE.SphereGeometry(1, 30, 16), p = shell.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const plates = [[0, 0.5], [0, 0.12], [0, -0.27], [0, -0.64], ...[-1, 1].flatMap((s) => [[s * 0.55, 0.34], [s * 0.6, -0.08], [s * 0.5, -0.48]])];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = plates.map(([a, b]) => Math.hypot(x - a, z - b)).sort((a, b) => a - b), seam = Math.min(1, (d[1] - d[0]) * 7), top = y > 0;
    const k = (0.8 + 0.5 * fbm(x * 6, y * 6, z * 6, 3)) * (top ? 0.5 + 0.5 * seam : 1);
    c.set(top ? 0x6a4f2c : 0xc9b987);
    col.set([c.r * k, c.g * k, c.b * k], i * 3);
    // Bombée devant, effilée derrière, un ourlet tout autour.
    const taper = z < 0 ? 1 - 0.28 * z * z : 1, rise = top ? 0.2 * (1 + 0.05 * seam) : 0.075;
    p.setXYZ(i, x * 0.33 * taper, 0.15 + y * rise, z * 0.44);
  }
  shell.computeVertexNormals();
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  shell.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(p.count * 4), 4));
  const parts: THREE.BufferGeometry[] = [shell, loft([[0, 0.14, 0.3, 0.06, 0.05], [0, 0.15, 0.42, 0.055, 0.05], [0, 0.165, 0.5, 0.066, 0.058], [0, 0.155, 0.57, 0.05, 0.042], [0, 0.14, 0.605, 0.024, 0.02], [0, 0.138, 0.61, 0.002, 0.002]], (up) => (up < -0.4 ? 0xb8ad84 : skin), [0, 0.14, 0.36, HEAD], 12)];
  for (const s of [-1, 1]) {
    parts.push(lump(0x0d0b08, 0.008, 0.012, 0.012, s * 0.06, 0.175, 0.525, 0, 7, [0, 0.14, 0.36, HEAD]));
    const fin = (long: number, wide: number, x: number, z: number, yaw: number, part: number) => {
      const g = lump(skin, long, 0.016, wide, s * long * 0.86, 0, 0, 0, 14, [s * x, 0.1, z, part]);
      return g.rotateZ(s * -0.24).rotateY(s * yaw).translate(s * x, 0.1, z);
    };
    parts.push(fin(0.21, 0.068, 0.23, 0.27, 0.55, FORE), fin(0.115, 0.06, 0.2, -0.33, 0.75, HIND));
  }
  return mergeGeometries(parts);
}

/** Grenouille : mêmes articulations que le lapin. */
export function frog(): THREE.BufferGeometry {
  const skin = 0x5f8a34, pale = 0xcfd29a, dark = 0x33501f;
  const parts = [lump(skin, 0.026, 0.02, 0.04, 0, 0.028, 0, -0.35, 12), lump(pale, 0.023, 0.014, 0.034, 0, 0.02, 0.004, -0.3, 10), lump(skin, 0.022, 0.013, 0.02, 0, 0.041, 0.036, -0.1, 12), lump(dark, 0.004, 0.004, 0.034, 0, 0.047, -0.004, -0.35, 6)];
  for (const s of [-1, 1]) {
    parts.push(lump(skin, 0.008, 0.008, 0.008, s * 0.014, 0.053, 0.036, 0, 8), lump(0x0c0b07, 0.005, 0.005, 0.005, s * 0.018, 0.055, 0.039, 0, 6));
    parts.push(lump(skin, 0.011, 0.012, 0.028, s * 0.028, 0.018, -0.018, 0.25, 9, [0, 0.025, -0.02, HIND]), lump(dark, 0.009, 0.004, 0.024, s * 0.034, 0.004, -0.004, 0, 7, [0, 0.025, -0.02, HIND]));
    parts.push(lump(skin, 0.006, 0.016, 0.007, s * 0.022, 0.014, 0.026, 0, 7, [0, 0.028, 0.024, FORE]), lump(dark, 0.008, 0.003, 0.01, s * 0.025, 0.003, 0.03, 0, 6, [0, 0.028, 0.024, FORE]));
  }
  return mergeGeometries(parts);
}

/** Ailes communes aux oiseaux d'eau : bras puis main, qui plient séparément. */
export const wings = (arm: number, hand: number, tip: number, wide = 0.1): THREE.BufferGeometry[] => [-1, 1].flatMap((s) => {
  const j: Joint = [0, 0, 0, WING];
  return [lump(arm, 0.22, 0.016, wide, s * 0.23, 0.02, 0, 0, 14, j), lump(hand, 0.22, 0.011, wide * 0.72, s * 0.55, 0.02, -0.045, 0, 14, j), lump(tip, 0.1, 0.008, wide * 0.42, s * 0.75, 0.02, -0.08, 0, 10, j)];
});

/** Sarcelle : petit canard, tête rousse barrée de vert. L'origine est sur la ligne d'eau. */
export function teal(): THREE.BufferGeometry {
  const side: Tint = (up, t) => (t < 0.16 ? 0x2a241c : up < -0.55 ? 0xd9d2c0 : up > 0.5 ? 0x5d5648 : 0x9a9382);
  return mergeGeometries([
    loft([[0, 0.05, -0.29, 0.004, 0.004], [0, 0.03, -0.22, 0.045, 0.028], [0, 0.01, -0.1, 0.085, 0.072], [0, 0.005, 0.05, 0.092, 0.082], [0, 0.025, 0.17, 0.062, 0.066], [0, 0.05, 0.22, 0.003, 0.003]], side, undefined, 16),
    loft([[0, 0.03, 0.12, 0.03, 0.04], [0, 0.1, 0.17, 0.036, 0.042], [0, 0.17, 0.19, 0.032, 0.036], [0, 0.21, 0.2, 0.003, 0.003]], () => 0x7a4326, [0, 0.03, 0.13, HEAD], 12),
    loft([[0, 0.185, 0.14, 0.003, 0.003], [0, 0.19, 0.165, 0.038, 0.042], [0, 0.188, 0.215, 0.036, 0.038], [0, 0.17, 0.25, 0.021, 0.018], [0, 0.163, 0.3, 0.02, 0.008], [0, 0.162, 0.315, 0.002, 0.002]], (up, t) => (t > 0.55 ? 0x23262a : Math.abs(up) < 0.55 && t < 0.5 ? 0x1f6a48 : 0x7a4326), [0, 0.03, 0.13, HEAD], 12),
    ...[-1, 1].map((s) => lump(0x0b0a08, 0.006, 0.007, 0.007, s * 0.034, 0.195, 0.205, 0, 6, [0, 0.03, 0.13, HEAD])), ...wings(0x6b6252, 0x4f5a48, 0x26221c),
  ]);
}

/** Héron : gris, un long cou plié en S, deux échasses. L'origine est au milieu du corps. */
export const HERON_LEGS = 0.52;
export function heron(): THREE.BufferGeometry {
  const grey = 0x8d9aa3, white = 0xe6e7e2, black = 0x1d2126, neck: Joint = [0, 0.05, 0.16, HEAD];
  const parts = [
    loft([[0, -0.01, -0.36, 0.003, 0.003], [0, 0, -0.28, 0.04, 0.022], [0, 0.005, -0.1, 0.08, 0.085], [0, 0.03, 0.08, 0.078, 0.09], [0, 0.07, 0.19, 0.04, 0.05], [0, 0.08, 0.23, 0.003, 0.003]], (up) => (up < -0.4 ? white : grey), undefined, 14),
    loft([[0, 0.05, 0.12, 0.03, 0.036], [0, 0.13, 0.225, 0.027, 0.031], [0, 0.23, 0.21, 0.022, 0.025], [0, 0.33, 0.15, 0.02, 0.022], [0, 0.43, 0.165, 0.021, 0.023], [0, 0.475, 0.205, 0.026, 0.026], [0, 0.468, 0.26, 0.018, 0.018], [0, 0.45, 0.34, 0.008, 0.01], [0, 0.43, 0.43, 0.002, 0.002]], (up, t) => (t > 0.8 ? 0xc49a3e : t > 0.62 && up > 0.1 ? black : up < -0.8 ? 0x565b60 : white), neck, 10, 5),
    lump(black, 0.005, 0.006, 0.07, 0, 0.475, 0.12, 0.35, 8, neck), ...wings(grey, 0x5a646c, black, 0.13),
  ];
  for (const s of [-1, 1]) {
    const x = s * 0.032, hip: Joint = [x, -0.05, -0.02, LEG];
    parts.push(lump(0x0b0a08, 0.005, 0.006, 0.006, s * 0.025, 0.482, 0.225, 0, 6, neck));
    parts.push(loft([[x, -0.02, -0.02, 0.02, 0.028], [x, -0.12, -0.02, 0.015, 0.019], [x, -0.2, -0.015, 0.008, 0.009], [x, -0.29, -0.03, 0.01, 0.011], [x, -0.4, -0.015, 0.007, 0.007], [x, -0.51, 0, 0.007, 0.007], [x, -0.52, 0.02, 0.016, 0.006]], (_, t) => (t < 0.25 ? grey : 0x8a7a44), hip, 7, 3), lump(0x8a7a44, 0.02, 0.005, 0.05, x, -0.515, 0.035, 0, 7, hip));
  }
  return mergeGeometries(parts);
}

/** Dauphin, deux mètres, sombre dessus et pâle dessous. */
export function dolphin(): THREE.BufferGeometry {
  const back = 0x3c4a57, flank = 0x75838d, belly = 0xd4d6d1;
  const parts = [loft([[0, 0.02, -1.02, 0.02, 0.03], [0, 0.02, -0.8, 0.045, 0.075], [0, 0.01, -0.45, 0.13, 0.155], [0, 0, 0, 0.19, 0.215], [0, 0, 0.36, 0.17, 0.19], [0, 0.015, 0.62, 0.115, 0.135], [0, -0.02, 0.76, 0.05, 0.05], [0, -0.03, 0.93, 0.032, 0.026], [0, -0.03, 0.97, 0.002, 0.002]], (up) => (up > 0.35 ? back : up > -0.35 ? flank : belly), undefined, 18)];
  // L'aileron courbé vers l'arrière.
  parts.push(loft([[0, 0.17, 0.05, 0.022, 0.15], [0, 0.29, -0.07, 0.013, 0.09], [0, 0.39, -0.17, 0.006, 0.035], [0, 0.42, -0.21, 0.001, 0.003]], () => back, undefined, 8));
  for (const s of [-1, 1]) {
    parts.push(lump(back, 0.17, 0.014, 0.075, s * 0.14, 0, 0).rotateY(s * 0.5).translate(0, 0.02, -1.05), lump(back, 0.16, 0.014, 0.06, s * 0.14, 0, 0).rotateY(s * 0.55).rotateZ(s * -0.5).translate(s * 0.12, -0.11, 0.32), lump(0x0b0d0f, 0.008, 0.014, 0.014, s * 0.108, 0.01, 0.63, 0, 7));
  }
  return mergeGeometries(parts);
}

/** Chauve-souris, pour son portrait : les vraies volent en essaim (`swarms.ts`). */
export function bat(): THREE.BufferGeometry {
  const parts = [lump(0x3a2c25, 0.035, 0.035, 0.06, 0, 0, 0), lump(0x4a382e, 0.026, 0.026, 0.028, 0, 0.012, 0.065)];
  for (const s of [-1, 1]) parts.push(lump(0x2a1f1c, 0.11, 0.003, 0.065, s * 0.12, 0.012, 0), lump(0x231a18, 0.09, 0.003, 0.045, s * 0.27, 0.014, -0.02), lump(0x4a382e, 0.01, 0.026, 0.006, s * 0.017, 0.045, 0.06, 0, 7));
  return mergeGeometries(parts);
}
