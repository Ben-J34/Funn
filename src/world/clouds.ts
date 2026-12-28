import * as THREE from 'three/webgpu';
import { Fn, If, Loop, clamp, dot, exp, float, max, mix, smoothstep, sqrt, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { cloudDrift } from './gusts';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Plafond et épaisseur des cumulus, en unités de nuage (un kilomètre environ). */
const BASE = 1, DEEP = 0.62;
/** L'image déborde un peu sous l'horizon. */
const RIM = 1.03;

/**
 * Cumulus en volume. Le rayon traverse la couche pas à pas et cherche à chaque pas l'ombre portée vers le soleil ;
 * c'est cher, donc calculé à part dans une image du ciel entier, une bande par image du jeu. Le ciel, l'eau et l'ambiance la lisent.
 *
 * Dans l'image : R lumière directe reçue, V lumière du ciel, B minceur (liseré à contre-jour), A couverture.
 */
export class Clouds {
  readonly target: THREE.RenderTarget;
  private readonly quad: THREE.QuadMesh;
  private band = 0;
  private fresh = false;

  constructor(private readonly q: Quality, tex: Textures, sunDir: N, overcast: N) {
    this.target = new THREE.RenderTarget(q.cloudSize, q.cloudSize, { depthBuffer: false, generateMipmaps: false });
    const read = (at: N): N => (texture(tex.noise, at) as N).level(0);
    /** Épaisseur de vapeur en un point ; `y` : de 0 à la base à 1 au sommet de la couche. */
    const vapour = (p: N, y: N, fine: boolean): N => {
      const at: N = p.xz.add(cloudDrift), wide: N = read(at.mul(0.053)).r, lump: N = read(at.mul(0.17).add(0.4)).r;
      const heap: N = wide.mul(0.62).add(lump.mul(0.38)), low: N = float(0.545).sub(overcast.mul(0.32));
      // Colonne de vapeur : plus l'air est humide, plus le bourgeon monte. Base plate, sommet rond.
      const top: N = smoothstep(low, low.add(0.13), heap).toVar();
      const body: N = top.sub(y.mul(y).mul(0.75).add(y.mul(0.35))).mul(smoothstep(-0.02, 0.1, y));
      if (!fine) return body;
      const curl: N = read(vec2(at.x.mul(0.9).add(y.mul(0.35)), at.y.mul(0.9).sub(y.mul(0.27)))).r.mul(0.6).add(read(vec2(at.x.mul(0.62).sub(y.mul(0.4)), at.y.mul(0.62).add(y.mul(0.5)))).g.mul(0.4));
      return body.sub(curl.oneMinus().mul(0.62).mul(y.mul(0.7).add(0.45)));
    };
    const m = new THREE.NodeMaterial(), steps = q.cloudSteps;
    m.fragmentNode = Fn(() => {
      const c: N = (uv() as N).sub(0.5).mul(2 * RIM).toVar(), r2: N = dot(c, c).toVar(), out: N = vec4(0, 0, 0, 0).toVar();
      const up: N = r2.oneMinus().div(r2.add(1)).toVar();
      If(up.greaterThan(-0.02), () => {
        const dir: N = vec3(c.x.mul(up.add(1)), up.max(0), c.y.mul(up.add(1))).toVar();
        // La Terre est ronde : à l'horizon, la couche reste à distance finie.
        const climb: N = sqrt(dir.y.mul(dir.y).add(0.0045)).toVar(), near: N = float(BASE).div(climb), step: N = float(DEEP).div(climb).div(steps).min(0.5).toVar();
        // Décalage ordonné : neuf points voisins se partagent un pas. `read()` les réunit, sinon les petits nuages ne sont que des points.
        const spot: N = (uv() as N).mul(q.cloudSize).floor(), grain: N = spot.x.mul(0.06711056).add(spot.y.mul(0.00583715)).fract().mul(52.9829189).fract().toVar();
        const go: N = near.add(step.mul(grain)).toVar(), through: N = float(1).toVar(), lit: N = float(0).toVar(), sky: N = float(0).toVar();
        const toSun: N = vec3(sunDir.x, max(sunDir.y, 0.12), sunDir.z).normalize().toVar();
        Loop(steps, ({ i }: { i: N }) => {
          const y: N = float(i).add(grain).div(steps).toVar(), p: N = dir.mul(go).toVar(), thick: N = vapour(p, y, true).toVar();
          If(thick.greaterThan(0).and(through.greaterThan(0.03)), () => {
            const dense: N = clamp(thick.mul(4.5), 0, 1).mul(16).toVar(), shade: N = float(0).toVar();
            for (const reach of [0.05, 0.14, 0.3]) {
              const q2: N = p.add(toSun.mul(reach));
              shade.addAssign(max(vapour(q2, y.add(toSun.y.mul(reach / DEEP)), false), 0).mul(reach * 11));
            }
            const veil: N = exp(dense.mul(step).negate()), part: N = through.mul(veil.oneMinus());
            // Au bord, la lumière rebondit moins : le creux des bourgeons se dessine.
            lit.addAssign(part.mul(exp(shade.mul(-1.5)).mul(0.8).add(exp(shade.mul(-0.35)).mul(0.2))).mul(exp(thick.mul(-14)).mul(-0.35).add(1)));
            sky.addAssign(part.mul(y.mul(0.75).add(0.25)));
            through.mulAssign(veil);
          });
          go.addAssign(step);
        });
        const cover: N = through.oneMinus().toVar(), k: N = max(cover, 0.001);
        // Très loin, les nuages se fondent dans la brume.
        out.assign(vec4(lit.div(k), sky.div(k), through.mul(cover).mul(4), cover.mul(smoothstep(-0.01, 0.05, up))));
      });
      return out;
    })();
    this.quad = new THREE.QuadMesh(m);
  }

  /** Lit le ciel dans la direction `dir`, avec un peu de déchiqueté au bord, que l'image est trop grossière pour porter. */
  read(dir: N, tex: Textures): N {
    const at: N = dir.xz.div(max(dir.y, 0).add(1)).div(2 * RIM).add(0.5).toVar();
    const fray: N = (texture(tex.noise, at.mul(11).add(time.mul(0.0004))) as N).level(0).g.sub(0.5);
    const spot: N = at.add(fray.mul(0.0035)).toVar(), wide = 1 / this.q.cloudSize, c: N = vec4(0).toVar(), sum: N = float(0).toVar();
    // Moyenne de neuf points, pesée par la couverture : un point vide n'assombrit pas son voisin.
    for (const [x, y] of [[-1, -0.5], [0.5, -1], [1, 0.5], [-0.5, 1]]) {
      const s: N = (texture(this.target.texture, spot.add(vec2(x * wide, y * wide))) as N).level(0).toVar();
      c.addAssign(vec4(s.rgb.mul(s.a), s.a));
      sum.addAssign(s.a);
    }
    c.assign(vec4(c.rgb.div(max(sum, 0.001)), c.a.mul(0.25)));
    return vec4(c.rgb, smoothstep(0.03, 0.85, c.a.add(fray.mul(0.22).mul(c.a).mul(c.a.oneMinus()).mul(4))));
  }

  /** Recalcule une bande ; tout le ciel d'un coup la première fois. */
  update(renderer: THREE.WebGPURenderer, whole = false): void {
    const { target, q } = this, n = whole || !this.fresh ? 1 : q.cloudBands, size = q.cloudSize / n;
    const before = renderer.getRenderTarget(), clear = renderer.autoClear;
    this.band = (this.band + 1) % n;
    this.fresh = true;
    target.scissorTest = true;
    target.scissor.set(0, this.band * size, q.cloudSize, size);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
    renderer.setRenderTarget(before);
    renderer.autoClear = clear;
  }
}

/** Couleur d'un nuage : face au soleil, à l'ombre, et liseré quand il passe devant l'astre. */
export const cloudTone = (c: N, lit: N, shade: N, rim: N, toward: N): N =>
  mix(shade.mul(c.g.mul(0.75).add(0.55)), lit, clamp(c.r, 0, 1)).add(rim.mul(toward.pow(5)).mul(clamp(c.b, 0, 1)));
