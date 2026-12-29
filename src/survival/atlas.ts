import { townSeed } from './neighbours';
import { BASES, type BaseId, type Matter } from '../craft/matter';
import { kindOf } from '../craft/shelter';
import { farNumber, farOf, RELIC_NOTES } from './isles';
import { LODE_NAMES, oreOf, type Lode } from './lodes';
import type { Ground, Place } from './save';
import { kindAt, TITLES } from './works';

/**
 * La carte que l'on dresse en marchant, une par île, sans Three.js. Elle ne montre que ce que l'on a vu : une case s'éclaire
 * quand on passe près d'elle, ou qu'on la voit de haut, et ce qui mérite d'y revenir s'y note tout seul.
 */
/** Côté d'une case, en mètres : un diviseur de la taille de chaque île. */
export const CELL = 6;
/** Ce que l'on voit autour de soi au ras du sol, et au mieux depuis une hauteur. */
export const SIGHT = 18, FARSIGHT = 52;
/** Une matière est rare sur une île quand elle fait moins que cette part de ce qu'on y ramasse. */
const RARE = 0.072;
/** Deux trouvailles de même matière plus proches que cela n'en font qu'une. */
const APART = 17;
const MOST = 90, PINS = 24;

/** `what` : `filon:3`, `m:nacre`, `lieu:source`, ou `repere` pour ce que le joueur note lui-même. */
export interface Note { what: string; x: number; z: number }
export interface Charted { seen: string; notes: Note[] }

/** Portée du regard : on voit plus loin de haut, moins loin sous les arbres. */
export const outlook = (height: number, jungle: number): number => Math.min(FARSIGHT, SIGHT + Math.max(0, height - 2) * 2.1) * (1 - 0.4 * Math.min(1, Math.max(0, jungle)));

export class Chart {
  readonly side: number;
  /** Un octet par case : vu ou non. */
  readonly cells: Uint8Array;
  readonly notes: Note[] = [];
  /** Change à chaque case ou note nouvelle. */
  age = 0;
  private last = '';

  constructor(readonly size: number, from?: Charted) {
    this.side = Math.round(size / CELL);
    this.cells = new Uint8Array(this.side * this.side);
    if (!from) return;
    const raw = unpacked(from.seen);
    for (let i = 0; i < this.cells.length; i++) this.cells[i] = ((raw[i >> 3] ?? 0) >> (i & 7)) & 1;
    this.notes.push(...from.notes.map((n) => ({ ...n })));
  }

  save(): Charted {
    const raw = new Uint8Array(Math.ceil(this.cells.length / 8));
    this.cells.forEach((v, i) => (raw[i >> 3] |= v << (i & 7)));
    return { seen: btoa(String.fromCharCode(...raw)), notes: this.notes };
  }

  get blank(): boolean {
    return !this.cells.some(Boolean);
  }
  private index(x: number, z: number): [number, number] {
    return [Math.floor((x / this.size + 0.5) * this.side), Math.floor((z / this.size + 0.5) * this.side)];
  }
  seen(x: number, z: number): boolean {
    const [i, j] = this.index(x, z);
    return i >= 0 && j >= 0 && i < this.side && j < this.side && this.cells[j * this.side + i] === 1;
  }

  /** Éclaire ce que l'on voit d'ici. Sans effet tant qu'on n'a pas bougé d'une demi-case. */
  look(x: number, z: number, reach: number): void {
    const key = `${Math.round((x / CELL) * 2)},${Math.round((z / CELL) * 2)},${Math.round(reach / 4)}`;
    if (key === this.last) return;
    this.last = key;
    const [i0, j0] = this.index(x - reach, z - reach), [i1, j1] = this.index(x + reach, z + reach);
    for (let j = Math.max(0, j0); j <= Math.min(this.side - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.side - 1, i1); i++) {
      const cx = ((i + 0.5) / this.side - 0.5) * this.size, cz = ((j + 0.5) / this.side - 0.5) * this.size, k = j * this.side + i;
      if (this.cells[k] || Math.hypot(cx - x, cz - z) > reach) continue;
      this.cells[k] = 1;
      this.age++;
    }
  }

  /** Note une trouvaille ; faux si elle y était déjà. */
  note(what: string, x: number, z: number): boolean {
    const once = !what.startsWith('m:');
    if (this.notes.length >= MOST || this.notes.some((n) => n.what === what && (once || Math.hypot(n.x - x, n.z - z) < APART))) return false;
    this.notes.push({ what, x: +x.toFixed(1), z: +z.toFixed(1) });
    this.age++;
    return true;
  }
  /** Un repère à soi, là où l'on veut. */
  pin(x: number, z: number): boolean {
    if (this.notes.filter((n) => n.what === 'repere').length >= PINS) return false;
    this.notes.push({ what: 'repere', x: +x.toFixed(1), z: +z.toFixed(1) });
    this.age++;
    return true;
  }
  unpin(x: number, z: number): void {
    const i = this.notes.findIndex((n) => n.what === 'repere' && Math.hypot(n.x - x, n.z - z) < 0.2);
    if (i < 0) return;
    this.notes.splice(i, 1);
    this.age++;
  }
  /** Oublie les filons qui se sont refermés. */
  prune(lodes: readonly (Lode | null)[]): void {
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      if (!n.what.startsWith('filon:') || lodes.some((l) => l && `filon:${l.n}` === n.what)) continue;
      this.notes.splice(i, 1);
      this.age++;
    }
  }
}

function unpacked(s: string): Uint8Array {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}

/** Relit une carte ; absente si elle est illisible. */
export function readChart(v: unknown): Charted | undefined {
  const c = v as Partial<Charted> | null | undefined;
  if (!c || typeof c !== 'object' || typeof c.seen !== 'string' || c.seen.length > 4000) return undefined;
  const ok = (n: Partial<Note> | null): n is Note => !!n && typeof n.what === 'string' && n.what.length < 60 && Number.isFinite(n.x) && Number.isFinite(n.z) && Math.abs(n.x!) < 1e3 && Math.abs(n.z!) < 1e3;
  return { seen: c.seen, notes: Array.isArray(c.notes) ? c.notes.filter(ok).slice(0, MOST + PINS).map(({ what, x, z }) => ({ what, x, z })) : [] };
}

/** Ce qui est rare ici, d'après tout ce qu'on peut y ramasser. Ce qui ne vient que là l'est toujours. */
export function rarities(all: readonly { key: string; native?: boolean }[]): Set<string> {
  const count = new Map<string, number>(), out = new Set<string>();
  for (const p of all) {
    count.set(p.key, (count.get(p.key) ?? 0) + 1);
    if (p.native) out.add(p.key);
  }
  for (const [k, n] of count) if (n < all.length * RARE) out.add(k);
  return out;
}

/** Un signe sur la carte. `glyph` : un dessin à l'encre ; `matter` : son portrait ; `tint` : la couleur d'une veine. */
export type Glyph = 'maison' | 'grenier' | 'feu' | 'eau' | 'champ' | 'enclos' | 'ponton' | 'coffre' | 'epave' | 'vestige' | 'volcan' | 'pierres' | 'ouvrage' | 'piquets' | 'radeau' | 'nasse' | 'repere' | 'filon' | 'matiere';
export interface Sign { glyph: Glyph; name: string; x: number; z: number; matter?: Matter; /** Vidé, ou pas encore debout. */ faint?: boolean; /** Posé par le joueur : il peut l'ôter. */ own?: boolean }

/** Ce que chaque ouvrage montre ; ce qui n'y est pas ne se note pas. */
const DRAWN: Record<string, Glyph> = {
  grenier: 'grenier', foyer: 'feu', four: 'feu', fumoir: 'feu', puits: 'eau', citerne: 'eau', roue: 'eau', parcelle: 'champ', enclos: 'enclos', ponton: 'ponton', coffre: 'coffre', atelier: 'coffre', nasse: 'nasse',
};
const SITES: Record<string, [Glyph, string]> = { source: ['eau', 'Une source'], epave: ['epave', 'L’épave'], braises: ['feu', 'Le foyer des trois'], cratere: ['volcan', 'Le volcan'], pierres: ['pierres', 'Les pierres dressées'] };

/** La matière d'une note, y compris celle qui ne vient que d'ici. */
function matterOf(key: string, id: Place, seed: number): Matter | null {
  const n = farNumber(id), own = n ? farOf(seed, n).kin.find((m) => m.key === key) : null;
  return own ?? BASES[key.split('~')[0] as BaseId] ?? null;
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
type Built = { x: number; z: number; frame?: unknown; matter?: Matter; theirs?: true };
/** Tout ce que la carte d'une île montre, du plus discret au plus important. Ce qui se touche n'est noté qu'une fois. */
export function signsOf(id: Place, seed: number, land: Partial<Ground>, notes: readonly Note[], raft?: { x: number; z: number } | null): Sign[] {
  const out: Sign[] = [], far = farNumber(id);
  const add = (s: Sign, apart = 9) => {
    if (!out.some((o) => o.glyph === s.glyph && o.name === s.name && Math.hypot(o.x - s.x, o.z - s.z) < apart)) out.push(s);
  };
  for (const { what, x, z } of notes) {
    const [kind, key = ''] = what.split(/:(.*)/s);
    if (kind === 'm') {
      const matter = matterOf(key, id, seed);
      if (matter) add({ glyph: 'matiere', name: matter.name, matter, x, z });
    }
  }
  for (const s of (land.camp ?? []) as Built[]) {
    if (s.theirs) {
      // Un seul signe pour tout leur campement.
      if (s.matter?.plan === 'grenier') add({ glyph: 'maison', name: 'Des voisins', x: s.x, z: s.z });
      continue;
    }
    const plan = s.matter?.plan ?? '', glyph = s.frame ? 'maison' : (DRAWN[plan] ?? (s.matter && kindOf(s.matter) ? 'maison' : null));
    if (glyph) add({ glyph, name: s.frame ? 'Construction' : s.matter!.name, x: s.x, z: s.z }, glyph === 'champ' || glyph === 'coffre' ? 13 : 7);
  }
  for (const { what, x, z } of notes) {
    const [kind, key = ''] = what.split(/:(.*)/s);
    if (kind === 'filon') {
      const l = land.lodes?.find((o) => o?.n === +key);
      if (!l) continue;
      const ore = oreOf(seed, id, l.n), title = capital(LODE_NAMES[ore] ?? 'veine');
      out.push({ glyph: 'filon', name: l.gone === undefined ? title : `${title}, vidée`, matter: BASES[ore], x: l.x, z: l.z, ...(l.gone !== undefined && { faint: true }) });
    } else if (kind === 'lieu') {
      const [glyph, name] = key === 'vestige' && far ? (['vestige', RELIC_NOTES[farOf(seed, far).relic].name] as const) : (SITES[key] ?? []);
      if (glyph) out.push({ glyph, name: name!, x, z });
    }
  }
  for (const w of land.village?.works ?? []) out.push({ glyph: 'ouvrage', name: capital(TITLES[kindAt(townSeed(seed, id), w.n)]), x: w.x, z: w.z });
  const { yard } = land.village ?? {};
  if (yard) out.push({ glyph: 'piquets', name: 'Un chantier', x: yard.x, z: yard.z, faint: true });
  if (raft) out.push({ glyph: 'radeau', name: 'Ton bateau', ...raft });
  for (const n of notes) if (n.what === 'repere') out.push({ glyph: 'repere', name: 'Ton repère', x: n.x, z: n.z, own: true });
  return out;
}

const PARTS: [number, string][] = [[0.98, 'Tu la connais tout entière.'], [0.72, 'Il t’en reste peu à voir.'], [0.45, 'Tu en connais à peu près la moitié.'], [0.2, 'Tu en as vu un bon bout.'], [0, 'Le reste est encore blanc.']];
/** Ce que l'on connaît d'une île, dit sans chiffre. */
export const known = (share: number): string => PARTS.find(([s]) => share >= s)![1];
