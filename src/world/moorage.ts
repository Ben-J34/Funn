import { craftOf, type Craft } from '../craft/raft';
import type { Matter } from '../craft/matter';
import { PORT } from '../survival/works';
import type { Ground } from '../survival/save';
import type { Structure } from './camp';
import { HULLS } from './hulls';
import { QUAY, fromQuay } from './quay';
import { JETTY } from './steading';
import { heightAt } from './terrain';

/**
 * Où un bateau se range de lui-même en arrivant : le long d'un ponton, sinon d'un port, jamais au hasard d'une plage
 * quand il y a mieux. Pontons et quais ont le même repère : l'origine au bord de l'eau, z vers le large.
 */
export interface Planks { x: number; z: number; yaw: number; port: boolean }
/** Une place à couple, et le sable au pied de la rampe. */
export interface Moorage { x: number; z: number; yaw: number; foot: [number, number] }

/** Ce qui permet d'accoster sur une île, tel que la sauvegarde le garde : tes pontons, ceux des autres, puis le port. */
export function planksOf(land: Pick<Ground, 'camp' | 'village' | 'wake'> | undefined): Planks[] {
  const [wx, wz] = land?.wake ?? [0, 0], far = (s: { x: number; z: number }) => Math.hypot(s.x - wx, s.z - wz);
  const own = ((land?.camp ?? []) as Structure[]).filter((s) => s.matter?.plan === 'ponton').sort((a, b) => Number(!!a.theirs) - Number(!!b.theirs) || far(a) - far(b));
  return [...own.map(({ x, z, yaw }) => ({ x, z, yaw, port: false })), ...(land?.village?.works ?? []).filter((w) => w.n === PORT).map(({ x, z, yaw }) => ({ x, z, yaw, port: true }))];
}

/** Demi-largeur et demi-longueur à la flottaison. */
export const beamOf = (kind: Craft): [number, number] => (kind === 'radeau' ? [0.75, 1] : [(HULLS[kind].twin + HULLS[kind].half) * 0.92, HULLS[kind].long * 0.93]);

/** Toutes les places qui iraient à cette coque, la meilleure d'abord. */
export function moorages(planks: readonly Planks[], kind: Craft): Moorage[] {
  const [half, long] = beamOf(kind), arm = kind !== 'radeau' && HULLS[kind].arm > 0, out: Moorage[] = [];
  for (const p of planks) {
    const h = (a: number, b: number) => heightAt(...fromQuay(p, a, b)), side = p.port ? QUAY.pier : JETTY.half;
    let back = (p.port ? QUAY.ramp : JETTY.ramp) + 0.7;
    while (back < 9 && h(0, -back) < 0.3) back += 0.3;
    const foot = fromQuay(p, 0, -back);
    // Au port, l'autre côté est celui du passeur. Il faut du fond d'un bout à l'autre ; à défaut, sous le milieu.
    for (const deep of [true, false]) for (const s of p.port ? [1] : [-1, 1]) for (const b of p.port ? [QUAY.berth, QUAY.berth + 1.5] : [5, 5.6, 6.2, 4.3]) {
      const a = s * (side + half + 0.18), fits = (deep ? [-0.8, 0, 0.8] : [0]).every((t) => h(a, b + t * long) < -0.5);
      // Un balancier se tient du côté du large, jamais contre les planches.
      if (fits) out.push({ x: fromQuay(p, a, b)[0], z: fromQuay(p, a, b)[1], yaw: p.yaw + (arm && s > 0 ? Math.PI : 0), foot });
    }
  }
  return out;
}

/** La place où l'on accoste, et où l'on pose le pied, d'après la partie sauvegardée. */
export const landingOf = (land: Parameters<typeof planksOf>[0], parts: Matter[]): Moorage | null => moorages(planksOf(land), craftOf(parts))[0] ?? null;
