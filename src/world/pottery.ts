import * as THREE from 'three/webgpu';
import { mix, modelWorldMatrix, normalMap, normalWorldGeometry, positionGeometry, positionLocal, attribute, float, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { nightLit, shadeMaterial } from './finds';
import { foliageMaterial } from './foliage';
import { drape, gain, windSway } from './materials';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Terre cuite, métal coulé, sol retourné : matières et formes de ce que le four et la houe font naître. */
export type Work = 'cuite' | 'suie' | 'lingot' | 'acier' | 'alliage' | 'terre' | 'boue' | 'pousse' | 'lampe' | 'veille' | 'mie' | 'onde';

/** Toutes créées au démarrage : `warmUp()` les compile avec le reste. */
/** Une eau vive et peu profonde : des reflets clairs qui filent le long du courant. */
function waterMaterial(tex: Textures): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, clearcoat: 0.6, side: THREE.DoubleSide }), at: N = uv();
  const run = (scale: number, speed: number): N => (texture(tex.noise, at.mul(vec2(1.6, 0.42)).mul(scale).add(vec2(0, time.mul(speed)))) as N);
  const a: N = run(1, 0.16).toVar(), b: N = run(2.3, 0.27).toVar(), glint: N = smoothstep(0.52, 0.72, a.r.mul(0.55).add(b.g.mul(0.5)));
  m.colorNode = mix(mix(vec3(0.035, 0.1, 0.11), vec3(0.09, 0.22, 0.23), a.g), vec3(0.62, 0.76, 0.78), glint.mul(0.75));
  m.normalNode = normalMap(vec3(a.r.mul(0.5).add(b.r.mul(0.5)), a.b.mul(0.5).add(b.b.mul(0.5)), 1), vec2(0.35));
  return m;
}

export function workLooks(tex: Textures): Record<Work, THREE.MeshStandardNodeMaterial> {
  const clay = (a: number[], b: number[], roughness: number, size: number, relief: number) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness, side: THREE.DoubleSide }), at: N = drape().div(size).toVar();
    m.colorNode = mix(vec3(a[0], a[1], a[2]), vec3(b[0], b[1], b[2]), (texture(tex.noise, at.mul(0.6)) as N).r).mul(gain((texture(tex.photo.torchis.c, at) as N).rgb));
    m.normalNode = normalMap(vec3((texture(tex.photo.torchis.d, at) as N).xy, 1), vec2(relief));
    return m;
  };
  // Voûte : noircie autour de l'évent et de la gueule, là où la fumée passe.
  const dome = clay([0.3, 0.185, 0.115], [0.46, 0.3, 0.185], 0.93, 1.1, 1.1), p: N = positionGeometry;
  const mouth: N = smoothstep(0.62, 0.2, p.sub(vec3(0, 0.36, 0.6)).length()), vent: N = smoothstep(0.42, 0.1, p.sub(vec3(0, 0.98, 0)).length());
  dome.colorNode = (dome.colorNode as N).mul(mix(float(1), float(0.16), mouth.max(vent).mul((texture(tex.noise, drape().mul(0.7)) as N).g.add(0.45)).clamp(0, 1)));

  const metal = (color: number, tarnish: number, roughness: number) => {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.85, roughness }), at: N = (texture(tex.noise, (positionGeometry as N).xy.mul(vec2(3.1, 1.3))) as N).r;
    m.colorNode = mix(vec3(...new THREE.Color(color).toArray()), vec3(...new THREE.Color(tarnish).toArray()), smoothstep(0.3, 0.95, at));
    m.roughnessNode = at.mul(0.3).add(roughness - 0.1);
    return m;
  };
  const leaf = foliageMaterial(tex, float(0.35), normalWorldGeometry);
  const lever: N = (attribute('limb', 'vec4') as N).x, at: N = (modelWorldMatrix as N).mul(vec4(positionGeometry, 1)).xyz;
  leaf.positionNode = (positionLocal as N).add(windSway(lever, 0.045, at.x.mul(0.8).add(at.z), at));
  return {
    cuite: clay([0.36, 0.13, 0.065], [0.52, 0.225, 0.115], 0.8, 0.7, 0.8),
    suie: dome,
    lingot: metal(0xc48850, 0x85562f, 0.34),
    acier: metal(0x9a9da3, 0x67635f, 0.38),
    // Tous les autres métaux : le même, teinté lame par lame (`METAL_KIN`).
    alliage: metal(0xffffff, 0xa9a49c, 0.32),
    terre: clay([0.13, 0.085, 0.055], [0.25, 0.175, 0.115], 0.98, 0.8, 2.4),
    boue: clay([0.05, 0.032, 0.02], [0.105, 0.07, 0.045], 0.55, 0.8, 2.4),
    pousse: leaf,
    lampe: shadeMaterial(tex),
    onde: waterMaterial(tex),
    veille: shadeMaterial(tex, nightLit),
    // Pâte, pain, lait et fromage : la même, teintée pièce par pièce (`FARE`).
    mie: clay([0.6, 0.56, 0.49], [0.8, 0.77, 0.7], 0.72, 0.5, 0.35),
  };
}

const kin = (r: number, g: number, b: number, glow: [number, number, number] = [0, 0, 0]) => ({ tint: new THREE.Vector3(r, g, b), glow: new THREE.Vector3(...glow) });
/** Teinte de chaque métal que l'on coule, seul ou marié ; celle qui manque reste d'un gris neutre. */
const METAL_KIN: Record<string, ReturnType<typeof kin>> = {
  'd’étain': kin(0.72, 0.75, 0.77), 'de bronze': kin(0.6, 0.36, 0.15), 'de fer rose': kin(0.62, 0.42, 0.35), 'de fer blanc': kin(0.68, 0.71, 0.72),
  'd’étoile': kin(0.36, 0.44, 0.6, [0.02, 0.05, 0.1]), 'd’or pâle': kin(0.86, 0.74, 0.4, [0.05, 0.04, 0.01]), 'd’argent sourd': kin(0.66, 0.74, 0.84, [0.02, 0.035, 0.05]), 'd’acier bleu': kin(0.26, 0.38, 0.6, [0.01, 0.04, 0.09]),
};
export const metalKin = (of: string) => METAL_KIN[of] ?? kin(0.55, 0.55, 0.56);

/** Pot tourné à la main : ventru, un peu de travers. */
export const POT = (() => {
  const line = [[0, 0], [0.07, 0], [0.105, 0.03], [0.135, 0.09], [0.13, 0.15], [0.1, 0.2], [0.09, 0.225], [0.106, 0.245], [0.098, 0.25], [0.08, 0.232], [0.088, 0.2], [0.115, 0.15], [0.12, 0.09], [0.09, 0.035], [0, 0.02]];
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(line.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(42).map((p) => p.setX(Math.max(0, p.x))), 26), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = 1 + 0.025 * Math.sin(a * 2 + y * 9) + 0.012 * Math.sin(y * 95);
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();
/** Ce qui remplit le pot, vu d'en haut. */
export const FILL = new THREE.CircleGeometry(0.096, 20).rotateX(-Math.PI / 2).translate(0, 0.196, 0);

/** Contour d'une lame évasée, le talon en bas ; `k` l'agrandit. */
function outline<T extends THREE.Path>(s: T, k = 1): T {
  s.moveTo(-0.03 * k, -0.06 * k);
  s.lineTo(0.03 * k, -0.06 * k);
  s.lineTo(0.032 * k, 0.03 * k);
  s.quadraticCurveTo(0.04 * k, 0.1 * k, 0.085 * k, 0.135 * k);
  s.quadraticCurveTo(0, 0.19 * k, -0.085 * k, 0.135 * k);
  s.quadraticCurveTo(-0.04 * k, 0.1 * k, -0.032 * k, 0.03 * k);
  s.closePath();
  return s;
}

/** Lame coulée, debout, le tranchant vers le haut : épaisse au talon, mince au fil. */
export const CAST = (() => {
  const g = new THREE.ExtrudeGeometry(outline(new THREE.Shape()), { depth: 0.016, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.008), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * Math.min(1, Math.max(0.08, (0.19 - p.getY(i)) / 0.13)));
  g.computeVertexNormals();
  return g;
})();

/** Moule ouvert : un bloc de terre, et le creux de la lame. */
export const MOULD = (() => {
  const s = new THREE.Shape(), [w, a, b, r] = [0.125, -0.105, 0.2, 0.03];
  s.moveTo(-w + r, a);
  s.lineTo(w - r, a);
  s.quadraticCurveTo(w, a, w, a + r);
  s.lineTo(w, b - r);
  s.quadraticCurveTo(w, b, w - r, b);
  s.lineTo(-w + r, b);
  s.quadraticCurveTo(-w, b, -w, b - r);
  s.lineTo(-w, a + r);
  s.quadraticCurveTo(-w, a, -w + r, a);
  const base = new THREE.ExtrudeGeometry(s.clone(), { depth: 0.022, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  s.holes.push(outline(new THREE.Path(), 1.02));
  const top = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 2 }).translate(0, 0, 0.026);
  return mergeGeometries([base, top]).rotateX(-Math.PI / 2).translate(0, 0.008, 0.04);
})();
export const BRICK = (() => {
  const g = new THREE.BoxGeometry(0.24, 0.085, 0.13, 8, 3, 5).translate(0, 0.043, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 0.006 * Math.sin(p.getZ(i) * 40 + p.getY(i) * 30), p.getY(i) + 0.004 * Math.sin(p.getX(i) * 31), p.getZ(i) + 0.006 * Math.sin(p.getX(i) * 23));
  g.computeVertexNormals();
  return g;
})();

/** Ouverture du four : demi-largeur, naissance et sommet de l'arc. */
const GAPE = { half: 0.25, spring: 0.24, top: 0.46 };
/** Rayon de la voûte à la hauteur `y`. */
const bulge = (y: number) => 0.61 * Math.sqrt(Math.max(0, 1 - (y / 0.97) ** 2.2));

/** Four : une voûte de terre à deux parois, percée d'une gueule (+z) et d'un évent. Debout sur l'origine. */
export function kilnGeometry(): THREE.BufferGeometry {
  const ROUND = 84, ROWS = 30, HIGH = 0.95, parts: THREE.BufferGeometry[] = [];
  const open = (x: number, y: number, z: number) => z > 0 && Math.abs(x) < GAPE.half && y < GAPE.spring + (GAPE.top - GAPE.spring) * Math.sqrt(1 - (x / GAPE.half) ** 2);
  for (const inner of [0, 1]) {
    const pos: number[] = [], uvs: number[] = [], index: number[] = [];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2, y = (j / ROWS) * HIGH - 0.04;
      const lump = inner ? 0 : 0.012 * Math.sin(a * 5 + y * 7) + 0.009 * Math.sin(a * 11 - y * 19) + 0.006 * Math.sin(y * 41 + a * 3);
      const r = bulge(Math.max(0, y)) + lump - inner * 0.09;
      pos.push(Math.sin(a) * r, y - inner * 0.02 * (j / ROWS), Math.cos(a) * r);
      uvs.push(i / 14, j / 14);
    }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < ROUND; i++) {
      const k = j * (ROUND + 1) + i, mid = [0, 1, 2].map((c) => (pos[k * 3 + c] + pos[(k + ROUND + 2) * 3 + c]) / 2);
      if (!open(mid[0], mid[1], mid[2])) index.push(k, k + 1, k + ROUND + 1, k + 1, k + ROUND + 2, k + ROUND + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    parts.push(g);
  }
  // Bourrelets qui cachent la tranche : autour de la gueule, puis de l'évent.
  const rim: THREE.Vector3[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, side = t < 0.2 ? -1 : t > 0.8 ? 1 : -Math.cos(((t - 0.2) / 0.6) * Math.PI);
    const x = side * GAPE.half, y = t < 0.2 ? (t / 0.2) * GAPE.spring : t > 0.8 ? ((1 - t) / 0.2) * GAPE.spring : GAPE.spring + (GAPE.top - GAPE.spring) * Math.sin(((t - 0.2) / 0.6) * Math.PI);
    const r = bulge(y) - 0.035;
    rim.push(new THREE.Vector3(x, y - 0.03, Math.sqrt(Math.max(0, r * r - x * x))));
  }
  const lips = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 60, 0.066, 10), hole = new THREE.TorusGeometry(bulge(HIGH - 0.05) - 0.03, 0.05, 9, 30).rotateX(Math.PI / 2).translate(0, HIGH - 0.05, 0);
  for (const g of [lips, hole]) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 0.008 * Math.sin(p.getY(i) * 37), p.getY(i) + 0.008 * Math.sin(p.getX(i) * 31), p.getZ(i) + 0.007 * Math.sin(p.getX(i) * 43));
    g.computeVertexNormals();
  }
  const floor = new THREE.CylinderGeometry(0.58, 0.62, 0.05, 30).translate(0, 0.005, 0);
  return mergeGeometries([...parts, lips, hole, floor]);
}

/** Soufflet : deux joues de bois en goutte, un cuir plissé entre elles, une tuyère. Couché, la pointe vers x. */
export const BELLOWS: [part: 'bois' | 'cuir', geo: THREE.BufferGeometry][] = (() => {
  const drop = (k: number) => {
    const s = new THREE.Shape();
    s.moveTo(0.26 * k, 0.025);
    s.bezierCurveTo(0.12 * k, 0.06, 0.05 * k, 0.17 * k, -0.12 * k, 0.17 * k);
    s.bezierCurveTo(-0.32 * k, 0.17 * k, -0.32 * k, -0.17 * k, -0.12 * k, -0.17 * k);
    s.bezierCurveTo(0.05 * k, -0.17 * k, 0.12 * k, -0.06, 0.26 * k, -0.025);
    s.closePath();
    return s;
  };
  const slab = (k: number, thick: number, y: number, tilt: number) => new THREE.ExtrudeGeometry(drop(k), { depth: thick, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 2, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(-0.26, 0, 0).rotateZ(tilt).translate(0.26, y, 0);
  const grip = (y: number, tilt: number) => new THREE.CapsuleGeometry(0.018, 0.17, 4, 8).rotateZ(Math.PI / 2).translate(-0.59, 0.009, 0).rotateZ(tilt).translate(0.26, y, 0).toNonIndexed();
  const nozzle = new THREE.CylinderGeometry(0.014, 0.026, 0.2, 10).rotateZ(-Math.PI / 2).translate(0.33, 0.06, 0).toNonIndexed();
  // Plis : des tranches de plus en plus ouvertes, une sur deux rentrée.
  const folds = [0, 1, 2, 3, 4].map((i) => slab(i % 2 ? 0.86 : 0.97, 0.012, 0.03 + i * 0.012, -0.05 - i * 0.055));
  return [['bois', mergeGeometries([slab(1, 0.018, 0.01, 0), slab(1, 0.018, 0.095, -0.33), grip(0.01, 0), grip(0.095, -0.33), nozzle])], ['cuir', mergeGeometries(folds)]];
})();
