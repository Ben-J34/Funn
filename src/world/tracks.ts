import * as THREE from 'three/webgpu';
import { attribute, float, max, mix, positionGeometry, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { toView } from './materials';
import { heightAt } from './terrain';
import type { N } from './tsl';

/** Secondes avant que le vent n'efface une trace. */
const LASTS = 90;
/** Demi-largeur et demi-longueur d'une empreinte, bourrelet compris. */
const [HALF_W, HALF_L] = [0.09, 0.18];

/** Empreintes de pas dans le sable : une réserve fixe, la plus ancienne cède sa place ; un seul appel de dessin. */
export class Tracks {
  readonly mesh: THREE.Mesh;
  private readonly spot: THREE.InstancedBufferAttribute;
  private readonly turn: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private next = 0;
  private side = 1;
  private readonly clock: N = uniform(0);

  constructor(private readonly q: Quality) {
    const quad = new THREE.PlaneGeometry(2, 2);
    // Couché sur le sol, le carré montrerait son dos : on inverse le sens de ses triangles.
    this.geometry.setIndex([...quad.index!.array].reverse());
    this.geometry.setAttribute('position', quad.attributes.position);
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(q.tracks * 4), 4);
    this.turn = new THREE.InstancedBufferAttribute(new Float32Array(q.tracks * 4).fill(-1e6), 4);
    this.geometry.setAttribute('spot', this.spot);
    this.geometry.setAttribute('turn', this.turn);
    this.geometry.instanceCount = q.tracks;

    // spot : milieu et sens du pas ; turn : pente du sol en x et z, pied (-1 gauche, 1 droit), heure.
    const spot: N = attribute('spot', 'vec4'), turn: N = attribute('turn', 'vec4'), corner: N = (positionGeometry as N).xy;
    const ahead: N = vec2(spot.w.sin(), spot.w.cos()), across: N = vec2(ahead.y, ahead.x.negate());
    const flat: N = ahead.mul(corner.y.mul(HALF_L)).add(across.mul(corner.x.mul(HALF_W)));
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.97, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.positionNode = vec3(spot.x.add(flat.x), spot.y.add(flat.x.mul(turn.x)).add(flat.y.mul(turn.y)), spot.z.add(flat.y));

    // Pied nu : plante, talon, orteils. Le creux est négatif, le bourrelet positif.
    const c: N = vec2(corner.x.mul(turn.z), corner.y);
    const oval = (x: number, y: number, w: number, l: number): N => vec2(c.x.sub(x).div(w), c.y.sub(y).div(l)).length();
    const sole: N = oval(0.02, 0.26, 0.56, 0.36).min(oval(0.06, -0.5, 0.42, 0.3)).min(oval(0.24, -0.12, 0.3, 0.46));
    const toes: N = oval(-0.3, 0.72, 0.2, 0.14).min(oval(0.02, 0.76, 0.15, 0.1)).min(oval(0.3, 0.66, 0.17, 0.1));
    const shape: N = sole.min(toes).toVar();
    const hole: N = smoothstep(1.02, 0.74, shape), rim: N = smoothstep(0.95, 1.08, shape).mul(smoothstep(1.5, 1.12, shape));
    // Pente du bord, déduite de la variation de la forme à l'écran : le soleil rasant y accroche.
    const lean: N = c.div(vec2(0.6, 0.8)).mul(hole.mul(shape).mul(0.9).sub(rim.mul(0.5)));
    const tilt: N = ahead.mul(lean.y).add(across.mul(lean.x.mul(turn.z)));
    m.normalNode = toView(vec3(turn.x.negate().sub(tilt.x), 1, turn.y.negate().sub(tilt.y)).normalize());
    m.colorNode = mix(vec3(0.4, 0.35, 0.275), vec3(0.17, 0.142, 0.106), hole);
    const age: N = this.clock.sub(turn.w).div(LASTS);
    m.opacityNode = max(hole.mul(0.82), rim.mul(0.4)).mul(float(1).sub(smoothstep(0.35, 1, age)));
    this.mesh = new THREE.Mesh(this.geometry, m);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Un pied se pose en (x, z), dans la direction `yaw`. */
  press(x: number, z: number, yaw: number, now: number): void {
    this.side = -this.side;
    const px = x + Math.cos(yaw) * 0.09 * this.side, pz = z - Math.sin(yaw) * 0.09 * this.side, e = 0.15, y = heightAt(px, pz);
    const gx = (heightAt(px + e, pz) - y) / e, gz = (heightAt(px, pz + e) - y) / e;
    this.spot.setXYZW(this.next, px, y + 0.012, pz, yaw);
    this.turn.setXYZW(this.next, gx, gz, this.side, now);
    this.spot.needsUpdate = this.turn.needsUpdate = true;
    this.next = (this.next + 1) % this.q.tracks;
  }

  update(now: number): void {
    this.clock.value = now;
  }
}
