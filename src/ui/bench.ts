import { ChartView, type ChartActions } from './chart';
import { edgeState, wearOf } from '../craft/wear';
import { MAX_PARTS, assemble, canAssemble, omen, usesOf, type Assembly, type EffectKind } from '../craft/assemble';
import { Bag, type Stack } from '../craft/bag';
import type { Belt } from '../craft/belt';
import { ALL_NEEDS, NEEDS, footing, needOf, type Need } from '../craft/needs';
import { BRANCHES, PLANS, ROLE_INFO, begins, discovery, fits, formula, gather, handy, insight, planOf, ponder, rolesOf, type Discovery, type DiscoveryId, type PlanId, type Role } from '../craft/plans';
import { PROPERTIES, USES, type Matter, type Property, type Use } from '../craft/matter';
import { makeState, rankOfMake } from '../craft/make';
import { FAMILIES, FAMILY_LABELS, byProperty, familyOf, familyOfPlan, isTool, sorted, type Family } from '../craft/sort';
import { REALMS, isFish, weight, type BeastId, type Page as Page_ } from '../survival/bestiary';
import { KNACKS, type Knack } from '../survival/eras';
import { readAid } from './aid';
import type { Thumbs } from './thumbs';

const SORTS: Record<Property, string> = { durete: 'Dur', souplesse: 'Souple', inflammabilite: 'Inflammable', vivant: 'Vivant', instabilite: 'Instable' };
const USE_LABELS: Record<Use, string> = {
  frapper: 'Frapper', trancher: 'Trancher', lier: 'Lier', bruler: 'Brûler', eclairer: 'Éclairer', nourrir: 'Nourrir',
};
const OMENS = {
  calme: 'Rien ne bouge.',
  trouble: 'Un léger frémissement parcourt les pièces.',
  menace: 'Les pièces tremblent. Quelque chose va se passer.',
};
const EFFECT_TEXT: Record<EffectKind, string> = {
  embrasement: 'Une étincelle, et tout s’embrase ! Tu le lâches juste à temps.',
  detonation: 'Une détonation sourde. Il n’en reste que des morceaux.',
  croissance: 'L’assemblage bourgeonne : de jeunes pousses jaillissent autour de toi.',
  resonance: 'Il vibre, et l’île répond : tu perçois chaque matière à travers le décor.',
  levitation: 'Ton poids s’efface. Autour de toi, les choses quittent le sol.',
};
/** Où l'on range : comment cela s'appelle, et ce qu'on y met d'un geste. */
export interface Shelf { name: string; title: string; into: string; family: 'matiere' | 'vivre' }
const COFFRE: Shelf = { name: 'Coffre', title: 'Dans le coffre', into: 'Mettre au coffre', family: 'matiere' };
export const SHELVES: Partial<Record<string, Shelf>> = {
  coffre: COFFRE,
  grenier: { name: 'Grenier', title: 'Dans le grenier', into: 'Mettre au grenier', family: 'vivre' },
  atelier: { name: 'Établi', title: 'Sur l’établi', into: 'Poser sur l’établi', family: 'matiere' },
};
const PAGES = { coffre: 'Coffre', atelier: 'Assembler', sac: 'Sac', carnet: 'Carnet', reglages: 'Réglages' } as const;
export type Page = keyof typeof PAGES;
/** Un trait par page : on les reconnaît sans lire, au bout du pouce. */
const ICONS: Record<Page | 'fermer', string> = {
  coffre: 'M3 10h18v9H3zM3 10c0-3 2-5 5-5h8c3 0 5 2 5 5M10 10v4h4v-4',
  sac: 'M8 8V6a4 4 0 0 1 8 0v2M6 8h12l1.5 12h-15zM9 13h6',
  atelier: 'M4 20l9-9M11 5l8 8M9 7l4-4 8 8-4 4',
  carnet: 'M12 6c-2-1.6-5-2-9-2v14c4 0 7 .4 9 2 2-1.6 5-2 9-2V4c-4 0-7 .4-9 2zM12 6v14',
  reglages: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  fermer: 'M6 6l12 12M18 6L6 18',
};
/** Les cinq parts du carnet : ce qui reste à trouver, ce qui l'est, les îles, ce qui y vit, et les jours passés. */
export type Part = 'idees' | 'trouve' | 'carte' | 'vivant' | 'jours';
/** Ce que montre l'atelier quand on compose : tout, une qualité, ou un rôle recherché. */
type View = Property | `r:${Role}` | null;

export interface BenchActions {
  assemble(parts: Matter[], n: number): Assembly | null;
  drop(matter: Matter, all: boolean): void;
  hold(matter: Matter): void;
  eat(matter: Matter): void;
  /** Libère les mains. */
  release(): void;
  /** Clé de l'objet tenu. */
  holding(): string | null;
  /** Du sac au coffre ouvert (`into`), ou l'inverse. */
  stow(matter: Matter, n: number, into: boolean): void;
  /** Met à la ceinture, ou l'en retire. */
  strap(matter: Matter): void;
  close(): void;
  /** Où en est l'île, en une ligne ; rien tant que son cercle n'a pas été vu. */
  chronicle(): string | null;
  /** La saison, en une ligne. */
  almanac(): string;
  /** Ce qu'on a vu et pris de vivant, et de quoi en montrer le portrait. */
  beasts: ReadonlyMap<BeastId, Page_>;
  /** Le journal, du plus récent au plus ancien. */
  diary(): { title: string; lines: string[] }[];
  /** L'époque où l'on est, le chemin vers la suivante, et les tours de main : ceux qu'on a, ceux qui se proposent. */
  era(): { name: string; share: number; scent: string; offer: readonly Knack[]; have: readonly Knack[] };
  learn(k: Knack): void;
  /** Combien de fois on a réfléchi à chaque pressentiment ; gardé avec la partie. */
  pondered: Map<DiscoveryId, number>;
  portray(el: HTMLElement, id: BeastId): void;
  /** Les cartes des îles connues, et ce qu'on peut y noter. */
  atlas: Omit<ChartActions, 'paint'>;
  /** La page des réglages ; `redraw` la redessine après un choix. */
  settings(redraw: () => void): HTMLElement[];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

function button(text: string, run: () => void, className = ''): HTMLButtonElement {
  const b = el('button', text, className);
  b.onclick = run;
  return b;
}

function icon(name: keyof typeof ICONS): HTMLElement {
  const i = el('i', '', 'icon');
  i.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  return i;
}

function meter(label: string, value: number): HTMLElement {
  const row = el('div', label, 'meter');
  const bar = el('span');
  bar.style.setProperty('--v', value.toFixed(2));
  row.append(bar);
  return row;
}

/** À quoi sert une chose : ses rôles si elle entre dans une création, sinon ce qu'elle sait faire. */
function purpose(matter: Matter): HTMLElement[] {
  const uses = usesOf(matter), best = USES.filter((u) => uses[u] >= 0.25).sort((a, b) => uses[b] - uses[a]).slice(0, 3);
  const roles = rolesOf(matter, uses), out: HTMLElement[] = [];
  if (roles.length) out.push(el('p', `Peut servir de : ${roles.map((r) => `${ROLE_INFO[r].name} (${ROLE_INFO[r].sense})`).join(', ')}`, 'role'));
  // Une pièce à bâtir ne se juge pas à son tranchant : on rappelle ce qu'on en a compris.
  if (matter.plan && familyOf(matter) === 'camp') out.push(el('p', discovery(matter.plan).note));
  else if (best.length) out.push(el('p', `Bon pour : ${best.map((u) => USE_LABELS[u].toLowerCase()).join(', ')}`));
  const make = makeState(matter.make), edge = edgeState(matter);
  if (make) out.push(el('p', make));
  if (edge) out.push(el('p', edge));
  return out.length ? out : [el('p', 'Une matière, rien de plus pour l’instant.')];
}

/** Panneau du sac : ranger et tenir, assembler, relire ses découvertes. */
export class Bench {
  private readonly root = document.getElementById('bench')!;
  private parts: Matter[] = [];
  private last: Assembly | null = null;
  /** Ce qui vient d'être assemblé, et combien de fois. */
  private made: { parts: Matter[]; n: number } = { parts: [], n: 1 };
  /** Combien en faire d'un coup. */
  private count = 1;
  private page: Page = 'sac';
  /** Où revenir en quittant les réglages. */
  private back: Page = 'sac';
  /** Contenu du coffre ouvert. */
  private chest: Bag | null = null;
  private where: Shelf = COFFRE;
  /** Au coffre, un toucher déplace tout le tas. */
  private heap = false;
  /** Objet dont on lit le détail, par sa clé. */
  private chosen: string | null = null;
  private sort: View = null;
  /** Composer à partir des matières, ou refaire ce que l'on connaît ; et, là, de quelle famille. */
  private redoing = false;
  private kind: Family | null = null;
  /** Idée que l'on suit à l'atelier : les rôles déjà éclairés, dans l'ordre où les poser. */
  private quest: Role[] = [];
  /** Question en attente avant un mélange sans nom ; tout autre toucher l'efface. */
  private doubt = false;
  /** Catégories, trouvailles et bêtes dépliées dans le carnet. */
  private readonly unfolded = new Set<string>();
  private part: Part | null = null;
  private readonly chart: ChartView;
  /** Besoin auquel on borne les idées. */
  private need: Need | null = null;
  /** Idées déjà lues ; les autres sont signalées. */
  private readonly told: Set<DiscoveryId>;
  /** Dernière case touchée : la toucher deux fois de suite met l'objet en main. */
  private tapped = { key: '', at: 0 };
  /** Arrivés depuis la dernière ouverture. */
  private readonly fresh = new Set<string>();

  constructor(
    private readonly bag: Bag, private readonly belt: Belt, private readonly known: ReadonlySet<DiscoveryId>,
    private readonly thumbs: Thumbs, private readonly actions: BenchActions,
  ) {
    this.told = new Set(this.ideas().map((d) => d.id));
    this.chart = new ChartView({ ...actions.atlas, paint: (el, m) => thumbs.paint(el, m) }, () => this.open && this.page === 'carnet' && this.part === 'carte' && this.render());
    // Un glissement du doigt passe d'une page à l'autre.
    let from: PointerEvent | null = null;
    this.root.addEventListener('pointerdown', (e) => (from = e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.sorter .chips, .map') ? null : e));
    this.root.addEventListener('pointerup', (e) => {
      const dx = from ? e.clientX - from.clientX : 0, dy = from ? e.clientY - from.clientY : 0;
      from = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) this.turn(dx < 0 ? 1 : -1);
    });
  }

  /** Les pressentiments du moment, les plus neufs d'abord. */
  private ideas(): Discovery[] {
    const all = BRANCHES.flatMap((b) => b.items).filter((d) => insight(d.id, this.known) === 'pressenti');
    return this.told ? [...all.filter((d) => !this.told.has(d.id)), ...all.filter((d) => this.told.has(d.id))] : all;
  }

  private get aid(): number {
    return readAid();
  }

  /** Nombre d'idées que le carnet n'a pas encore montrées. */
  get news(): number {
    return this.ideas().filter((d) => !this.told.has(d.id)).length + (this.actions.era().offer.length ? 1 : 0);
  }

  /** Les idées que le sac permet déjà ; rien si l'on ne veut pas d'aide. */
  get ready(): number {
    return this.aid ? this.ideas().filter((d) => handy(d.id, this.bag.list(), usesOf)).length : 0;
  }

  /** Une idée qui revient au réveil, de préférence faisable. */
  thought(): string | null {
    const all = this.ideas(), close = this.aid ? all.filter((d) => handy(d.id, this.bag.list(), usesOf)) : [], from = close.length ? close : all;
    return from.length ? from[Math.floor(Math.random() * from.length)].hint : null;
  }

  private get pages(): Page[] {
    return (Object.keys(PAGES) as Page[]).filter((p) => p !== 'reglages' && (p !== 'coffre' || this.chest));
  }

  get at(): Page {
    return this.page;
  }

  /** Ouvre une page, du haut. */
  go(page: Page): void {
    if (page === 'reglages') this.back = this.page;
    this.page = page;
    this.last = null;
    this.render();
    this.root.querySelector('.scroll')!.scrollTop = 0;
  }

  /** Ouvre le carnet à une de ses parts. */
  turnTo(part: Part): void {
    this.part = part;
    this.go('carnet');
  }
  get reading(): Part | null {
    return this.page === 'carnet' ? this.part : null;
  }

  /** Page suivante ou précédente, sans dépasser les bouts. */
  turn(by: number): void {
    const next = this.pages[this.pages.indexOf(this.page) + by];
    if (next) this.go(next);
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  /** Sur un téléphone debout, le menu prend tout l'écran : derrière, il n'y a rien à dessiner. */
  get covers(): boolean {
    return this.open && this.root.clientWidth >= innerWidth - 1;
  }

  toggle(open: boolean, page: Page = 'sac', chest: Bag | null = null, where: Shelf = COFFRE): void {
    this.where = where;
    this.root.hidden = !open;
    this.chest = chest;
    if (open) {
      this.part = null;
      this.chart.open();
      this.go(page);
    } else {
      this.parts = [];
      this.quest = [];
      if (this.sort?.startsWith('r:')) this.sort = null;
      this.fresh.clear();
    }
  }

  /** Signale une chose qu'on ne possédait pas encore. */
  mark(matter: Matter): void {
    this.fresh.add(matter.key);
  }

  render(): void {
    const scroll = this.root.querySelector('.scroll')?.scrollTop ?? 0;
    // En haut, les réglages ; en bas, sous le pouce, les pages et la fermeture.
    const top = el('header'), gear = button('', () => this.go(this.page === 'reglages' ? this.back : 'reglages')), tabs = el('nav');
    gear.append(icon('reglages'), el('span', PAGES.reglages));
    gear.setAttribute('aria-pressed', String(this.page === 'reglages'));
    top.append(gear);
    for (const page of this.pages) {
      const b = button('', () => this.go(page)), news = page === 'carnet' ? this.news : 0;
      b.append(icon(page), el('span', page === 'coffre' ? this.where.name : PAGES[page]));
      if (news) b.append(el('b', String(news)));
      b.setAttribute('aria-pressed', String(this.page === page));
      tabs.append(b);
    }
    const close = button('', () => this.actions.close(), 'close');
    close.append(icon('fermer'));
    close.setAttribute('aria-label', 'Fermer');
    tabs.append(close);

    const body = el('div', '', 'scroll');
    const foot: HTMLElement[] = [];
    if (this.page === 'reglages') body.append(...this.actions.settings(() => this.open && this.page === 'reglages' && this.render()));
    else if (this.page === 'carnet') body.append(...this.journal());
    else if (this.page === 'coffre' && this.chest) body.append(...this.store(this.chest));
    else if (this.page === 'atelier') {
      this.root.replaceChildren(top, this.table(), body, tabs);
      if (this.last) body.append(this.outcome(this.last));
      body.append(this.sorter(), ...(this.redoing ? this.again() : [this.grid(this.shown())]));
      body.scrollTop = scroll;
      return;
    } else {
      const stacks = sorted(this.bag.list());
      if (!stacks.length) body.append(el('p', 'Vide. La plage et le pied des arbres ont de quoi le remplir.', 'none'));
      for (const f of FAMILIES) {
        const own = stacks.filter((s) => familyOf(s.matter) === f);
        if (own.length) body.append(el('h3', FAMILY_LABELS[f]), this.grid(own));
      }
      const s = stacks.find((x) => x.matter.key === this.chosen);
      if (s) foot.push(this.detail(s));
    }
    this.root.replaceChildren(top, body, ...foot, tabs);
    body.scrollTop = scroll;
  }

  /** Coffre et sac l'un sous l'autre : toucher une chose la fait changer de côté. */
  private store(chest: Bag): HTMLElement[] {
    const row = (title: string, stacks: Stack[], into: boolean, none: string) => {
      const list = el('div', '', 'grid');
      if (!stacks.length) list.append(el('p', none, 'none'));
      for (const { matter, count } of stacks) {
        const tile = button('', () => this.after(() => this.actions.stow(matter, this.heap ? count : 1, into)), 'tile');
        tile.append(this.picture(matter), el('span', matter.name));
        if (count > 1) tile.append(el('b', String(count)));
        tile.setAttribute('aria-label', `${into ? this.where.into : 'Reprendre'} : ${matter.name}`);
        list.append(tile);
      }
      return [el('h3', title), list];
    };
    const mode = el('div', '', 'chips');
    for (const heap of [false, true]) {
      const b = button(heap ? 'Tout le tas' : 'Un par un', () => this.after(() => (this.heap = heap)));
      b.setAttribute('aria-pressed', String(this.heap === heap));
      mode.append(b);
    }
    const mine = sorted(this.bag.list()), theirs = sorted(chest.list());
    const { family } = this.where;
    mode.append(
      button(family === 'vivre' ? 'Ranger les vivres' : 'Ranger les matières', () => this.after(() => mine.filter((s) => familyOf(s.matter) === family).forEach((s) => this.actions.stow(s.matter, s.count, true)))),
      button('Tout reprendre', () => this.after(() => theirs.forEach((s) => this.actions.stow(s.matter, s.count, false)))),
    );
    return [mode, ...row(this.where.title, theirs, false, 'Vide.'), ...row('Dans ton sac', mine, true, 'Ton sac est vide.')];
  }

  /** Emplacements, présage et bouton d'assemblage : toujours visibles, le sac défile dessous. */
  private table(): HTMLElement {
    const box = el('div', '', 'table'), slots = el('div');
    slots.id = 'slots';
    for (let i = 0; i < MAX_PARTS; i++) {
      const part = this.parts[i];
      const b = button(part ? '' : i === 0 ? 'Cœur' : '+', () => {
        this.parts.splice(i, 1);
        this.render();
      }, part ? 'tile' : 'empty');
      b.disabled = !part;
      if (part) {
        b.append(this.picture(part), el('span', part.name));
        b.title = 'Retirer';
      }
      slots.append(b);
    }
    const mood = omen(this.parts), asking = this.doubt, right = planOf(this.parts, usesOf) !== null;
    const felt = new Set(BRANCHES.flatMap((b) => b.items).map((d) => d.id).filter((id) => insight(id, this.known) === 'pressenti'));
    const started = !right && begins(this.parts, felt, usesOf);
    // En série : seulement ce que l'on sait faire, et sans mauvaise surprise.
    const most = right && mood === 'calme' ? this.bag.times(this.parts) : 1, times = (this.count = Math.max(1, Math.min(this.count, most)));
    this.doubt = false;
    const line = el('p', this.parts.length < 2 ? 'Deux pièces au moins. La première, le cœur, pèse plus.' : right ? `Les pièces s’accordent. ${makeState(this.preview(this.parts).make) ?? ''}` : started && mood === 'calme' ? 'Un début d’idée. Il manque encore quelque chose.' : OMENS[mood], mood);
    line.id = 'omen';
    const build = () => {
      const n = right ? times : 1, result = this.actions.assemble(this.parts, n);
      if (!result) return;
      this.last = result;
      this.made = { parts: this.parts, n };
      this.count = 1;
      this.parts = [];
      this.render();
      this.root.querySelector('.scroll')!.scrollTop = 0;
    };
    if (asking) {
      const ask = el('div', '', 'doubt'), row = el('div', '', 'actions'), since = performance.now();
      ask.setAttribute('role', 'alert');
      row.append(
        button('Garder les pièces', () => this.render(), 'main'),
        // Un double toucher sur « Assembler » ne vaut pas une réponse.
        button('Essayer quand même', () => performance.now() - since > 400 && build()),
      );
      ask.append(el('p', started ? 'Il manque une pièce à cette idée. Assemblées ainsi, celles-ci seront consommées.' : 'Cela ne ressemble à aucune création du carnet. Les pièces seront consommées.'), row);
      box.append(slots, ask);
      return box;
    }
    const make = button(times > 1 ? `Assembler ×${times}` : 'Assembler', () => {
      if (right) return build();
      this.doubt = true;
      this.render();
    });
    make.id = 'make';
    make.disabled = !canAssemble(this.parts);
    box.append(slots, make, line);
    if (most > 1) {
      const step = el('div'), set = (text: string, n: number, name: string) => {
        const b = button(text, () => this.after(() => (this.count = n)));
        b.disabled = n < 1 || n > most || n === times;
        b.setAttribute('aria-label', name);
        return b;
      };
      step.id = 'count';
      step.append(set('−', times - 1, 'Un de moins'), el('b', String(times)), set('+', times + 1, 'Un de plus'), set(`Tout (${most})`, most, 'Autant que possible'));
      box.append(step);
    }
    return box;
  }

  /** Ce que l'atelier propose, selon ce que l'on cherche. */
  private shown(): Stack[] {
    const all = this.bag.list(), by = this.sort;
    if (!by) return sorted(all);
    if (!by.startsWith('r:')) return byProperty(all, by as Property);
    return sorted(all).filter(({ matter }) => fits(by.slice(2) as Role, matter, usesOf(matter)));
  }

  /** Composer ou refaire, puis de quoi trier : les rôles de l'idée suivie et les qualités d'un côté, les familles de l'autre. */
  private sorter(): HTMLElement {
    const box = el('div', '', 'sorter'), pair = el('div', '', 'pair'), row = el('div', '', 'chips');
    const pick = (into: HTMLElement, name: string, on: boolean, run: () => void, className = '') => {
      const b = button(name, () => this.after(run), className);
      b.setAttribute('aria-pressed', String(on));
      into.append(b);
    };
    if (PLANS.some((p) => this.known.has(p.id))) {
      pick(pair, 'Composer', !this.redoing, () => (this.redoing = false));
      pick(pair, 'Refaire', this.redoing, () => (this.redoing = true));
      box.append(pair);
    }
    if (this.redoing) {
      const has = new Set(PLANS.filter((p) => this.known.has(p.id)).map((p) => familyOfPlan(p.id)));
      pick(row, 'Tout', !this.kind, () => (this.kind = null));
      for (const f of FAMILIES) if (has.has(f)) pick(row, FAMILY_LABELS[f], this.kind === f, () => (this.kind = f));
    } else {
      pick(row, 'Tout', !this.sort, () => (this.sort = null));
      for (const r of new Set(this.quest)) pick(row, ROLE_INFO[r].name, this.sort === `r:${r}`, () => (this.sort = `r:${r}`), 'sought');
      for (const k of Object.keys(SORTS) as Property[]) pick(row, SORTS[k], this.sort === k, () => (this.sort = k));
    }
    box.append(row);
    return box;
  }

  /** Ce que donnerait ce mélange, pour en montrer l'image ; gardé, car l'atelier se redessine à chaque toucher. */
  private preview(parts: Matter[]): Matter {
    const key = parts.map((m) => m.key).join('+');
    let item = this.previews.get(key);
    if (!item) this.previews.set(key, (item = assemble(parts).item));
    return item;
  }
  private readonly previews = new Map<string, Matter>();

  /** Les créations connues, par famille : ce que le sac permet d'abord, puis ce qu'il manque aux autres. */
  private again(): HTMLElement[] {
    const out: HTMLElement[] = [], short: HTMLElement[] = [];
    // Un outil déjà monté pourrait servir de lame à un autre : on peut le choisir soi-même, jamais on ne le propose ici.
    const mounted = (m: Matter) => isTool(m) && PLANS.some((p) => p.id === m.plan && (p.roles.includes('manche') || p.roles.includes('lien')));
    const stacks = this.bag.list().filter((s) => !mounted(s.matter)), matters = stacks.map((s) => s.matter);
    for (const family of FAMILIES) {
      if (this.kind && this.kind !== family) continue;
      const list = el('div', '', 'grid redo');
      for (const plan of PLANS) {
        if (!this.known.has(plan.id) || familyOfPlan(plan.id) !== family) continue;
        const parts = handy(plan.id, stacks, usesOf), name = discovery(plan.id).name;
        if (!parts) {
          const lack = formula(plan.roles, matters, usesOf).filter((f) => !f.with.length), first = plan.roles.find((r) => lack.some((l) => l.name === ROLE_INFO[r].name));
          const b = button('', () => this.after(() => {
            this.redoing = false;
            this.sort = `r:${first ?? plan.roles[0]}`;
          }), 'short');
          b.append(el('span', name), el('small', lack.length ? `il manque : ${lack.map((l) => l.name).join(', ')}` : 'pas assez de pièces'));
          short.push(b);
          continue;
        }
        const item = this.preview(parts), n = this.bag.times(parts), own = this.bag.count(item.key);
        const tile = button('', () => this.after(() => (this.parts = [...parts])), 'tile');
        tile.append(this.picture(item), el('span', name));
        if (n > 1) tile.append(el('b', `×${n}`));
        if (own) tile.append(el('small', `déjà ${own}`));
        this.rate(tile, item);
        tile.setAttribute('aria-pressed', String(this.parts.length === parts.length && this.parts.every((m, i) => m.key === parts[i].key)));
        list.append(tile);
      }
      if (list.children.length) out.push(el('h3', FAMILY_LABELS[family]), list);
    }
    if (!out.length) out.push(el('p', 'Rien de ce que tu sais faire ne peut se refaire avec ce sac.', 'none'));
    if (short.length) {
      const list = el('div', '', 'shorts');
      list.append(...short);
      out.push(el('h3', 'Il manque une pièce'), list);
    }
    return out;
  }

  /** Un à quatre points au coin d'un outil : sa facture, sans un mot. */
  private rate(tile: HTMLElement, m: Matter): void {
    if (m.make) tile.append(el('u', '•'.repeat(rankOfMake(m.make) + 1)));
  }

  private picture(matter: Matter): HTMLElement {
    const i = el('i', '', 'thumb');
    this.thumbs.paint(i, matter);
    return i;
  }

  private grid(stacks: readonly Stack[]): HTMLElement {
    const list = el('div', '', 'grid'), building = this.page === 'atelier';
    if (!stacks.length) list.append(el('p', building && this.sort?.startsWith('r:') ? `Rien dans ton sac ne peut servir de ${ROLE_INFO[this.sort.slice(2) as Role].name}. Indice : ${ROLE_INFO[this.sort.slice(2) as Role].where}.` : 'Ton sac est vide.', 'none'));
    for (const { matter, count } of stacks) {
      const left = count - this.parts.filter((p) => p.key === matter.key).length;
      const tile = button('', () => {
        if (building) {
          this.parts.push(matter);
          // On suit une idée : la pièce suivante se présente d'elle-même.
          if (this.sort?.startsWith('r:')) this.sort = this.quest[this.parts.length] ? `r:${this.quest[this.parts.length]}` : null;
        } else {
          const twice = this.tapped.key === matter.key && performance.now() - this.tapped.at < 350;
          this.tapped = { key: matter.key, at: performance.now() };
          if (twice) return this.actions.hold(matter);
          this.chosen = this.chosen === matter.key ? null : matter.key;
        }
        this.render();
      }, 'tile');
      tile.append(this.picture(matter), el('span', matter.name));
      tile.setAttribute('data-dull', String(wearOf(matter).dull));
      this.rate(tile, matter);
      if (left !== 1) tile.append(el('b', String(left)));
      if (building) {
        const roles = rolesOf(matter, usesOf(matter));
        if (roles.length) tile.append(el('small', roles.map((r) => ROLE_INFO[r].name).join(', ')));
        tile.disabled = left < 1 || this.parts.length >= MAX_PARTS;
        if (this.sort && this.sort in matter.props) {
          const bar = el('em');
          bar.style.setProperty('--v', matter.props[this.sort as Property].toFixed(2));
          tile.append(bar);
        }
      } else {
        tile.setAttribute('aria-pressed', String(this.chosen === matter.key));
        if (this.belt.has(matter.key)) tile.classList.add('strapped');
      }
      if (this.fresh.has(matter.key)) tile.classList.add('fresh');
      list.append(tile);
    }
    return list;
  }

  private detail({ matter, count }: Stack): HTMLElement {
    const box = el('div', '', 'detail'), title = el('div', '', 'title');
    title.append(this.picture(matter), el('strong', matter.name), el('b', `×${count}`));
    title.append(...purpose(matter));
    const props = el('div', '', 'props');
    for (const k of PROPERTIES) props.append(meter(SORTS[k], matter.props[k]));

    const act = el('div', '', 'actions'), more = el('div', '', 'actions more'), food = familyOf(matter) === 'vivre';
    if (food) act.append(button('Manger', () => this.after(() => this.actions.eat(matter)), 'main'));
    act.append(
      this.actions.holding() === matter.key ? button('Libérer les mains', () => this.actions.release(), food ? '' : 'main') : button('Tenir', () => this.actions.hold(matter), food ? '' : 'main'),
      button('Assembler', () => {
        this.parts = [matter];
        this.sort = null;
        this.redoing = false;
        this.go('atelier');
      }),
    );
    more.append(
      button((food ? this.belt.chosen(matter.key) : this.belt.slots.includes(matter.key)) ? 'Ôter de la ceinture' : food ? 'Garder à la ceinture' : 'À la ceinture', () => this.after(() => this.actions.strap(matter))),
      button('Poser', () => this.after(() => this.actions.drop(matter, false))),
    );
    if (count > 1) more.append(button('Tout poser', () => this.after(() => this.actions.drop(matter, true))));
    box.append(title, props, act, more);
    return box;
  }

  private after(run: () => void): void {
    run();
    this.render();
  }

  /** Le carnet : ce qui reste à trouver, ce qui est trouvé, ce qui vit ici. */
  private journal(): HTMLElement[] {
    const tabs = el('div', '', 'chips halves'), ideas = this.ideas(), total = REALMS.reduce((n, r) => n + r.beasts.length, 0);
    const all = BRANCHES.reduce((n, b) => n + b.items.length, 0), part = (this.part ??= ideas.length ? 'idees' : 'trouve');
    const names: Record<Part, [string, string]> = {
      idees: ['Idées', String(ideas.length)], trouve: ['Trouvailles', `${this.known.size}/${all}`], carte: ['Carte', String(this.actions.atlas.sheets().length)], vivant: ['Bestiaire', `${this.actions.beasts.size}/${total}`], jours: ['Journal', String(this.actions.diary().length)],
    };
    for (const p of Object.keys(names) as Part[]) {
      const b = button(names[p][0], () => {
        this.part = p;
        this.go('carnet');
      });
      b.append(el('small', names[p][1]));
      b.setAttribute('aria-pressed', String(part === p));
      tabs.append(b);
    }
    const body = part === 'jours' ? this.days() : part === 'carte' ? this.chart.render() : part === 'vivant' ? this.bestiary() : part === 'trouve' ? this.finds() : this.musings(ideas);
    return [tabs, ...body];
  }

  /** Le journal : un feuillet par jour où il s'est passé quelque chose. */
  private days(): HTMLElement[] {
    const pages = this.actions.diary();
    if (!pages.length) return [el('p', 'Rien encore. Il s’écrira tout seul, jour après jour.', 'none')];
    return pages.map(({ title, lines }) => {
      const box = el('section', '', 'day');
      box.append(el('h3', title), ...lines.map((l) => el('p', l)));
      return box;
    });
  }

  /** Coffre ouvert : ce qu'il contient compte aussi. */
  private reach(): readonly Stack[] {
    const both = Bag.of(this.bag.list());
    for (const s of this.chest?.list() ?? []) both.add(s.matter, s.count);
    return both.list();
  }

  /** Tout ce que l'on pressent, réuni : c'est là qu'on vient chercher quoi faire. */
  private musings(ideas: Discovery[]): HTMLElement[] {
    const out: HTMLElement[] = [this.epoch(), el('p', this.actions.almanac(), 'almanac')], news = this.actions.chronicle(), stacks = this.reach();
    if (news) out.push(el('p', news, 'almanac'));
    out.push(this.wants(ideas));
    if (this.need) ideas = ideas.filter((d) => needOf(d.id) === this.need);
    if (!ideas.length && this.need) out.push(el('p', 'Aucune idée là-dessus pour l’instant. Elles viennent de proche en proche.', 'none'));
    else if (!ideas.length) out.push(el('p', 'Aucune idée pour l’instant. Ramasse, assemble, observe : il en viendra.', 'none'));
    // Ce qui est faisable tout de suite passe devant ; sans aide, on ne le dit pas.
    const ripe = new Set(this.aid ? ideas.filter((d) => handy(d.id, stacks, usesOf)) : []);
    for (const d of [...ideas.filter((x) => ripe.has(x)), ...ideas.filter((x) => !ripe.has(x))]) {
      const box = el('section', '', this.told.has(d.id) ? 'idea' : 'idea fresh'), title = el('strong', '?');
      box.append(el('small', BRANCHES.find((b) => b.items.includes(d))!.name), title, el('p', d.hint, 'hint'), ...(ripe.has(d) ? [el('p', 'Tu as de quoi essayer.', 'ripe')] : []), ...this.musing(d.id, title, stacks));
      out.push(box);
    }
    // Lues : elles ne seront plus signalées la prochaine fois.
    for (const d of ideas) this.told.add(d.id);
    return out;
  }

  /** Vivre, d'un coup d'œil : où l'on en est de chaque besoin. En toucher un ne garde que ses idées. */
  private wants(ideas: Discovery[]): HTMLElement {
    const box = el('div', '', 'needs');
    for (const n of ALL_NEEDS) {
      const [have, of] = footing(n, this.known), mine = ideas.filter((d) => needOf(d.id) === n), b = button('', () => {
        this.need = this.need === n ? null : n;
        this.render();
      }), dots = el('i');
      dots.append(...Array.from({ length: of }, (_, i) => el('s', '', i < have ? 'on' : '')));
      b.append(el('span', NEEDS[n].name), dots);
      if (mine.length) b.append(el('small', `${mine.length} idée${mine.length > 1 ? 's' : ''}`));
      b.setAttribute('aria-pressed', String(this.need === n));
      b.setAttribute('aria-label', `${NEEDS[n].name} : ${have} sur ${of}, ${mine.length} idée${mine.length > 1 ? 's' : ''}`);
      box.append(b);
    }
    return box;
  }

  /** L'époque : son nom, ce qui annonce la suivante, et le tour de main à garder s'il y en a un à choisir. */
  private epoch(): HTMLElement {
    const { name, share, scent, offer, have } = this.actions.era(), box = el('section', '', 'era');
    box.append(el('strong', name));
    if (share > 0) {
      const way = el('i');
      way.style.setProperty('--v', share.toFixed(2));
      box.append(way);
    }
    // Sans aide, on ne souffle rien de ce qui vient.
    if (this.aid) box.append(el('p', scent));
    if (offer.length) {
      const row = el('div', '', 'knacks');
      for (const k of offer) {
        const b = button('', () => this.after(() => this.actions.learn(k))), n = have.filter((h) => h === k).length;
        b.append(el('b', n ? `${KNACKS[k][0]}, encore` : KNACKS[k][0]), el('span', KNACKS[k][1]));
        row.append(b);
      }
      box.append(el('h3', 'Tes mains ont appris. Que gardes-tu ?'), row);
    }
    const mine = [...new Set(have)];
    if (mine.length) box.append(el('p', `Tours de main : ${mine.map((k) => KNACKS[k][0].toLowerCase() + (have.filter((h) => h === k).length > 1 ? ` (${have.filter((h) => h === k).length} fois)` : '')).join(', ')}.`));
    return box;
  }

  /** Ce qui vit ici : une page s'ouvre quand on l'a vu, se complète quand on l'a pris. */
  private bestiary(): HTMLElement[] {
    const { beasts } = this.actions, open = this.unfolded;
    return REALMS.map((realm) => {
      const box = el('section', '', 'branch realm'), seen = realm.beasts.filter((b) => beasts.has(b.id)), title = el('h3', realm.name);
      title.append(el('b', `${seen.length}/${realm.beasts.length}`));
      box.append(title);
      for (const b of seen) {
        const page = beasts.get(b.id)!, head = this.fold(`bête:${b.id}`, b.name, 'beast'), face = el('i', '', 'thumb');
        this.actions.portray(face, b.id);
        head.prepend(face);
        head.append(el('small', page.n ? `×${page.n}` : 'aperçu'));
        box.append(head);
        if (!open.has(`bête:${b.id}`)) continue;
        const text = el('div', '', 'page');
        text.append(el('p', b.life), el('p', `${b.where}. ${b.when}.`, 'where'));
        if (b.use) text.append(el('p', page.n ? b.use : isFish(b.id) ? 'Il t’a échappé. Il reste à savoir comment il se bat.' : 'Il reste à savoir ce qu’il donne.', page.n ? '' : 'where'));
        if (page.kg) text.append(el('p', `Le plus gros : ${weight(page.kg)}`, 'where'));
        box.append(text);
      }
      // Deux indices à la fois : de quoi chercher, pas une liste à cocher.
      const dark = realm.beasts.filter((b) => !beasts.has(b.id));
      for (const b of dark.slice(0, 2)) {
        const line = el('p', b.hint, 'trace');
        box.append(line);
      }
      if (dark.length > 2) box.append(el('p', dark.length > 3 ? `${dark.length - 2} autres, encore dans l’ombre` : 'Une autre, encore dans l’ombre', 'dark'));
      return box;
    });
  }

  /** Ce qu'on a trouvé, par catégorie ; le reste ne fait qu'une ligne. */
  private finds(): HTMLElement[] {
    const stacks = this.reach(), out: HTMLElement[] = [];
    let silent = 0;
    for (const branch of BRANCHES) {
      const found = branch.items.filter((d) => this.known.has(d.id));
      if (!found.length) {
        silent++;
        continue;
      }
      const box = el('section', '', 'branch'), head = this.fold(branch.name, branch.name, 'fold');
      head.append(el('b', `${found.length}/${branch.items.length}`));
      box.append(head);
      out.push(box);
      if (!this.unfolded.has(branch.name)) continue;
      for (const d of found) {
        const node = el('div', '', 'node trouve');
        box.append(node);
        // Ce qui est trouvé tient sur une ligne ; on l'ouvre pour le relire ou le refaire.
        node.append(this.fold(d.id, d.name, 'found'));
        if (!this.unfolded.has(d.id)) continue;
        node.append(el('p', d.note));
        const plan = PLANS.find((p) => p.id === d.id);
        if (!plan) continue;
        node.append(this.recipe(plan.roles, stacks));
        if (plan.or) node.append(el('p', 'ou bien', 'or'), this.recipe(plan.or, stacks));
        const parts = gather(d.id as PlanId, stacks, usesOf);
        const again = button(parts ? 'Réunir les pièces' : 'Il manque une pièce', () => {
          for (const p of new Set(parts)) this.actions.stow(p, parts!.filter((x) => x === p).length - this.bag.count(p.key), false);
          this.parts = parts!;
          this.go('atelier');
        }, 'again');
        again.disabled = !parts;
        node.append(again);
      }
      const dark = branch.items.length - found.length;
      if (dark) box.append(el('p', dark > 1 ? `${dark} autres à trouver` : 'Une autre à trouver', 'dark'));
    }
    if (silent) out.push(el('p', silent > 1 ? `${silent} autres chapitres, encore blancs` : 'Un autre chapitre, encore blanc', 'none'));
    return out;
  }

  /** Titre qui déplie ou replie ce qui le suit. */
  private fold(key: string, label: string, className: string): HTMLButtonElement {
    const open = this.unfolded, b = button('', () => this.after(() => open.delete(key) || open.add(key)), className);
    b.append(el('span', label));
    b.setAttribute('aria-expanded', String(open.has(key)));
    return b;
  }

  /** Un pressentiment, éclairé pas à pas : à chaque réflexion, une pièce de plus, et où la chercher. */
  private musing(id: DiscoveryId, title: HTMLElement, stacks: readonly Stack[]): HTMLElement[] {
    const { pondered } = this.actions, steps = Math.min(pondered.get(id) ?? 0, this.aid);
    const { thoughts, left, aid } = ponder(id, steps, stacks.map((s) => s.matter), usesOf), out: HTMLElement[] = [];
    if (aid) out.push(el('p', aid, 'aid'));
    if (thoughts.length) {
      const list = el('ul', '', 'recipe');
      for (const t of thoughts) {
        const row = el('li', `${t.count} ${t.name}`), say = el('span', t.sense);
        say.append(t.where ? el('small', t.where, 'lack') : el('small', 'tu en as'));
        row.append(say);
        list.append(row);
      }
      if (left) list.append(el('li', left > 1 ? `… et ${left} autres pièces` : '… et une autre pièce', 'rest'));
      out.push(list);
    }
    const act = el('div', '', 'actions'), done = steps > 0 && !left;
    if (done) title.textContent = discovery(id).name;
    if (!done && steps < this.aid) act.append(button(steps ? 'Réfléchir encore' : 'Réfléchir', () => this.after(() => pondered.set(id, steps + 1)), 'again'));
    // De l'idée à l'atelier : les pièces éclairées y deviennent un choix, l'une après l'autre.
    if (thoughts.length) {
      act.append(button('Essayer', () => {
        this.quest = thoughts.flatMap((t) => Array<Role>(t.count).fill(t.role));
        this.sort = `r:${this.quest[0]}`;
        this.parts = [];
        this.redoing = false;
        this.go('atelier');
      }, 'again'));
    }
    if (act.children.length) out.push(act);
    return out;
  }

  /** Les pièces d'une création déjà trouvée, et ce qui dans le sac peut les tenir. */
  private recipe(roles: readonly Role[], stacks: readonly Stack[]): HTMLElement {
    const list = el('ul', '', 'recipe');
    for (const f of formula(roles, stacks.map((s) => s.matter), usesOf)) {
      const row = el('li', `${f.count} ${f.name}`);
      const names = f.with.slice(0, 4).join(', ') + (f.with.length > 4 ? '…' : '');
      row.append(el('span', names || 'rien sous la main', f.with.length ? '' : 'lack'));
      list.append(row);
    }
    return list;
  }

  private outcome(r: Assembly): HTMLElement {
    const box = el('div', '', 'outcome'), title = el('div', '', 'title');
    title.append(this.picture(r.item), el('strong', r.item.name));
    if (this.made.n > 1) title.append(el('b', `×${this.made.n}`));
    title.append(...purpose(r.item));
    box.append(title);
    if (r.effect) box.append(el('p', EFFECT_TEXT[r.effect.kind], 'effect'));
    const props = el('div', '', 'props');
    props.append(meter('Tenue', r.cohesion));
    for (const k of PROPERTIES) props.append(meter(SORTS[k], r.item.props[k]));
    box.append(props);
    if (this.bag.count(r.item.key)) {
      const act = el('div', '', 'actions');
      act.append(button('Tenir', () => this.actions.hold(r.item), 'main'));
      if (r.plan && this.bag.times(this.made.parts)) act.append(button('En refaire', () => this.after(() => (this.parts = [...this.made.parts]))));
      box.append(act);
    }
    return box;
  }
}
