import type { PlanId } from '../craft/plans';
import { stormAt } from './climate';

/**
 * L'eau douce : la garder, l'élever, la mener aux champs. Sans Three.js.
 * Elle ne fait qu'une chose, descendre : une conduite part d'une eau en hauteur, ou du bout d'une autre, et finit plus bas.
 */
/** Ce que l'on boit : au bord de l'eau, une longue gorgée ; un pot, une outre. Part de la soif apaisée. */
export const SIP = 0.35, GULP = 0.3;
/** Gorgées que tient une outre. */
export const SKIN = 4;

/** Un ouvrage tel que l'eau le voit : `flow` donne la hauteur de l'eau à l'entrée et à la sortie d'une conduite. */
export interface Duct { matter: { plan?: PlanId }; x: number; z: number; yaw: number; flow?: [number, number]; since?: number }

/** Longueur d'une conduite, pente la plus douce, hauteur où elle court si rien ne l'en empêche, et la plus haute de ses fourches. */
export const PIPE = { long: 3.6, fall: 0.12, high: 1.1, tall: 2.6 };
/** Hauteur où chaque ouvrage livre son eau : la citerne au-dessus de son sol, la roue au-dessus de la rivière. */
export const HEAD = { citerne: 1.05, roue: 3.3 };
/** Jusqu'où l'on accroche une conduite à ce qui la nourrit, et combien chacun en nourrit à la suite. */
const GRIP = { citerne: 1.7, roue: 2.6, conduite: 0.75 };
const FEEDS = { citerne: 4, roue: 14 };
/** Une parcelle boit à cette distance d'une conduite. */
export const SEEP = 2.3;
/** Jours pendant lesquels une citerne garde l'averse, et un pot que l'on y verse. */
const HOLDS = 2.4, POURED = 0.6;

export const isPipe = (s: Duct): boolean => s.matter.plan === 'conduite';
export const isHead = (s: Duct): boolean => s.matter.plan === 'citerne' || s.matter.plan === 'roue';
/** Les deux bouts d'une conduite : l'eau entre par le premier. */
export const mouthOf = (s: Duct): [number, number] => [s.x - (Math.sin(s.yaw) * PIPE.long) / 2, s.z - (Math.cos(s.yaw) * PIPE.long) / 2];
export const endOf = (s: Duct): [number, number] => [s.x + (Math.sin(s.yaw) * PIPE.long) / 2, s.z + (Math.cos(s.yaw) * PIPE.long) / 2];

/** Une citerne a-t-elle encore de l'eau ? Elle se remplit à chaque averse. `since` : dernier pot versé. */
export function holds(s: Duct, days: number): boolean {
  if (s.matter.plan !== 'citerne') return true;
  if (s.since !== undefined && days - s.since < POURED && days >= s.since) return true;
  for (let t = 0; t <= HOLDS; t += 0.06) if (stormAt(days - t) > 0.6) return true;
  return false;
}

/** Toutes les conduites où l'eau court, chacune avec son rang depuis la source. */
export function running(all: readonly Duct[], days: number): Map<Duct, number> {
  const pipes = all.filter((s) => isPipe(s) && s.flow), wet = new Map<Duct, number>();
  for (const head of all) {
    if (!isHead(head) || !holds(head, days)) continue;
    const kind = head.matter.plan as 'citerne' | 'roue';
    let front = pipes.filter((p) => { const [x, z] = mouthOf(p); return Math.hypot(x - head.x, z - head.z) < GRIP[kind]; }), left = FEEDS[kind];
    for (let n = 1; front.length && left > 0; n++) {
      const next: Duct[] = [];
      for (const p of front) {
        if (wet.has(p) || left-- <= 0) continue;
        wet.set(p, n);
        const [x, z] = endOf(p);
        next.push(...pipes.filter((q) => !wet.has(q) && q.flow![0] <= p.flow![1] + 0.02 && Math.hypot(mouthOf(q)[0] - x, mouthOf(q)[1] - z) < GRIP.conduite));
      }
      front = next;
    }
  }
  return wet;
}

/** Ce point reçoit-il l'eau d'une conduite ? */
export function watered(x: number, z: number, wet: Iterable<Duct>): boolean {
  for (const p of wet) {
    const dx = x - p.x, dz = z - p.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw), along = Math.max(-PIPE.long / 2, Math.min(PIPE.long / 2, dx * s + dz * c));
    if (Math.hypot(dx - s * along, dz - c * along) < SEEP) return true;
  }
  return false;
}

/** D'où peut partir une conduite, près d'un point : une eau en hauteur, ou le bout libre d'une autre conduite. */
export function tapNear(all: readonly Duct[], x: number, z: number, reach: number, ground: (x: number, z: number) => number, level: (x: number, z: number) => number): { x: number; z: number; level: number } | null {
  let best: { x: number; z: number; level: number } | null = null, least = reach;
  for (const s of all) {
    if (!isHead(s) && !(isPipe(s) && s.flow)) continue;
    const [ax, az] = isPipe(s) ? endOf(s) : [s.x, s.z];
    if (isPipe(s) && all.some((q) => q !== s && isPipe(q) && Math.hypot(mouthOf(q)[0] - ax, mouthOf(q)[1] - az) < 0.2)) continue;
    const d = Math.hypot(ax - x, az - z);
    if (d < least) [best, least] = [{ x: ax, z: az, level: isPipe(s) ? s.flow![1] : (s.matter.plan === 'citerne' ? ground(s.x, s.z) : level(s.x, s.z)) + HEAD[s.matter.plan as 'citerne' | 'roue'] }, d];
  }
  return best;
}

export type Blocked = 'monte' | 'haut';
/** Pose une conduite depuis une prise d'eau, dans une direction. Elle suit le sol tant qu'elle descend ; sinon, elle dit pourquoi. */
export function lay(tap: { x: number; z: number; level: number }, dx: number, dz: number, off: number, ground: (x: number, z: number) => number): { x: number; z: number; yaw: number; flow: [number, number] } | Blocked {
  const at = (d: number): [number, number] => [tap.x + dx * (off + d), tap.z + dz * (off + d)], from = tap.level - 0.02;
  const end = Math.min(from - PIPE.fall, ground(...at(PIPE.long)) + PIPE.high);
  for (const k of [0.25, 0.5, 0.75, 1]) {
    const h = from + (end - from) * k - ground(...at(PIPE.long * k));
    if (h < 0.1) return 'monte';
    // Le premier quart pend encore à ce qui la nourrit : aucune fourche dessous.
    if (k > 0.25 && h > PIPE.tall) return 'haut';
  }
  const [x, z] = at(PIPE.long / 2);
  return { x, z, yaw: Math.atan2(dx, dz), flow: [from, end] };
}
