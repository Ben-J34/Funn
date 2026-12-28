import * as THREE from 'three/webgpu';
import { Fn, dFdx, dFdy, float, materialMetalness, materialRoughness, normalView, positionGeometry, positionView, smoothstep, texture, vec2 } from 'three/tsl';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Relief fin déduit d'une hauteur en mètres, sans carte ni coordonnées de texture. */
export const embossed = Fn(([height]: [N]): N => {
  const n: N = (normalView as N).normalize(), sx: N = dFdx(positionView), sy: N = dFdy(positionView);
  const a: N = sy.cross(n), b: N = n.cross(sx), area: N = sx.dot(a);
  const slope: N = area.sign().mul(a.mul(dFdx(height)).add(b.mul(dFdy(height))));
  return area.abs().mul(n).sub(slope).normalize();
}) as unknown as (height: N) => N;

/**
 * Complète une matière qui n'a ni relief ni rugosité propres : le grain vient d'un bruit posé sur la forme elle-même.
 * Plus une surface est lisse, moins elle a de relief. De loin, le grain s'efface : il ne ferait que scintiller.
 */
export function grained(m: THREE.MeshStandardNodeMaterial, tex: Textures): void {
  const p: N = positionGeometry, at: N = vec2(p.x.add(p.y.mul(0.71)), p.z.sub(p.y.mul(0.64)));
  const coarse: N = (texture(tex.noise, at.mul(2.3)) as N).g, fine: N = (texture(tex.noise, at.mul(7.9).add(0.37)) as N).g;
  const grain: N = coarse.mul(0.65).add(fine.mul(0.35)).toVar(), near: N = smoothstep(7, 2, (positionView as N).z.negate());
  const matte = Math.min(1, Math.max(0.06, m.roughness * 1.2 - 0.1));
  if (!m.normalNode) m.normalNode = embossed(grain.mul(near).mul(0.0035 * matte));
  if (!m.roughnessNode) m.roughnessNode = (materialRoughness as N).mul(grain.sub(0.5).mul(0.45).add(1)).clamp(0.03, 1);
  if (!m.metalnessNode) m.metalnessNode = m.metalness ? (materialMetalness as N) : float(0);
}

/** Toutes les matières d'un décor passent par ici, avant leur première compilation. */
export function finishAll(root: THREE.Object3D, extra: Iterable<THREE.Material>, tex: Textures): void {
  // Un dessin n'a pas de grain.
  if (tex.paint) return;
  const all = new Set<THREE.Material>(extra);
  root.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) all.add(m); });
  for (const m of all) if ((m as THREE.MeshStandardNodeMaterial).isMeshStandardNodeMaterial) grained(m as THREE.MeshStandardNodeMaterial, tex);
}
