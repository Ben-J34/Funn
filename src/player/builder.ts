import type * as THREE from 'three/webgpu';
import { aim, begin, formsOf, type Form, type Frame, type Place, type Site } from '../craft/frame';
import type { Matter } from '../craft/matter';
import type { Camp } from '../world/camp';
import { heightAt } from '../world/terrain';

/**
 * Ce que l'on s'apprête à bâtir : la place que vise le regard, la forme choisie pour cette pièce, son sens.
 * Rien ici ne touche au sac : `game.ts` décide, celui-ci montre.
 */
export interface Plan { frame: Frame; place: Place; matter: Matter; /** Pourquoi elle n'ira pas là. */ why: string | null; swaps: boolean; /** Première pièce d'une construction nouvelle. */ fresh: boolean }

/** Formes que l'on tourne à la main ; un mur suit son bord. */
const TURNS: Form[] = ['escalier', 'pan', 'faite', 'table', 'banc', 'couche'];
/** Entre deux visées, en secondes. */
const PACE = 0.08;
/** Où commence une construction, devant soi. */
const AHEAD = 2.4;

export class Builder {
  /** Dernière forme choisie pour chaque sorte de pièce. */
  private readonly forms = new Map<string, number>();
  private turns = 0;
  private now: Plan | null = null;
  private since = Infinity;
  private seen = '';
  /** Lieux déjà sondés : ni le relief, ni les arbres, ni les rochers ne bougent. */
  private readonly known = new Map<string, string | null>();
  private readonly site: Site;

  constructor(private readonly camp: Camp, taken: Site['taken']) {
    this.site = {
      ground: heightAt,
      taken: (ax, az, bx, bz, wide, top) => {
        const key = `${[ax, az, bx, bz].map((n) => n.toFixed(1)).join()},${wide},${top.toFixed(1)}`;
        if (this.known.size > 3000) this.known.clear();
        let why = this.known.get(key);
        if (why === undefined) this.known.set(key, (why = taken(ax, az, bx, bz, wide, top)));
        return why;
      },
    };
  }

  /** Forme que prendra cette pièce ; rien si elle ne se bâtit pas. */
  formOf(m: Matter): Form | undefined {
    const all = formsOf(m);
    return all[(this.forms.get(m.plan ?? '') ?? 0) % all.length];
  }
  choices(m: Matter): number {
    return formsOf(m).length;
  }
  /** Passe à la forme suivante. */
  next(m: Matter): void {
    this.forms.set(m.plan ?? '', ((this.forms.get(m.plan ?? '') ?? 0) + 1) % Math.max(1, formsOf(m).length));
    this.turns = 0;
    this.since = Infinity;
  }
  turn(): void {
    this.turns++;
    this.since = Infinity;
  }
  /** Tourner cette pièce changerait-il quelque chose ? */
  turnable(m: Matter): boolean {
    const f = this.formOf(m);
    return !!f && (TURNS.includes(f) || !!this.now?.fresh);
  }
  /** Quelque chose a changé autour : on regarde de nouveau. */
  stir(): void {
    this.known.clear();
    this.since = Infinity;
  }

  /** La place visée avec `m` en main ; recalculée de temps en temps seulement. */
  plan(m: Matter, eye: THREE.Vector3, forward: THREE.Vector3, feet: number, dt = 0): Plan | null {
    this.since += dt;
    const form = this.formOf(m);
    if (!form) return (this.now = null);
    if (this.since < PACE && this.seen === m.key) return this.now;
    this.since = 0;
    this.seen = m.key;
    return (this.now = this.look(form, m, eye, forward, feet));
  }

  private look(form: Form, m: Matter, eye: THREE.Vector3, forward: THREE.Vector3, feet: number): Plan | null {
    let shy: Plan | null = null;
    const from = [eye.x, eye.y, eye.z] as const, dir = [forward.x, forward.y, forward.z] as const;
    for (const [{ frame }] of this.camp.frames) {
      if (Math.hypot(frame!.x - eye.x, frame!.z - eye.z) > 48) continue;
      const at = aim(frame!, form, m, from, dir, feet, this.turns, this.site);
      if (!at) continue;
      const plan = { frame: frame!, place: at.place, matter: m, why: at.why, swaps: at.swaps, fresh: false };
      if (!at.why) return plan;
      shy ??= plan;
    }
    const flat = Math.hypot(forward.x, forward.z) || 1, x = eye.x + (forward.x / flat) * AHEAD, z = eye.z + (forward.z / flat) * AHEAD;
    // Trop près d'une autre pour en commencer une : c'est à elle que l'on voulait s'accrocher.
    if (shy && [0, 1, 2, 3, 4, 5, 6, 7, 8].some((i) => this.camp.framed(x + Math.sin(i * 0.785) * (i && 2.2), z + Math.cos(i * 0.785) * (i && 2.2)))) return shy;
    const { frame, place, why } = begin(form, m, x, z, Math.atan2(forward.x, forward.z) + ((this.turns % 6) * Math.PI) / 12, this.site);
    return { frame, place, matter: m, why, swaps: false, fresh: true };
  }
}
