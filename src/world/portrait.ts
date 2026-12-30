import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, frontFacing, max, mix, normalWorld, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { ink, manner } from './drawn';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Les habitants, en style Dessin : les mêmes personnes, le même squelette et les mêmes gestes, mais un visage remodelé au chargement
 * (yeux agrandis, nez et mâchoire affinés, tête un peu plus grande) et des matières peintes en aplats. Aucune photo de peau n'est lue.
 */
export interface Paints {
  skin: string; /** Creux, joues, lèvres. */ dusk: string; blush: string; lips: string;
  hair: string; /** Mèches dans l'ombre, et reflet. */ deep: string; gloss: string;
  /** Épaisseur des sourcils, et leur pente vers le nez. */
  brow: [number, number]; /** Barbe rase dessinée sur la peau. */ beard?: boolean;
  iris: string; /** Pagne, bandeau, châle, liens. */ dyes: [string, string, string, string]; /** Galon tissé au bord du pagne, du bandeau et du châle. */ trim: [string, string];
}

/** Bornes du visage au repos, en mètres : centre des yeux et pivot de la tête. */
export interface Face { left: THREE.Vector3; right: THREE.Vector3; neck: THREE.Vector3; woman: boolean; age: number }
/** Où sont les traits une fois remodelés, en mètres à partir du milieu des yeux : écart d'un œil au milieu, bas du nez, bouche (milieu, demi-largeur, demi-hauteur). */
export interface Marks { eye: number; nose: number; mouth: [number, number, number] }

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Où va un point du visage. La même règle pour la peau, les yeux, les cils et la barbe : tout reste accordé. */
export function reshape(p: THREE.Vector3, { left, right, neck, woman }: Face): THREE.Vector3 {
  const mid = (left.y + right.y) / 2, z0 = (left.z + right.z) / 2, front = smooth(z0 - 0.045, z0 - 0.005, p.z), low = mid - p.y;
  // Nez : plus court, plus fin, moins saillant. La base est le plan des joues.
  const nose = smooth(0.03, 0.012, Math.abs(p.x)) * smooth(-0.004, 0.012, low) * smooth(0.066, 0.05, low) * front;
  if (nose > 0) {
    const base = z0 + 0.016;
    if (p.z > base) p.z -= (p.z - base) * (woman ? 0.32 : 0.36) * nose;
    p.x *= 1 - 0.3 * nose;
    p.y += 0.004 * nose * smooth(0.02, 0.045, low);
  }
  // Bouche plus petite.
  const mouth = smooth(0.045, 0.026, Math.abs(p.x)) * smooth(0.054, 0.064, low) * smooth(0.096, 0.084, low) * front;
  p.x *= 1 - 0.2 * mouth;
  // Le bas du visage s'affine et se raccourcit vers le menton.
  const jaw = smooth(0.0, 0.11, low) * smooth(0.19, 0.12, low) * smooth(z0 - 0.12, z0 - 0.04, p.z);
  p.x *= 1 - (woman ? 0.17 : 0.1) * jaw;
  p.y += (woman ? 0.012 : 0.007) * jaw;
  // Chaque œil grandit autour de son centre ; l'effet s'éteint avant la tempe et l'arête du nez.
  for (const c of [left, right]) {
    const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, d = Math.hypot(x, y * 1.15), k = (woman ? 0.4 : 0.27) * smooth(0.034, 0.014, d) * smooth(-0.04, -0.012, z);
    p.x += x * k;
    p.y += y * (k * 1.45 + 0.02);
    p.z += z * k * 0.55;
  }
  // La tête entière, un peu plus grande, à partir du cou.
  const grow = 0.09 * smooth(neck.y - 0.03, neck.y + 0.06, p.y);
  p.x += (p.x - neck.x) * grow;
  p.y += (p.y - neck.y) * grow;
  p.z += (p.z - neck.z) * grow;
  return p;
}

/** Normales lissées sur les voisines : un modelé simple, que la lumière coupe d'un seul trait. */
function calm(at: Float32Array, index: ArrayLike<number>, turns: number): Float32Array {
  const count = at.length / 3, weld = new Int32Array(count), seen = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(at[i * 3] * 5e3)},${Math.round(at[i * 3 + 1] * 5e3)},${Math.round(at[i * 3 + 2] * 5e3)}`, k = seen.get(key);
    weld[i] = k ?? i;
    if (k === undefined) seen.set(key, i);
  }
  let n = new Float32Array(count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [weld[index[t]], weld[index[t + 1]], weld[index[t + 2]]];
    a.fromArray(at, i * 3);
    b.fromArray(at, j * 3).sub(a);
    c.fromArray(at, k * 3).sub(a);
    b.cross(c);
    for (const v of [i, j, k]) { n[v * 3] += b.x; n[v * 3 + 1] += b.y; n[v * 3 + 2] += b.z; }
  }
  const unit = (v: Float32Array) => {
    for (let i = 0; i < count; i++) {
      const l = Math.hypot(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]) || 1;
      for (let j = 0; j < 3; j++) v[i * 3 + j] /= l;
    }
  };
  unit(n);
  for (let turn = 0; turn < turns; turn++) {
    const next = n.slice();
    for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = weld[index[t + e]], j = weld[index[t + ((e + 1) % 3)]];
      for (let q = 0; q < 3; q++) { next[i * 3 + q] += n[j * 3 + q]; next[j * 3 + q] += n[i * 3 + q]; }
    }
    unit(next);
    n = next;
  }
  for (let i = 0; i < count; i++) for (let j = 0; j < 3; j++) n[i * 3 + j] = n[weld[i] * 3 + j];
  return n;
}

/** Défait les zigzags d'une mèche : chaque point rejoint le milieu de ses voisins, le long du ruban seulement, pour garder sa largeur. */
function straighten(at: Float32Array, g: THREE.BufferGeometry, turns: number, eyes: number): void {
  const index = g.index!.array, u = g.attributes.uv, count = at.length / 3, links = new Set<number>(), pairs: number[] = [];
  for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) {
    const i = index[t + e], j = index[t + ((e + 1) % 3)], key = Math.min(i, j) * count + Math.max(i, j);
    if (Math.abs(u.getX(i) - u.getX(j)) > 1e-3 || links.has(key)) continue;
    links.add(key);
    pairs.push(i, j);
  }
  for (let turn = 0; turn < turns; turn++) {
    const sum = new Float32Array(count * 3), many = new Uint8Array(count);
    for (let k = 0; k < pairs.length; k += 2) for (const [i, j] of [[pairs[k], pairs[k + 1]], [pairs[k + 1], pairs[k]]]) {
      many[i]++;
      for (let q = 0; q < 3; q++) sum[i * 3 + q] += at[j * 3 + q];
    }
    // Racines et pointes ne bougent pas, ni ce qui couvre le crâne : les boucles courtes s'y enfonceraient.
    for (let i = 0; i < count; i++) {
      const k = many[i] === 2 ? 0.5 * smooth(eyes + 0.05, eyes - 0.03, at[i * 3 + 1]) : 0;
      for (let q = 0; k && q < 3; q++) at[i * 3 + q] += (sum[i * 3 + q] / 2 - at[i * 3 + q]) * k;
    }
  }
}

/** Remodèle un maillage de la personne, une fois, au chargement. `rest` mène de ses unités aux mètres, corps au repos. */
export function redraw(mesh: THREE.SkinnedMesh, rest: THREE.Matrix4, face: Face): Marks {
  const g = mesh.geometry, from = g.attributes.position, old = g.attributes.normal, back = rest.clone().invert(), count = from.count;
  const p = new THREE.Vector3(), n = new THREE.Vector3(), metres = new Float32Array(count * 3), at = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(from, i).applyMatrix4(rest);
    if (mesh.name !== 'tissu') reshape(p, face);
    p.toArray(metres, i * 3);
    p.applyMatrix4(back).toArray(at, i * 3);
  }
  if (mesh.name === 'cheveux') {
    straighten(metres, g, 7, (face.left.y + face.right.y) / 2);
    for (let i = 0; i < count; i++) p.fromArray(metres, i * 3).applyMatrix4(back).toArray(at, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  // Repère du visage, pour y tracer les traits au pinceau.
  const eye = reshape(face.left.clone(), face), marks: Marks = { eye: Math.abs(eye.x), nose: -0.04, mouth: [-0.07, 0.02, 0.008] };
  if (mesh.name === 'peau') {
    // Un visage dessiné est presque plat pour la lumière : sinon le nez et les pommettes y découpent des taches.
    const local = new Float32Array(count * 3), lips = new THREE.Box2(), k = g.attributes._mask;
    let tip = 0;
    for (let i = 0; i < count; i++) {
      const x = metres[i * 3], y = metres[i * 3 + 1] - eye.y, z = metres[i * 3 + 2] - eye.z;
      local.set([x, y, smooth(-0.075, -0.03, z) * smooth(-0.15, -0.13, y)], i * 3);
      if (k.getX(i) > 0.5 && k.getW(i) > 0.25 && z > -0.03 && y > -0.12 && y < -0.03) lips.expandByPoint(new THREE.Vector2(x, y));
      if (Math.abs(x) < 0.008 && y < -0.015 && y > -0.055 && z > tip) [tip, marks.nose] = [z, y];
    }
    if (!lips.isEmpty()) marks.mouth = [(lips.min.y + lips.max.y) / 2, (lips.max.x - lips.min.x) / 2, (lips.max.y - lips.min.y) / 2];
    g.setAttribute('face', new THREE.BufferAttribute(local, 3));
    const out = calm(metres, g.index!.array, 5), eyes = (face.left.y + face.right.y) / 2, z0 = (face.left.z + face.right.z) / 2;
    for (let i = 0; i < count; i++) {
      p.fromArray(metres, i * 3);
      n.fromArray(out, i * 3);
      const flat = smooth(z0 - 0.05, z0, p.z) * smooth(eyes - 0.13, eyes - 0.09, p.y);
      if (flat) n.lerp(new THREE.Vector3(p.x * 5, 0.1, 1).normalize(), 0.55 * flat).normalize().toArray(out, i * 3);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  }
  if (mesh.name === 'cheveux') {
    // Une chevelure est une masse : elle prend la lumière comme une boule, pas ruban par ruban.
    const heart = face.left.clone().add(face.right).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.02, -0.075)), out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      n.fromBufferAttribute(old, i);
      p.fromArray(metres, i * 3).sub(heart);
      p.y = Math.max(p.y, -0.05);
      p.normalize().lerp(n, 0.22).normalize().toArray(out, i * 3);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  }
  g.computeBoundingSphere();
  return marks;
}

const mask = (): N => attribute('_mask', 'vec4');
/** Bord net, juste assez doux pour ne pas créneler. */
const cut = (a: number, v: N, soft = 0.04): N => smoothstep(a - soft, a + soft, v);

/** Trait de pinceau le long d'une courbe : `off` est l'écart à la courbe, `half` la demi-épaisseur. */
const stroke = (off: N, half: N | number, soft = 0.0007): N => smoothstep(float(half).add(soft), float(half).sub(soft), off.abs()).mul(smoothstep(0.0001, 0.0006, float(half)));

/** Peau peinte : un hâle et l'ombre propre d'un seul lavis ; sur le visage, les traits sont tracés là où `redraw()` les a trouvés. */
export function paintedSkin(tex: Textures, paints: Paints, { eye, nose, mouth: [lipY, lipX, lipH] }: Marks, woman: boolean, age: number): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), 'chair');
  m.colorNode = Fn(() => {
    const k: N = mask().toVar(), at: N = uv();
    const f: N = attribute('face', 'vec3').toVar(), x: N = f.x.abs().toVar(), y: N = f.y, on: N = smoothstep(0.35, 0.65, f.z).toVar();
    const broad: N = (texture(tex.noise, at.mul(3)) as N).r, dusk = ink(paints.dusk), deep = ink(paints.deep), base = ink(paints.skin);
    const c: N = mix(base, base.mul(vec3(1.06, 1.03, 0.98)), smoothstep(0.35, 0.65, broad)).toVar();
    c.assign(mix(c, ink(paints.blush), smoothstep(0.25, 0.9, k.y).mul(0.4).mul(on.oneMinus())));
    c.assign(mix(c, deep, smoothstep(0.35, 0.6, k.z).mul(on.mul(smoothstep(0.045, 0.03, y)).oneMinus())));
    // Loin du visage, les creux du corps ; sur le visage, seuls les traits comptent.
    c.assign(mix(mix(dusk, c, smoothstep(0.06, 0.42, k.w)), c, on.mul(0.85)));
    const paint = (tone: N, how: N, much: number) => c.assign(mix(c, tone, how.mul(on).mul(much)));
    const oval = (cx: number, cy: number, rx: number, ry: number): N => vec2(x.sub(cx).div(rx), y.sub(cy).div(ry)).length();
    // Joues et bout du nez rosis.
    paint(ink(paints.blush), smoothstep(1, 0.1, oval(eye + 0.008, nose + 0.002, 0.026, 0.017)), 0.36);
    paint(ink(paints.blush), smoothstep(1, 0.2, oval(0, nose, 0.012, 0.009)), 0.28);
    if (paints.beard) {
      // La barbe suit la mâchoire, monte vers l'oreille et laisse la bouche libre.
      const line: N = float(lipY + lipH * 0.7).add(smoothstep(0.028, 0.066, x).pow(1.7).mul(0.055)), free: N = smoothstep(0.92, 1.12, vec2(x.div(lipX * 1.02), y.sub(lipY - lipH * 0.25).div(float(lipH).mul(1.75))).length());
      const lip: N = stroke(y.sub(lipY + lipH + 0.0045).add(x.mul(x).mul(8)), smoothstep(lipX * 1.45, 0, x).mul(0.005), 0.0012);
      paint(mix(deep, ink(paints.hair), 0.3), smoothstep(0.003, -0.003, y.sub(line)).mul(smoothstep(lipY + 0.05, lipY + 0.028, y)).mul(free).max(lip), 0.58);
    }
    // L'ombre sous le nez, le pli de la paupière.
    paint(dusk, smoothstep(1, 0.55, oval(0, nose - 0.0095, 0.0085, 0.0028)), 0.55);
    const side: N = x.sub(eye).toVar();
    paint(dusk, stroke(y.sub(0.0205).add(side.mul(side).mul(19)), smoothstep(0.02, 0.006, side.abs()).mul(0.0009), 0.0006), 0.75);
    // Lèvres : une nuance, plus franche chez les femmes.
    paint(ink(paints.lips), smoothstep(1.05, 0.75, vec2(x.div(lipX * 1.12), y.sub(lipY).div(float(lipH).mul(0.82))).length()), woman ? 0.8 : 0.45);
    // Sourcils : un coup de pinceau plein vers le nez, en pointe vers la tempe.
    const [thick, tilt] = paints.brow, run: N = x.sub(0.0135).div(0.04).toVar();
    const arch: N = float(0.0285).add(run.mul(0.0075 + tilt * 0.01)).sub(run.mul(run).mul(run).mul(0.0125)).sub(tilt * 0.004);
    paint(age > 0.9 ? ink(paints.hair).mul(0.8) : deep, stroke(y.sub(arch), smoothstep(-0.06, 0.06, run).mul(smoothstep(1.02, 0.25, run)).mul(thick)), 0.92);
    if (age > 0.5) {
      // L'âge, en quelques traits : le pli du nez à la bouche, la patte-d'oie, le cerne.
      const fall: N = y.sub(nose - 0.004).div(lipY - nose).toVar(), old = (age - 0.35) * 0.9;
      paint(dusk, stroke(x.sub(fall.mul(0.011).add(0.0165)), smoothstep(0, 0.35, fall).mul(smoothstep(1.15, 0.7, fall)).mul(0.0011)), old);
      paint(dusk, stroke(y.add(0.0185).sub(side.mul(side).mul(14)), smoothstep(0.018, 0.004, side.abs()).mul(0.0009)), old);
      for (const s of [-1, 1]) paint(dusk, stroke(y.sub(0.001).sub(side.sub(0.02).mul(0.42 * s)), smoothstep(0.022, 0.025, side).mul(smoothstep(0.034, 0.029, side)).mul(0.0009)), old);
    }
    return mix(ink('#5a2420'), c, float(frontFacing as N)).mul(smoothstep(0.02, 0.2, k.x).mul(smoothstep(0.5, 0.2, k.w)).mul(0.6).oneMinus());
  })() as N;
  return m;
}

/** Cheveux peints : de larges mèches à bord net, une ombre dessous, un reflet en couronne. */
export function paintedHair(paints: Paints, strands: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.9 }), 'peint'), k: N = mask().toVar(), at: N = uv();
  m.alphaToCoverage = true;
  const beard: N = smoothstep(0.15, 0.22, k.y).mul(smoothstep(0.42, 0.32, k.y)).toVar(), lash: N = smoothstep(0.6, 0.7, k.y).toVar(), brow: N = smoothstep(0.35, 0.45, k.y).mul(lash.oneMinus()).toVar();
  const sheet: N = (texture(strands, vec2(at.x.mul(0.12).add(k.x.mul(7.31)), at.y.mul(0.35).add(0.02))) as N).level(2).toVar(), edge: N = at.x.sub(0.5).abs().mul(2).toVar();
  // Une mèche pleine, en pointe : c'est sa silhouette qui la dessine, pas ses brins.
  const lock: N = float(1.12).sub(edge.mul(edge).mul(0.5)).sub(smoothstep(0.55, 1, at.y).mul(edge.mul(0.75).add(0.12))).sub(sheet.z.oneMinus().mul(0.25));
  m.opacityNode = mix(mix(lock, float(1.1).sub(edge.mul(0.5)).sub(at.y.mul(0.5)), beard), float(1), lash.max(brow)) as N;
  const up: N = (normalWorld as N).y, wave: N = k.x.sub(0.5).mul(0.16).add(sheet.x.sub(0.5).mul(0.2)).toVar();
  let c: N = mix(ink(paints.deep), ink(paints.hair), smoothstep(0.18, 0.62, k.w.add(sheet.x.sub(0.5).mul(0.35))));
  c = mix(c, ink(paints.gloss), smoothstep(0.4, 0.47, up.add(wave)).mul(smoothstep(0.66, 0.58, up.add(wave))).mul(smoothstep(0.35, 0.7, k.w)).mul(beard.oneMinus()).mul(0.75));
  c = mix(c, c.mul(1.18), smoothstep(0.6, 1, at.y).mul(0.6));
  m.colorNode = mix(mix(c, ink(paints.deep), brow.mul(0.8)), ink('#1d1216'), lash);
  return m;
}

/** Œil peint : grand iris en dégradé, cerne franc, deux points de lumière, l'ombre de la paupière d'un trait. */
export function paintedEye(paints: Paints): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ roughness: 0.9 }), 'chair'), at: N = uv(), angle: N = at.x.mul(1.75).toVar(), turn: N = at.y.mul(Math.PI * 2).toVar();
  const x: N = cos(turn).mul(angle).toVar(), y: N = sin(turn).mul(angle).toVar(), R = 0.6;
  const iris: N = ink(paints.iris), dark: N = iris.mul(0.22);
  let c: N = mix(iris.mul(1.7).add(0.06), mix(iris, dark, 0.55), smoothstep(-0.34, 0.3, y));
  c = mix(c, dark, cut(0.24, angle, 0.03).oneMinus());
  c = mix(c, dark.mul(0.7), cut(R - 0.09, angle, 0.035));
  c = mix(c, ink('#f4efe9'), cut(R, angle, 0.03));
  c = mix(c, c.mul(vec3(0.6, 0.6, 0.72)), smoothstep(0.16, 0.36, y));
  const spot = (a: number, b: number, r: number): N => smoothstep(r, r * 0.72, vec2(x.sub(a), y.sub(b)).length());
  m.colorNode = mix(c, vec3(1.25), max(spot(-0.2, 0.2, 0.15), spot(0.2, -0.24, 0.075).mul(0.8)));
  return m;
}

/** Tissu peint : une teinte franche par pièce, des plis en deux tons, un galon au bord. */
export function paintedCloth(tex: Textures, paints: Paints, woven: (tone: N, at: N, free: N, deep: number) => N): THREE.MeshStandardNodeMaterial {
  const m = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.9 }), 'peint'), k: N = mask().toVar(), at: N = uv(), kind: N = k.x.mul(4).toVar();
  const pick = (v: N[]): N => mix(mix(mix(v[0], v[1], smoothstep(0.5, 0.6, kind)), v[2], smoothstep(1.5, 1.6, kind)), v[3], smoothstep(2.5, 2.6, kind));
  const rope: N = smoothstep(2.5, 2.6, kind).toVar(), broad: N = (texture(tex.noise, at.mul(0.8)) as N).r, loose: N = k.z.oneMinus().mul(rope.oneMinus()).toVar();
  const tone: N = woven(pick(paints.dyes.map(ink)), at, rope.oneMinus(), 1).toVar();
  let c: N = mix(tone, tone.mul(vec3(1.1, 1.07, 1)), smoothstep(0.4, 0.6, broad));
  const [band, thread] = paints.trim.map(ink), zig: N = at.x.mul(26).fract().sub(0.5).abs().mul(2);
  c = mix(c, mix(band, thread, cut(0.5, zig, 0.12)), cut(0.12, loose, 0.03).mul(cut(0.5, loose, 0.03).oneMinus()));
  m.opacityNode = mix(float(1), (texture(tex.noise, vec2(at.x.mul(5), 0.5)) as N).g.mul(1.7).add(0.62).sub(smoothstep(0.6, 1, loose).mul(1.1)), smoothstep(0.55, 0.65, loose)) as N;
  c = mix(c, ink('#7fd8cf'), rope.mul(k.z));
  m.colorNode = c.mul(mix(vec3(0.52, 0.5, 0.62), vec3(1), smoothstep(0.2, 0.6, k.w)));
  return m;
}
