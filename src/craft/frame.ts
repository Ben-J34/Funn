import { WALLS, coverOf, type ShelterState } from './shelter';
import type { Matter } from './matter';
import type { PlanId } from './plans';

/**
 * Construire librement : des pièces qui s'accrochent à une trame, étage après étage. Sans Three.js, sans nom de matière.
 * Une construction a une origine, un cap et une hauteur ; tout le reste se compte en cases, en bords et en niveaux.
 * Rien ne s'effondre jamais : ce qui ne tiendrait pas ne se pose pas, ce qui en porte d'autres ne se retire pas.
 */
export type Form = 'sol' | 'mur' | 'fenetre' | 'barriere' | 'porte' | 'escalier' | 'pan' | 'faite' | 'table' | 'banc' | 'couche';
/** Où vit une forme : à plat sous les pieds, sur un bord, au-dessus de la tête, ou posée dans la case. */
type Layer = 'bas' | 'bord' | 'haut' | 'dedans';

/** Côté d'une case, hauteur d'un étage, montée d'un pan de toit, en mètres. */
export const CELL = 2, HIGH = 2.2, PITCH = 1.15;
/** Dessus d'une table et d'un banc. */
export const TABLE = 0.76, BENCH = 0.44;
/** Cases que l'on franchit sans rien dessous, et longueur du plus haut pilotis. */
const SPAN = 2, LEG = 3.4;
/** Une construction ne dépasse pas cela, de part et d'autre de sa première pièce. */
const REACH = 16, TOP = 6, MOST = 700;

export const LAYER: Record<Form, Layer> = {
  sol: 'bas', mur: 'bord', fenetre: 'bord', barriere: 'bord', porte: 'bord', escalier: 'dedans', table: 'dedans', banc: 'dedans', couche: 'dedans', pan: 'haut', faite: 'haut',
};
export const FORM_NAMES: Record<Form, string> = {
  sol: 'plancher', mur: 'mur', fenetre: 'mur à fenêtre', barriere: 'clôture', porte: 'porte', escalier: 'escalier', pan: 'pan de toit', faite: 'toit à deux pentes', table: 'table', banc: 'banc', couche: 'litière',
};
const PANEL: Form[] = ['sol', 'mur', 'fenetre', 'barriere', 'escalier', 'table', 'banc'], ROOF: Form[] = ['pan', 'faite'];
/** Ce que chaque pièce d'ouvrage sait devenir. */
const SHAPES: Partial<Record<PlanId, Form[]>> = {
  claie: PANEL, bordage: PANEL, mur: ['mur', 'fenetre', 'barriere'], moellon: ['mur', 'fenetre', 'barriere', 'sol'],
  toit: ROOF, toitepais: ROOF, toitetanche: ROOF, porte: ['porte'], litiere: ['couche'],
};
export const formsOf = (m: Matter): readonly Form[] => (m.plan && SHAPES[m.plan]) || [];
/** Pluie qu'arrête un plancher au-dessus de la tête, selon ce dont il est fait. */
const DECK: Partial<Record<PlanId, number>> = { claie: 0.4, bordage: 0.85, moellon: 1 };

/** Les quatre sens d'une case : +z, +x, -z, -x. */
export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
export interface Piece { form: Form; matter: Matter; i: number; j: number; k: number; /** Sens d'une case, ou bord : 0 vers +z, 1 vers +x. */ d: number; ajar?: boolean }
export type Place = Omit<Piece, 'matter' | 'ajar'>;

/** Bord d'une case, du côté `d`, dans sa seule écriture. */
export const edge = (i: number, j: number, d: number): [number, number, number] => (d === 0 ? [i, j, 0] : d === 1 ? [i, j, 1] : d === 2 ? [i, j - 1, 0] : [i - 1, j, 1]);
export const slot = ({ form, i, j, k, d }: Place): string => (LAYER[form] === 'bord' ? `bord ${i},${j},${k},${d}` : `${LAYER[form]} ${i},${j},${k}`);

/** Le lieu : le sol, et ce qui gêne. */
export interface Site {
  /** Hauteur du sol, en mètres du monde. */
  ground: (x: number, z: number) => number;
  /** Pourquoi rien ne peut se poser là, entre deux points au sol, sur `wide` mètres ; null si la place est libre. */
  taken: (ax: number, az: number, bx: number, bz: number, wide: number, top: number) => string | null;
}

const FULL: Form[] = ['mur', 'fenetre', 'porte'];
const WHY = {
  far: 'La construction ne s’étend pas plus loin. Il faudrait en commencer une autre.', hold: 'Rien ne la tiendrait ici.', leg: 'Le sol est trop loin dessous.',
  rise: 'Le sol monte trop ici : la pièce y entrerait.', same: 'Elle y est déjà.', stair: 'Un escalier passe là.', head: 'Il faut laisser le dessus ouvert.', bears: 'Elle en porte d’autres.',
};

export class Frame {
  private readonly pieces = new Map<string, Piece>();
  /** Cases entre chaque pièce et son appui. */
  private arms = new Map<string, number>();
  /** Relief sous chaque case et chaque bord : il ne change pas. */
  private readonly lie = new Map<string, [number, number]>();
  /** Monte à chaque changement : l'image et les corps durs s'y fient. */
  age = 0;

  constructor(readonly x: number, readonly z: number, readonly yaw: number, public y: number, private readonly ground: Site['ground']) {}

  get all(): Iterable<Piece> {
    return this.pieces.values();
  }
  get size(): number {
    return this.pieces.size;
  }

  /** Du repère de la construction à celui du monde, et retour. */
  out(a: number, b: number): [number, number] {
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw);
    return [this.x + a * c + b * n, this.z - a * n + b * c];
  }
  into(x: number, z: number): [number, number] {
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw), dx = x - this.x, dz = z - this.z;
    return [dx * c - dz * n, dx * n + dz * c];
  }
  static cell(a: number): number {
    return Math.round(a / CELL);
  }
  /** Hauteur du sol sous la construction. */
  under(x: number, z: number): number {
    return this.ground(x, z);
  }
  /** Hauteur d'un niveau. */
  level(k: number): number {
    return this.y + k * HIGH;
  }

  at(layer: Layer, i: number, j: number, k: number, d = 0): Piece | undefined {
    return this.pieces.get(layer === 'bord' ? `bord ${i},${j},${k},${d}` : `${layer} ${i},${j},${k}`);
  }
  /** Ce qui ferme une case du côté `d`. */
  side(i: number, j: number, k: number, d: number): Piece | undefined {
    const [a, b, e] = edge(i, j, d);
    return this.at('bord', a, b, k, e);
  }

  /** Le sol, au plus bas et au plus haut, sous une case ou un bord. */
  lay(p: Pick<Place, 'form' | 'i' | 'j' | 'd'>): [number, number] {
    const bord = LAYER[p.form] === 'bord', key = bord ? `${p.i},${p.j},${p.d}` : `${p.i},${p.j}`;
    let r = this.lie.get(key);
    if (!r) {
      const spots = bord ? [-1, -0.5, 0, 0.5, 1].map((t) => (p.d ? [1, t] : [t, 1])) : [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]];
      const all = spots.map(([a, b]) => this.ground(...this.out(p.i * CELL + a, p.j * CELL + b)));
      this.lie.set(key, (r = [Math.min(...all), Math.max(...all)]));
    }
    return r;
  }

  /** Cases entre cette pièce et ce qui la porte ; null si rien ne la tient. */
  private arm(p: Place, arms: ReadonlyMap<string, number>): number | null {
    const { i, j, k } = p, held = (q: Piece | undefined) => !!q && arms.has(slot(q)), bas = (a: number, b: number, c: number) => held(this.at('bas', a, b, c)), [low, high] = this.lay(p);
    switch (LAYER[p.form]) {
      case 'bord': {
        const [di, dj] = DIRS[p.d], under = this.at('bord', i, j, k - 1, p.d);
        return bas(i, j, k) || bas(i + di, j + dj, k) || (held(under) && FULL.includes(under!.form)) || (k === 0 && this.y - low < 1.8 && high - this.y < 0.9) ? 0 : null;
      }
      case 'dedans':
        if (p.form === 'escalier' && k === -1) {
          const [di, dj] = DIRS[p.d];
          return bas(i + di, j + dj, 0) && this.y - low < HIGH + 0.1 ? 0 : null;
        }
        return bas(i, j, k) || (k === 0 && Math.abs(this.y - low) < 0.7) ? 0 : null;
      default: {
        if (k === 0) {
          if (this.y - low < LEG) return 0;
        } else if (bas(i, j, k - 1) || (k === 1 && this.y - low < LEG - 1) || (LAYER[p.form] === 'haut' && bas(i, j, k))) return 0;
        if (k > 0 && DIRS.some((_, d) => {
          const w = this.side(i, j, k - 1, d);
          return held(w) && FULL.includes(w!.form);
        })) return 0;
        let least = SPAN + 1;
        for (const [di, dj] of DIRS) for (const layer of p.form === 'sol' ? (['bas'] as const) : (['bas', 'haut'] as const)) {
          const q = this.at(layer, i + di, j + dj, k), a = q && arms.get(slot(q));
          if (a !== undefined) least = Math.min(least, a + 1);
        }
        return least <= SPAN ? least : null;
      }
    }
  }

  /** Ce qui tient, de proche en proche à partir du sol. */
  private settle(without?: string): Map<string, number> {
    const arms = new Map<string, number>(), rest = [...this.pieces].filter(([key]) => key !== without).sort((a, b) => a[1].k - b[1].k), gone = without ? this.pieces.get(without) : undefined;
    if (gone) this.pieces.delete(without!);
    for (let moved = true; moved; ) {
      moved = false;
      for (const [key, p] of rest) {
        const a = this.arm(p, arms), had = arms.get(key);
        if (a !== null && (had === undefined || a < had)) {
          arms.set(key, a);
          moved = true;
        }
      }
    }
    if (gone) this.pieces.set(without!, gone);
    return arms;
  }

  /** Pourquoi cette pièce n'ira pas là ; null si elle y va. */
  refuse(p: Place, m: Matter, site: Site | null): string | null {
    const { i, j, k, form } = p, layer = LAYER[form], key = slot(p), old = this.pieces.get(key), [low, high] = this.lay(p);
    if (Math.abs(i) > REACH || Math.abs(j) > REACH || k > TOP || k < (form === 'escalier' ? -1 : layer === 'haut' ? 1 : 0) || (!old && this.size >= MOST)) return WHY.far;
    if (old && old.form === form && old.matter.key === m.key && (layer === 'bord' || form === 'sol' || old.d === p.d)) return WHY.same;
    if (layer !== 'bord') {
      if (k === 0 && high > this.y + (layer === 'bas' ? 0.14 : 0.45)) return WHY.rise;
      if ((form === 'sol' || layer === 'haut') && this.at('dedans', i, j, k - 1)?.form === 'escalier') return WHY.stair;
      if (form === 'escalier' && (this.at('bas', i, j, k + 1) || this.at('haut', i, j, k + 1))) return WHY.head;
      if (form === 'escalier' && k === -1 && this.at('bas', i, j, 0)) return WHY.stair;
    }
    if (this.arm(p, this.arms) === null) return layer !== 'bord' && this.y - low >= LEG && k < 2 ? WHY.leg : WHY.hold;
    // Une clôture à la place d'un mur ne porterait plus l'étage.
    if (old && FULL.includes(old.form) && !FULL.includes(form) && this.bears(key)) return WHY.bears;
    if (!site || old) return null;
    const [a, b, c, d] = layer === 'bord' ? (p.d ? [1, -0.9, 1, 0.9] : [-0.9, 1, 0.9, 1]) : [-0.6, 0, 0.6, 0];
    return site.taken(...this.out(i * CELL + a, j * CELL + b), ...this.out(i * CELL + c, j * CELL + d), layer === 'bord' ? 0.12 : 0.95, k > 0 ? Infinity : this.y + (layer === 'bas' ? 0.05 : 0.5));
  }

  /** Pose sans rien vérifier d'autre que la place ; rend la pièce remplacée. */
  put(p: Place, matter: Matter): Piece | null {
    const key = slot(p), old = this.pieces.get(key) ?? null;
    this.pieces.set(key, { form: p.form, matter, i: p.i, j: p.j, k: p.k, d: p.d });
    this.change();
    return old;
  }
  /** D'autres pièces tomberaient-elles sans celle-ci ? */
  private bears(key: string): boolean {
    return this.settle(key).size < this.size - 1;
  }
  /** Reprend une pièce ; faux si elle en porte d'autres. */
  take(p: Piece): boolean {
    const key = slot(p);
    if (this.pieces.get(key) !== p || this.bears(key)) return false;
    this.pieces.delete(key);
    this.change();
    return true;
  }
  swing(p: Piece): void {
    p.ajar = !p.ajar;
    this.age++;
  }
  private change(): void {
    this.arms = this.settle();
    this.age++;
  }

  /** Sens où une pièce irait d'elle-même : un escalier monte vers un plancher, un pan suit ses voisins ou s'appuie au mur du dehors. */
  lean(form: Form, i: number, j: number, k: number, view: number): number {
    if (form !== 'escalier' && form !== 'pan' && form !== 'faite') return view;
    const score = DIRS.map(([di, dj], d) => {
      let s = d === view ? 0.5 : 0;
      if (form === 'escalier') return s + (this.at('bas', i + di, j + dj, k + 1) ? 2 : 0) - (this.side(i, j, k, d) && FULL.includes(this.side(i, j, k, d)!.form) && k >= 0 ? 0.6 : 0);
      const like = (e: number) => this.at('haut', i + DIRS[e][0], j + DIRS[e][1], k);
      // Le long du faîte, on continue ; en face, on ferme le pignon.
      for (const e of [(d + 1) % 4, (d + 3) % 4]) if (like(e)?.form === form && (like(e)!.d === d || (form === 'faite' && like(e)!.d % 2 === d % 2))) s += 3;
      if (form === 'faite') return s;
      if (like(d)?.form === 'pan' && like(d)!.d === (d + 2) % 4) s += 2;
      const wall = (e: number) => FULL.includes(this.side(i, j, k - 1, e)?.form as Form);
      return s + (wall((d + 2) % 4) ? 1 : 0) - (wall(d) ? 1 : 0);
    });
    return score.indexOf(Math.max(...score));
  }

  /** Hauteur du plancher, de l'escalier ou de la table où poser le pied ou un objet, sans monter de plus de `step` ; null s'il n'y a que la terre. */
  floorAt(x: number, z: number, feet: number, step = 0.5, things = false): number | null {
    const [a, b] = this.into(x, z), i = Frame.cell(a), j = Frame.cell(b);
    if (Math.abs(i) > REACH || Math.abs(j) > REACH) return null;
    let best: number | null = null;
    for (let k = -1; k <= TOP; k++) {
      const y = this.level(k), p = this.at('dedans', i, j, k), tops = [this.at('bas', i, j, k) ? y : NaN];
      if (p?.form === 'escalier') tops.push(y + HIGH * this.climb(p, a, b));
      if (things && (p?.form === 'table' || p?.form === 'banc') && Math.abs(this.across(p, a, b)) < (p.form === 'table' ? 0.4 : 0.2) && Math.abs(this.climb(p, a, b) - 0.5) < 0.38) tops.push(y + (p.form === 'table' ? TABLE : BENCH));
      for (const t of tops) if (t <= feet + step && t > (best ?? -Infinity)) best = t;
    }
    return best;
  }
  /** Avancée dans le sens d'une pièce, de 0 à 1 ; et écart à son axe. */
  private climb(p: Piece, a: number, b: number): number {
    const [di, dj] = DIRS[p.d];
    return Math.min(1, Math.max(0, 0.5 + ((a - p.i * CELL) * di + (b - p.j * CELL) * dj) / CELL));
  }
  private across(p: Piece, a: number, b: number): number {
    const [di, dj] = DIRS[p.d];
    return (a - p.i * CELL) * dj - (b - p.j * CELL) * di;
  }

  /** Pluie arrêtée au-dessus d'une case. */
  private cover(i: number, j: number, k: number): number {
    const roof = this.at('haut', i, j, k + 1), deck = this.at('bas', i, j, k + 1);
    if (roof || deck) return Math.max(roof ? coverOf(roof.matter) : 0, (deck && DECK[deck.matter.plan!]) || 0);
    return this.at('dedans', i, j, k)?.form === 'escalier' && k < TOP ? this.cover(i, j, k + 1) : 0;
  }

  /** La pièce où l'on se tient : ce qu'elle arrête de la pluie et du froid. Null à découvert. */
  room(x: number, z: number, feet: number): (ShelterState & { cells: number; beds: number }) | null {
    const [a, b] = this.into(x, z), i = Frame.cell(a), j = Frame.cell(b), k = Math.max(0, Math.floor((feet - this.y + 0.6) / HIGH)), roof = this.cover(i, j, k);
    if (!roof) return null;
    const seen = new Set([`${i},${j},${k}`]), queue = [[i, j, k]];
    let edges = 0, held = 0, walls = 0, beds = 0, doors = 0, open = 0;
    const visit = (p: number, q: number, r: number) => {
      const key = `${p},${q},${r}`;
      if (seen.has(key)) return;
      seen.add(key);
      queue.push([p, q, r]);
    };
    for (let n = 0; n < queue.length && n < 160; n++) {
      const [p, q, r] = queue[n], thing = this.at('dedans', p, q, r);
      if (thing?.form === 'couche') beds++;
      if (thing?.form === 'escalier') visit(p, q, r + 1);
      if (this.at('dedans', p, q, r - 1)?.form === 'escalier') visit(p, q, r - 1);
      DIRS.forEach(([di, dj], d) => {
        const w = this.side(p, q, r, d);
        if (!w || w.form === 'barriere') {
          if (this.cover(p + di, q + dj, r) > 0) return visit(p + di, q + dj, r);
          edges++;
          open++;
          return;
        }
        edges++;
        walls++;
        if (w.form === 'porte') doors++;
        if (w.ajar) open++;
        held += w.ajar ? 0 : w.form === 'porte' ? 0.95 : (WALLS[w.matter.plan!] ?? 0.5) * (w.form === 'fenetre' ? 0.85 : 1);
      });
    }
    const closed = edges ? held / edges : 0;
    return { roof, closed, walls, bed: beds > 0, beds, door: doors > 0, whole: walls === edges, cells: queue.length, exposure: 0.6 + (0.02 - 0.6) * (0.45 * roof + 0.55 * closed) + (open ? 0.04 : 0) };
  }

  /** Une vraie maison : une pièce close de partout, avec une porte. */
  homely(): boolean {
    for (const p of this.all) if (p.form === 'porte') for (const [i, j] of [[p.i, p.j], [p.i + DIRS[p.d][0], p.j + DIRS[p.d][1]]]) {
      if (this.room(...this.out(i * CELL, j * CELL), this.level(p.k))?.whole) return true;
    }
    return false;
  }
  /** Dormeurs que loge la construction : un par litière à couvert, deux si tout est clos. */
  beds(): number {
    let n = 0;
    for (const p of this.all) {
      if (p.form !== 'couche') continue;
      const r = this.room(...this.out(p.i * CELL, p.j * CELL), this.level(p.k));
      n += r ? (r.whole ? 2 : 1) : 0;
    }
    return n;
  }

  /** Les matières reviennent souvent : on ne les écrit qu'une fois. */
  toJSON(): unknown {
    const kinds: Matter[] = [], rank = new Map<string, number>(), p = [...this.all].map((q) => {
      if (!rank.has(q.matter.key)) rank.set(q.matter.key, kinds.push(q.matter) - 1);
      return [q.form, q.i, q.j, q.k, q.d, rank.get(q.matter.key), ...(q.ajar ? [1] : [])];
    });
    return { y: Math.round(this.y * 1e3) / 1e3, m: kinds, p };
  }
  /** Relit une construction ; une pièce illisible est ignorée, sans emporter les autres. Null s'il n'en reste rien. */
  static read(x: number, z: number, yaw: number, raw: unknown, ground: Site['ground']): Frame | null {
    if (raw instanceof Frame) return raw;
    const o = raw as { y?: number; m?: Matter[]; p?: unknown[] } | null;
    if (!Number.isFinite(o?.y) || !Number.isFinite(yaw) || !Array.isArray(o!.m) || !Array.isArray(o!.p)) return null;
    const f = new Frame(x, z, yaw, o!.y!, ground);
    for (const row of o!.p.slice(0, MOST)) {
      if (!Array.isArray(row)) continue;
      const [form, i, j, k, d, n, ajar] = row as [Form, number, number, number, number, number, number?], m = o!.m[n];
      if (!LAYER[form] || !m?.key || !m.props || !formsOf(m).includes(form) || ![i, j, k, d].every(Number.isInteger) || Math.abs(i) > REACH || Math.abs(j) > REACH || k < -1 || k > TOP || d < 0 || d > (LAYER[form] === 'bord' ? 1 : 3)) continue;
      f.pieces.set(slot({ form, i, j, k, d }), { form, matter: m, i, j, k, d, ...(ajar && { ajar: true }) });
    }
    f.change();
    return f.size ? f : null;
  }
}

/** Milieu d'une pièce, dans le monde : c'est lui que l'on vise. */
export function heart(f: Frame, p: Place): [number, number, number] {
  const bord = LAYER[p.form] === 'bord', [x, z] = f.out(p.i * CELL + (bord && p.d ? 1 : 0), p.j * CELL + (bord && !p.d ? 1 : 0));
  return [x, f.level(p.k) + (bord ? (p.form === 'barriere' ? 0.6 : 1.1) : p.form === 'sol' ? 0 : LAYER[p.form] === 'haut' ? PITCH / 2 : p.form !== 'escalier' ? 0.3 : p.k < 0 ? HIGH - 0.35 : 0.9), z];
}

/** Pas de quart de tour, depuis le regard, dans le repère de la construction. */
const sight = (f: Frame, dir: readonly number[]): number => ((Math.round((Math.atan2(dir[0], dir[2]) - f.yaw) / (Math.PI / 2)) % 4) + 4) % 4;

export interface Aim { place: Place; /** Pourquoi elle n'ira pas ; null si elle y va. */ why: string | null; swaps: boolean }

/**
 * La place que vise le regard, parmi celles qui s'accrochent à ce qui est déjà là. À défaut, la plus proche qui serait
 * refusée, avec sa raison ; null si l'on est loin de tout.
 */
export function aim(f: Frame, form: Form, m: Matter, eye: readonly [number, number, number], dir: readonly [number, number, number], feet: number, turn: number, site: Site): Aim | null {
  const [a, b] = f.into(eye[0], eye[2]), ci = Frame.cell(a), cj = Frame.cell(b), ck = Math.max(0, Math.round((feet - f.y) / HIGH)), layer = LAYER[form], view = sight(f, dir);
  if (Math.abs(ci) > REACH + 3 || Math.abs(cj) > REACH + 3) return null;
  const found: { place: Place; score: number; swaps: boolean }[] = [];
  for (let k = ck - 1; k <= ck + 1; k++) for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) for (const d of layer === 'bord' ? [0, 1] : [0]) {
    const place: Place = { form, i, j, k, d }, c = heart(f, place), v = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]], t = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    if (t < 0.2 || t > 5.4) continue;
    const off = Math.hypot(v[0] - dir[0] * t, v[1] - dir[1] * t, v[2] - dir[2] * t), old = f.at(layer, i, j, k, d);
    if (off > (layer === 'haut' ? 1.9 : 1.35)) continue;
    // On ferme le tour avant de cloisonner : entre deux planchers, un mur attend qu'on le vise bien.
    const inner = layer === 'bord' && f.at('bas', i, j, k) && f.at('bas', i + DIRS[d][0], j + DIRS[d][1], k);
    found.push({ place, score: off + t * 0.14 + (old ? 0.55 : 0) + (inner ? 0.35 : 0), swaps: !!old });
  }
  found.sort((p, q) => p.score - q.score);
  let shy: Aim | null = null;
  for (const { place, swaps } of found) {
    if (layer !== 'bord') place.d = (f.lean(form, place.i, place.j, place.k, view) + turn) % 4;
    const why = f.refuse(place, m, site);
    if (!why) return { place, why, swaps };
    // Dire ce qui gêne là où l'on regarde, pas dans le vide.
    if (!shy && why !== WHY.hold && why !== WHY.same) shy = { place, why, swaps };
  }
  return shy ?? (found.length ? { place: found[0].place, why: WHY.hold, swaps: false } : null);
}

/** Commencer ailleurs : la première pièce fixe la trame, sa hauteur et son cap. Ou pourquoi elle ne peut pas. */
export function begin(form: Form, m: Matter, x: number, z: number, yaw: number, site: Site): { frame: Frame; place: Place; why: string | null } {
  const place: Place = { form, i: 0, j: 0, k: 0, d: 0 };
  // Un bord est à un mètre du cœur de sa case : on recule la case d'autant.
  const back = LAYER[form] === 'bord' ? 1 : 0, f = new Frame(x - Math.sin(yaw) * back, z - Math.cos(yaw) * back, yaw, 0, site.ground), [low, high] = f.lay(place);
  f.y = form === 'sol' ? high + 0.1 : (low + high) / 2;
  if (LAYER[form] === 'haut') return { frame: f, place, why: 'Il lui faut un appui : des murs, un rocher ou une ossature.' };
  if (form === 'escalier') return { frame: f, place, why: 'Un escalier s’accroche à un plancher.' };
  if (form === 'couche') return { frame: f, place, why: 'Elle s’étend sur un plancher, ou sous un abri.' };
  return { frame: f, place, why: high - low > 1.1 ? 'Le sol est trop pentu ici.' : f.refuse(place, m, site) };
}
