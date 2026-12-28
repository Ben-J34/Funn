import { edgeState, wearOf } from '../craft/wear';
import { MAX_PARTS, canAssemble, omen, usesOf, type Assembly, type EffectKind } from '../craft/assemble';
import { Bag, type Stack } from '../craft/bag';
import type { Belt } from '../craft/belt';
import { BRANCHES, PLANS, ROLE_INFO, begins, discovery, formula, gather, insight, planOf, ponder, rolesOf, type DiscoveryId, type PlanId, type Role } from '../craft/plans';
import { PROPERTIES, PROPERTY_LABELS, USES, type Matter, type Property, type Use } from '../craft/matter';
import { FAMILIES, FAMILY_LABELS, byProperty, familyOf, sorted } from '../craft/sort';
import { REALMS, isFish, weight, type BeastId, type Page as Page_ } from '../survival/bestiary';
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
const PAGES = { coffre: 'Coffre', sac: 'Sac', atelier: 'Assembler', carnet: 'Carnet' } as const;
export type Page = keyof typeof PAGES;

export interface BenchActions {
  assemble(parts: Matter[]): Assembly | null;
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
  portray(el: HTMLElement, id: BeastId): void;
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
  const edge = edgeState(matter);
  if (edge) out.push(el('p', edge));
  return out.length ? out : [el('p', 'Une matière, rien de plus pour l’instant.')];
}

/** Panneau du sac : ranger et tenir, assembler, relire ses découvertes. */
export class Bench {
  private readonly root = document.getElementById('bench')!;
  private parts: Matter[] = [];
  private last: Assembly | null = null;
  private page: Page = 'sac';
  /** Contenu du coffre ouvert. */
  private chest: Bag | null = null;
  private where: Shelf = COFFRE;
  /** Au coffre, un toucher déplace tout le tas. */
  private heap = false;
  /** Objet dont on lit le détail, par sa clé. */
  private chosen: string | null = null;
  private sort: Property | null = null;
  /** Question en attente avant un mélange sans nom ; tout autre toucher l'efface. */
  private doubt = false;
  /** Catégories et trouvailles dépliées dans le carnet. */
  private unfolded: Set<string> | null = null;
  private peeked = false;
  /** Moitié du carnet ouverte : ce qu'on a fait, ou ce qui vit ici. */
  private living = false;
  /** Combien de fois on a réfléchi à chaque pressentiment. */
  private readonly pondered = new Map<DiscoveryId, number>();
  /** Arrivés depuis la dernière ouverture. */
  private readonly fresh = new Set<string>();

  constructor(
    private readonly bag: Bag, private readonly belt: Belt, private readonly known: ReadonlySet<DiscoveryId>,
    private readonly thumbs: Thumbs, private readonly actions: BenchActions,
  ) {}

  get open(): boolean {
    return !this.root.hidden;
  }

  toggle(open: boolean, page: Page = 'sac', chest: Bag | null = null, where: Shelf = COFFRE): void {
    this.where = where;
    this.root.hidden = !open;
    this.chest = chest;
    if (open) {
      this.last = null;
      this.page = page;
      this.root.scrollTop = 0;
      this.render();
    } else {
      this.parts = [];
      this.fresh.clear();
    }
  }

  /** Signale une chose qu'on ne possédait pas encore. */
  mark(matter: Matter): void {
    this.fresh.add(matter.key);
  }

  render(): void {
    const scroll = this.root.querySelector('.scroll')?.scrollTop ?? 0;
    const head = el('header'), tabs = el('nav');
    for (const page of Object.keys(PAGES) as Page[]) {
      if (page === 'coffre' && !this.chest) continue;
      const total = BRANCHES.reduce((n, x) => n + x.items.length, 0);
      const b = button(page === 'carnet' ? `Carnet ${this.known.size}/${total}` : page === 'coffre' ? this.where.name : PAGES[page], () => {
        this.page = page;
        this.last = null;
        this.render();
        this.root.querySelector('.scroll')!.scrollTop = 0;
      });
      b.setAttribute('aria-pressed', String(this.page === page));
      tabs.append(b);
    }
    const close = button('✕', () => this.actions.close(), 'close');
    close.setAttribute('aria-label', 'Fermer');
    head.append(tabs, close);

    const body = el('div', '', 'scroll');
    const foot: HTMLElement[] = [];
    if (this.page === 'carnet') body.append(...this.journal());
    else if (this.page === 'coffre' && this.chest) body.append(...this.store(this.chest));
    else if (this.page === 'atelier') {
      this.root.replaceChildren(head, this.table(), body);
      if (this.last) body.append(this.outcome(this.last));
      body.append(this.sorter(), this.grid(this.sort ? byProperty(this.bag.list(), this.sort) : sorted(this.bag.list())));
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
    this.root.replaceChildren(head, body, ...foot);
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
    this.doubt = false;
    const line = el('p', this.parts.length < 2 ? 'Deux pièces au moins. La première, le cœur, pèse plus.' : right ? 'Les pièces s’accordent.' : started && mood === 'calme' ? 'Un début d’idée. Il manque encore quelque chose.' : OMENS[mood], mood);
    line.id = 'omen';
    const build = () => {
      const result = this.actions.assemble(this.parts);
      if (!result) return;
      this.last = result;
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
    const make = button('Assembler', () => {
      if (right) return build();
      this.doubt = true;
      this.render();
    });
    make.id = 'make';
    make.disabled = !canAssemble(this.parts);
    box.append(slots, make, line);
    return box;
  }

  /** Classe les pièces selon la qualité recherchée. */
  private sorter(): HTMLElement {
    const row = el('div', '', 'chips sorter');
    for (const k of [null, ...(Object.keys(SORTS) as Property[])]) {
      const b = button(k ? SORTS[k] : 'Tout', () => {
        this.sort = k;
        this.render();
      });
      b.setAttribute('aria-pressed', String(this.sort === k));
      row.append(b);
    }
    return row;
  }

  private picture(matter: Matter): HTMLElement {
    const i = el('i', '', 'thumb');
    this.thumbs.paint(i, matter);
    return i;
  }

  private grid(stacks: readonly Stack[]): HTMLElement {
    const list = el('div', '', 'grid'), building = this.page === 'atelier';
    if (!stacks.length) list.append(el('p', 'Ton sac est vide.', 'none'));
    for (const { matter, count } of stacks) {
      const left = count - this.parts.filter((p) => p.key === matter.key).length;
      const tile = button('', () => {
        if (building) this.parts.push(matter);
        else this.chosen = this.chosen === matter.key ? null : matter.key;
        this.render();
      }, 'tile');
      tile.append(this.picture(matter), el('span', matter.name));
      tile.setAttribute('data-dull', String(wearOf(matter).dull));
      if (left !== 1) tile.append(el('b', String(left)));
      if (building) {
        const roles = rolesOf(matter, usesOf(matter));
        if (roles.length) tile.append(el('small', roles.map((r) => ROLE_INFO[r].name).join(', ')));
        tile.disabled = left < 1 || this.parts.length >= MAX_PARTS;
        if (this.sort) {
          const bar = el('em');
          bar.style.setProperty('--v', matter.props[this.sort].toFixed(2));
          tile.append(bar);
        }
      } else {
        tile.setAttribute('aria-pressed', String(this.chosen === matter.key));
        // Raccourci à la souris : double clic pour tenir.
        tile.ondblclick = () => this.actions.hold(matter);
        if (this.belt.slots.includes(matter.key)) tile.classList.add('strapped');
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
    for (const k of PROPERTIES) props.append(meter(PROPERTY_LABELS[k], matter.props[k]));

    const act = el('div', '', 'actions');
    act.append(this.actions.holding() === matter.key ? button('Libérer les mains', () => this.actions.release(), 'main') : button('Tenir', () => this.actions.hold(matter), 'main'));
    if (familyOf(matter) === 'vivre') act.append(button('Manger', () => this.after(() => this.actions.eat(matter))));
    act.append(
      button('Assembler', () => {
        this.page = 'atelier';
        this.parts = [matter];
        this.render();
      }),
      button(this.belt.slots.includes(matter.key) ? 'Ôter de la ceinture' : 'À la ceinture', () => this.after(() => this.actions.strap(matter))),
      button('Poser', () => this.after(() => this.actions.drop(matter, false))),
    );
    if (count > 1) act.append(button('Tout poser', () => this.after(() => this.actions.drop(matter, true))));
    box.append(title, props, act);
    return box;
  }

  private after(run: () => void): void {
    run();
    this.render();
  }

  /** Le carnet : les trouvailles d'un côté, le bestiaire de l'autre. */
  private journal(): HTMLElement[] {
    const tabs = el('div', '', 'chips halves'), total = REALMS.reduce((n, r) => n + r.beasts.length, 0);
    for (const living of [false, true]) {
      const b = button(living ? `Bestiaire ${this.actions.beasts.size}/${total}` : 'Trouvailles', () => this.after(() => (this.living = living)));
      b.setAttribute('aria-pressed', String(this.living === living));
      tabs.append(b);
    }
    return [el('p', this.actions.almanac(), 'almanac'), tabs, ...(this.living ? this.bestiary() : this.finds())];
  }

  /** Ce qui vit ici : une page s'ouvre quand on l'a vu, se complète quand on l'a pris. */
  private bestiary(): HTMLElement[] {
    const { beasts } = this.actions, open = (this.unfolded ??= new Set());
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

  /** Arbre des découvertes : trouvé, pressenti, ou encore muet. */
  private finds(): HTMLElement[] {
    // Coffre ouvert : ce qu'il contient compte aussi.
    const both = Bag.of(this.bag.list());
    for (const s of this.chest?.list() ?? []) both.add(s.matter, s.count);
    const stacks = both.list();
    const felt = (b: (typeof BRANCHES)[number]) => b.items.filter((d) => insight(d.id, this.known) === 'pressenti').length;
    // Au premier regard, la première catégorie où il reste une idée à creuser.
    if (!this.unfolded || !this.peeked) (this.unfolded ??= new Set()).add((BRANCHES.find(felt) ?? BRANCHES[0]).name);
    this.peeked = true;
    const branches = BRANCHES.map((branch) => {
      const box = el('section', '', 'branch'), found = branch.items.filter((d) => this.known.has(d.id)).length, ideas = felt(branch);
      const head = this.fold(branch.name, branch.name, 'fold');
      if (ideas) head.append(el('em', ideas > 1 ? `${ideas} idées` : '1 idée'));
      head.append(el('b', `${found}/${branch.items.length}`));
      box.append(head);
      if (!this.unfolded!.has(branch.name)) return box;
      const news = branch.items[0].id === 'eveil' ? this.actions.chronicle() : null;
      if (news) box.append(el('p', news, 'news'));
      for (const d of branch.items) {
        const state = insight(d.id, this.known);
        if (state === 'inconnu') continue;
        const node = el('div', '', `node ${state}`);
        box.append(node);
        if (state === 'pressenti') {
          const title = el('strong', '?');
          node.append(title, el('p', d.hint), ...this.musing(d.id, title, stacks));
          continue;
        }
        // Ce qui est trouvé tient sur une ligne ; on l'ouvre pour le relire ou le refaire.
        node.append(this.fold(d.id, d.name, 'found'));
        if (!this.unfolded!.has(d.id)) continue;
        node.append(el('p', d.note));
        const plan = PLANS.find((p) => p.id === d.id);
        if (!plan) continue;
        node.append(this.recipe(plan.roles, stacks));
        if (plan.or) node.append(el('p', 'ou bien', 'or'), this.recipe(plan.or, stacks));
        const parts = gather(d.id as PlanId, stacks, usesOf);
        const again = button(parts ? 'Réunir les pièces' : 'Il manque une pièce', () => {
          for (const p of new Set(parts)) this.actions.stow(p, parts!.filter((x) => x === p).length - this.bag.count(p.key), false);
          this.parts = parts!;
          this.page = 'atelier';
          this.last = null;
          this.render();
        }, 'again');
        again.disabled = !parts;
        node.append(again);
      }
      const dark = branch.items.length - found - ideas;
      if (dark) box.append(el('p', dark > 1 ? `${dark} autres, encore dans l’ombre` : 'Une autre, encore dans l’ombre', 'dark'));
      return box;
    });
    return branches;
  }

  /** Titre qui déplie ou replie ce qui le suit. */
  private fold(key: string, label: string, className: string): HTMLButtonElement {
    const open = this.unfolded!, b = button('', () => this.after(() => open.delete(key) || open.add(key)), className);
    b.append(el('span', label));
    b.setAttribute('aria-expanded', String(open.has(key)));
    return b;
  }

  /** Un pressentiment, éclairé pas à pas : à chaque réflexion, une pièce de plus, et où la chercher. */
  private musing(id: DiscoveryId, title: HTMLElement, stacks: readonly Stack[]): HTMLElement[] {
    const steps = this.pondered.get(id) ?? 0, { thoughts, left, aid } = ponder(id, steps, stacks.map((s) => s.matter), usesOf), out: HTMLElement[] = [];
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
    if (steps && !left) title.textContent = discovery(id).name;
    if (!steps || left) out.push(button(steps ? 'Réfléchir encore' : 'Réfléchir', () => this.after(() => this.pondered.set(id, steps + 1)), 'again'));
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
    title.append(...purpose(r.item));
    box.append(title);
    if (r.effect) box.append(el('p', EFFECT_TEXT[r.effect.kind], 'effect'));
    const props = el('div', '', 'props');
    props.append(meter('Tenue', r.cohesion));
    for (const k of PROPERTIES) props.append(meter(PROPERTY_LABELS[k], r.item.props[k]));
    box.append(props);
    if (this.bag.count(r.item.key)) {
      const act = el('div', '', 'actions');
      act.append(button('Tenir', () => this.actions.hold(r.item), 'main'));
      box.append(act);
    }
    return box;
  }
}
