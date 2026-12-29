import * as THREE from 'three/webgpu';
import {
  context, Fn, If, Loop, builtinAOContext, exp, float, getViewPosition, interleavedGradientNoise, lightShadowMatrix, mix, mrt, normalView, pass, renderOutput, rtt, saturation, screenCoordinate, screenSize, screenUV, smoothstep, texture, textureSize, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { drawnFilm } from '../world/drawn';
import { thick } from '../world/mist';
import type { N } from '../world/tsl';
import { Pace } from './pace';
import { LEANEST, lean, setLean } from './lean';
import type { Quality } from './quality';
import { VEIL, raysAt } from './sunrays';

export type Backend = 'WebGPU' | 'WebGL2';

export interface View {
  renderer: THREE.WebGPURenderer;
  backend: Backend;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /** Astre dont les rayons se voient dans l'air, là où les ombres le découpent. Qualité PC seulement. */
  shafts: Shafts | null;
  /** À appeler à chaque mesure de FPS : baisse la résolution si la machine peine durablement. `cap` : débit que l'on s'est fixé. */
  adapt(fps: number, cap: number): void;
  /** Finesse à ne pas dépasser sur un écran très fin, selon le rythme choisi (`rhythm.ts`). */
  finest(ratio: number): void;
}

export interface Shafts {
  light: THREE.DirectionalLight;
  /** Direction et teinte de l'astre, densité de la brume. */
  dir: N; tint: N; haze: N;
}

/** Portée des rayons dans l'air, en mètres, et pas du parcours. */
const REACH = 42, STEPS = 18;

/** Lumière que l'air renvoie entre l'œil et le décor : pleine au soleil, nulle dans l'ombre des arbres. */
function airlight({ light, dir, tint, haze }: Shafts, depth: N, camera: THREE.PerspectiveCamera): N {
  const world: N = uniform(camera.matrixWorld), back: N = uniform(camera.projectionMatrixInverse);
  return Fn(() => {
    const view: N = getViewPosition(screenUV, depth.sample(screenUV).r, back) as N, eye: N = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    const span: N = world.mul(vec4(view, 1)).xyz.sub(eye).toVar(), far: N = span.length().toVar(), ray: N = span.div(far).toVar(), long: N = far.min(REACH).toVar();
    const step: N = long.div(STEPS), go: N = step.mul(interleavedGradientNoise(screenCoordinate.xy) as N).toVar(), lit: N = float(0).toVar(), all: N = float(0).toVar();
    Loop(STEPS, () => {
      // La brume basse prend mieux la lumière que l'air des hauteurs.
      const here: N = eye.add(ray.mul(go)).toVar(), w: N = thick(here.y).toVar();
      const at: N = (lightShadowMatrix(light) as N).mul(vec4(here, 1)).toVar(), s: N = vec3(at.x, at.y.oneMinus(), at.z).toVar();
      const inside: N = s.x.greaterThan(0).and(s.x.lessThan(1)).and(s.y.greaterThan(0)).and(s.y.lessThan(1)).and(s.z.lessThan(1));
      If(inside, () => void lit.addAssign((texture(light.shadow.map!.depthTexture!, s.xy) as N).compare(s.z).r.mul(w))).Else(() => void lit.addAssign(w));
      all.addAssign(w);
      go.addAssign(step);
    });
    const toward: N = ray.dot(dir).max(0);
    // Peu de chose dos au soleil, un voile franc vers lui : c'est là que les troncs découpent des rayons.
    const glow: N = toward.pow(4).mul(0.5).add(toward.pow(16).mul(0.25)).add(0.02);
    const full: N = glow.mul(exp(long.mul(haze).mul(-3.4)).oneMinus()).mul(smoothstep(VEIL.clear, VEIL.full, far));
    // Jamais assez pour cacher quoi que ce soit : ce qui est proche reste net, et la clarté ajoutée a un plafond.
    // Le plafond s'applique avant l'ombre des troncs : sinon il l'effacerait, et les rayons se fondraient en un voile gris.
    const capped: N = exp(full.div(-VEIL.most)).oneMinus().mul(VEIL.most);
    return vec4(tint.mul(capped).mul(smoothstep(0.08, 0.92, lit.div(all))), 1);
  })() as N;
}

/**
 * Bord d'ombre doux et sans grain. Le filtre de Three tourne ses lectures au hasard d'un point à l'autre, ce qui sème des points
 * sur la peau et le sable. Ici, une moyenne régulière : quatre lectures placées entre les cases de la carte, ou neuf si `wide`.
 */
export function smoothShadow(size: number, wide: boolean): N {
  return Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: N }) => {
    const at: N = shadowCoord.xy.mul(size).toVar(), base: N = at.add(0.5).floor().toVar(), f: N = at.add(0.5).sub(base).toVar();
    // Poids et place de chaque lecture, sur un axe puis sur l'autre.
    const taps: [N, N][] = (wide
      ? [[vec2(4).sub(f.mul(3)), (w: N) => vec2(3).sub(f.mul(2)).div(w).sub(2)], [vec2(7), (w: N) => f.add(3).div(w)], [f.mul(3).add(1), (w: N) => f.div(w).add(2)]]
      : [[vec2(3).sub(f.mul(2)), (w: N) => vec2(2).sub(f).div(w).sub(1)], [f.mul(2).add(1), (w: N) => f.div(w).add(1)]]
    ).map(([w, place]) => { const k = (w as N).toVar(); return [k, (place as (w: N) => N)(k).toVar()]; });
    const lit: N = float(0).toVar();
    for (const [wy, y] of taps) for (const [wx, x] of taps) {
      lit.addAssign((texture(depthTexture, base.sub(0.5).add(vec2(x.x, y.y)).div(size)) as N).compare(shadowCoord.z).mul(wx.x).mul(wy.y));
    }
    // Au bord du cadre, l'ombre s'efface au lieu d'être coupée net.
    const rim: N = shadowCoord.xy.sub(0.5).abs();
    return mix(lit.div(wide ? 144 : 16), float(1), smoothstep(0.42, 0.495, rim.x.max(rim.y)));
  }) as unknown as N;
}

/** Calque de ce que l'occlusion ambiante ignore : herbe, feuilles, menus objets. Elle les redessinerait pour rien. */
export const DETAIL = 1;
/** Calque que seule la caméra d'ombre voit : arbres simplifiés, dessinés dans la carte et jamais à l'écran. */
export const CAST = 2;

/**
 * Pour les feuilles et les herbes (`material.contextNode`) : quatre lectures d'ombre au lieu de neuf. Elles couvrent l'écran plusieurs
 * fois et leur ombre se perd dans leur propre détail.
 */
export const leafShade = (q: Quality): N => context({ shadowFilter: smoothShadow(q.shadowSize, false) } as object) as N;

/** Crée le moteur de rendu. Three bascule seul en WebGL2 sans WebGPU ; ?gl=1 force ce repli. */
/**
 * Agrandit une image avec netteté : courbe de Catmull-Rom en cinq lectures, puis chaque point s'écarte un peu de ses voisins,
 * sans les dépasser de beaucoup, sinon un liseré clair borderait les troncs.
 */
function enlarged(image: N): N {
  return Fn(() => {
    const size: N = vec2(textureSize(image) as N).toVar(), p: N = screenUV.mul(size).toVar(), c: N = p.sub(0.5).floor().add(0.5).toVar(), f: N = p.sub(c).toVar();
    const w0: N = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1: N = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1).toVar(), w2: N = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)).toVar(), w3: N = f.mul(f).mul(f.mul(0.5).sub(0.5));
    const wm: N = w1.add(w2).toVar(), a: N = c.sub(1).div(size).toVar(), m: N = c.add(w2.div(wm)).div(size).toVar(), z: N = c.add(2).div(size).toVar(), lo: N = w0.toVar(), hi: N = w3.toVar();
    const read = (x: N, y: N): N => (image.sample(vec2(x, y)) as N).rgb.toVar();
    const here = read(m.x, m.y), up = read(m.x, a.y), down = read(m.x, z.y), left = read(a.x, m.y), right = read(z.x, m.y);
    const k0: N = wm.x.mul(wm.y).toVar(), k1: N = wm.x.mul(lo.y).toVar(), k2: N = wm.x.mul(hi.y).toVar(), k3: N = lo.x.mul(wm.y).toVar(), k4: N = hi.x.mul(wm.y).toVar();
    const curve: N = here.mul(k0).add(up.mul(k1)).add(down.mul(k2)).add(left.mul(k3)).add(right.mul(k4)).div(k0.add(k1).add(k2).add(k3).add(k4));
    const crisp: N = curve.add(here.sub(up.add(down).add(left).add(right).mul(0.25)).mul(0.3));
    const least: N = here.min(up).min(down).min(left).min(right), most: N = here.max(up).max(down).max(left).max(right);
    return vec4(crisp.clamp(least.sub(0.03), most.add(0.03)).clamp(0, 1), 1);
  })() as N;
}

/** Image du style Dessin, tons posés : ni courbe filmique ni occlusion, une lueur autour des clartés. `fine` : finesse de cette lueur. */
function inked(color: N, fine: number): N {
  // Un seul point brûlé, étalé par la lueur, tacherait un quart du ciel : la clarté est plafonnée avant.
  const held: N = vec4(color.rgb.clamp(0, 4), 1), halo = bloom(held, 0.3, 0.55, 0.85);
  halo.setResolutionScale(fine);
  return renderOutput(drawnFilm(held, (halo as N).rgb), THREE.NoToneMapping);
}

/**
 * Occlusion ambiante, lissée : profondeur et normales des seuls objets opaques, à demi-résolution. Une seule matière pour tous, sans texture
 * ni éclairage : seules la forme et la normale comptent.
 */
function hollows(scene: THREE.Scene, camera: THREE.PerspectiveCamera): N {
  const pre = pass(scene, camera, { samples: 0 });
  pre.transparent = false;
  pre.setResolutionScale(0.5);
  pre.setMRT(mrt({ output: normalView }));
  pre.overrideMaterial = new THREE.MeshNormalNodeMaterial({ side: THREE.DoubleSide });
  pre.setLayers(new THREE.Layers());
  const shade: N = ao(pre.getTextureNode('depth'), pre.getTextureNode(), camera);
  // Le creux sous un objet, le pied d'un mur : à portée de main, pas plus.
  shade.radius.value = 0.6;
  shade.scale.value = 1.35;
  // Ce qui est plus d'un empan devant ne compte pas : sinon une personne assombrit le décor autour d'elle.
  shade.thickness.value = 0.35;
  shade.resolutionScale = 0.5;
  // Son grain se répète tous les cinq points : la moyenne d'un carré de cinq l'efface. Seuls comptent les voisins de même profondeur.
  const raw: N = shade.getTextureNode(), deep: N = pre.getTextureNode('depth'), { near, far } = camera;
  const range = (uv: N): N => float(near * far).div(float(far).sub(deep.sample(uv).r.mul(far - near)));
  const smooth: N = rtt(Fn(() => {
    const here: N = range(screenUV).toVar(), sum: N = float(0).toVar(), all: N = float(0).toVar();
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const uv: N = screenUV.add(vec2(x, y).div(screenSize)), w: N = exp(range(uv).sub(here).abs().div(here).mul(-14));
      sum.addAssign(raw.sample(uv).r.mul(w));
      all.addAssign(w);
    }
    return vec4(vec3(sum.div(all)), 1);
  })());
  smooth.setResolutionScale(0.5);
  return smooth;
}

export async function createView(canvas: HTMLCanvasElement, q: Quality): Promise<View> {
  const forceWebGL = new URLSearchParams(location.search).has('gl');
  const renderer = new THREE.WebGPURenderer({
    canvas,
    // Opaque : le bord des feuilles garde une part de transparence, et le fond de la page y ferait des points clairs.
    alpha: false,
    antialias: q.msaa,
    forceWebGL,
    // Un téléphone n'a qu'une puce : lui demander la plus rapide ne ferait que la garder éveillée.
    ...(q.post && { powerPreference: 'high-performance' as const }),
  });
  // `?tons=agx` montre la même image avec l'autre courbe, pour comparer.
  renderer.toneMapping = new URLSearchParams(location.search).get('tons') === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const most = Math.min(Math.max(devicePixelRatio, q.minPixelRatio), q.maxPixelRatio), pace = new Pace(devicePixelRatio, Math.min(most, q.post ? Math.max(devicePixelRatio, q.startPixelRatio) : q.startPixelRatio), most, LEANEST);
  // Sur un téléphone, le canevas a la finesse de l'écran et la scène est dessinée plus petite, puis agrandie avec soin (`enlarged`) :
  // laissé au navigateur, l'agrandissement floute tout.
  const glass = q.post ? 0 : Math.max(most, Math.min(devicePixelRatio, 3));
  const scaled: { setResolutionScale(v: number): unknown }[] = [];
  const refine = (ratio: number) => (glass ? scaled.forEach((s) => s.setResolutionScale(ratio / glass)) : renderer.setPixelRatio(ratio));
  renderer.setPixelRatio(glass || pace.ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  await renderer.init();

  const isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  let pipeline: THREE.RenderPipeline | null = null;
  let finish: ((rays: N, last: boolean) => N) | null = null, dressed = false, away: ((uv: N) => N) | null = null, deepOf: N | null = null, air: N | null = null;
  /** Force des rayons : le soleil est-il dans le champ, ou tout près ? */
  const beams: N = uniform(0), gaze = new THREE.Vector3();

  const self: View = {
    shafts: null,
    renderer,
    backend: isWebGPU ? 'WebGPU' : 'WebGL2',
    finest(ratio) {
      const now = glass ? pace.limit(Math.min(most, ratio)) : null;
      if (now) refine(now);
    },
    adapt(fps, cap) {
      const ratio = pace.measure(fps, cap);
      if (ratio) refine(ratio);
      if (pace.lean !== lean.level) setLean(pace.lean);
    },
    render(scene, camera) {
      if (!q.post) {
        // Sans effets, il reste le lissage des bords : sur un petit écran, un point isolé se voit autant.
        if (!pipeline) {
          pipeline = new THREE.RenderPipeline(renderer);
          pipeline.outputColorTransform = false;
          const whole = pass(scene, camera), seen: N = rtt(q.drawn ? inked(whole.getTextureNode('output'), 0.25) : renderOutput(whole.getTextureNode('output')), null, null, { type: THREE.UnsignedByteType }), clean: N = rtt(fxaa(seen), null, null, { type: THREE.UnsignedByteType });
          scaled.push(whole, seen, clean);
          refine(pace.ratio);
          pipeline.outputNode = enlarged(clean);
        }
        pipeline.render();
        return;
      }
      if (q.drawn) {
        if (!pipeline) {
          pipeline = new THREE.RenderPipeline(renderer);
          pipeline.outputColorTransform = false;
          const main = pass(scene, camera);
          // Dans les creux, `DrawnLight` retient la clarté du ciel : une ombre bleue et douce, jamais un trait noir.
          main.contextNode = builtinAOContext(hollows(scene, camera).sample(screenUV).r);
          pipeline.outputNode = fxaa(inked(main.getTextureNode('output'), 0.5)) as N;
        }
        pipeline.render();
        return;
      }
      if (!pipeline) {
        pipeline = new THREE.RenderPipeline(renderer);
        const smooth = hollows(scene, camera), { near, far } = camera;
        const main = pass(scene, camera);
        // Elle n'assombrit que la lumière indirecte : le soleil direct a déjà ses ombres.
        main.contextNode = builtinAOContext(smooth.sample(screenUV).r);
        const color: N = main.getTextureNode('output'), halo: N = (bloom(color, 0.2, 0.6, 0.95) as N).rgb;
        finish = (rays, last) => {
          // Netteté : chaque point s'écarte un peu de la moyenne de ses voisins, sans jamais les dépasser de beaucoup.
          const near = (x: number, y: number): N => color.sample(screenUV.add(vec2(x, y).div(screenSize))).rgb.min(4);
          const here: N = color.rgb, soft: N = near(1, 0).add(near(-1, 0)).add(near(0, 1)).add(near(0, -1)).mul(0.25).toVar();
          const crisp: N = here.add(here.min(4).sub(soft).mul(0.26).clamp(here.mul(-0.22), here.mul(0.22))).max(0);
          const lit: N = crisp.add(halo).add(rays);
          const edge: N = smoothstep(0.35, 0.95, screenUV.sub(0.5).length());
          // Un peu de contraste autour du gris moyen, comme un tirage photo.
          const graded: N = saturation(lit, 0.93).div(0.18).pow(1.04).mul(0.18).mul(mix(vec3(1), vec3(0.76, 0.78, 0.82), edge));
          // Les escaliers et les points isolés se jugent sur l'image telle qu'on la voit : lissage en dernier, tons déjà posés.
          const seen: N = renderOutput(vec4(graded, 1));
          return last ? fxaa(seen) as N : seen;
        };
        pipeline.outputColorTransform = false;
        pipeline.outputNode = finish(vec3(0), false);
        // Pour les rayons, la profondeur de l'image entière, troncs et feuilles compris : sinon un arbre proche se voile comme le ciel derrière lui.
        const whole: N = main.getTextureNode('depth');
        away = (uv) => float(near * far).div(float(far).sub(whole.sample(uv).r.mul(far - near)));
        deepOf = whole;
      } else if (!dressed && self.shafts?.light.shadow.map?.depthTexture) {
        // Les rayons lisent la carte d'ombre, qui n'existe qu'une fois la première image dessinée.
        dressed = true;
        air = rtt(airlight(self.shafts, deepOf!, camera));
        (air as N).setResolutionScale(0.5);
        // Le grain du parcours s'annule sur un carré de quatre points : d'où seize lectures, à un point de l'image réduite d'écart.
        // Seuls comptent les voisins de même profondeur : sinon un halo entoure rochers et oiseaux devant le ciel.
        const rays: N = Fn(() => {
          const here: N = away!(screenUV).toVar(), sum: N = vec3(0).toVar(), all: N = float(0).toVar();
          for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [-1.5, -0.5, 0.5, 1.5]) {
            const uv: N = screenUV.add(vec2(x, y).mul(2).div(screenSize)).toVar(), w: N = exp(away!(uv).sub(here).abs().div(here).mul(-6)).add(0.001).toVar();
            sum.addAssign((air as N).sample(uv).rgb.mul(w));
            all.addAssign(w);
          }
          return sum.div(all).mul(beams);
        })();
        pipeline.outputNode = finish!(rays, true);
        pipeline.needsUpdate = true;
      }
      if (air && self.shafts) {
        beams.value = raysAt(camera.getWorldDirection(gaze).dot(self.shafts.dir.value), camera.fov, camera.aspect);
        // Dos au soleil, le parcours n'est même pas calculé.
        air.autoUpdate = beams.value > 0;
      }
      pipeline.render();
    },
  };
  return self;
}
