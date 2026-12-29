import { beforeAll, expect, it, vi } from 'vitest';
import { Bag } from '../craft/bag';
import { Belt } from '../craft/belt';
import { BASES } from '../craft/matter';
import { BRANCHES, insight, type DiscoveryId } from '../craft/plans';
import type { BeastId, Page } from '../survival/bestiary';
import { AIDS } from './aid';
import type { Bench } from './bench';
import type { Thumbs } from './thumbs';

/** Juste assez de page web pour dessiner le panneau et appuyer sur ses boutons. */
class Node {
  children: Node[] = [];
  own = '';
  className = '';
  id = '';
  hidden = true;
  disabled = false;
  innerHTML = '';
  addEventListener() {}
  scrollTop = 0;
  onclick: (() => void) | null = null;
  style = { setProperty() {} };
  classList = { add() {} };
  readonly attributes: Record<string, string> = {};
  constructor(readonly tag: string) {}
  set textContent(t: string) { [this.own, this.children] = [t, []]; }
  get textContent(): string { return this.own + this.children.map((c) => c.textContent).join(''); }
  prepend(...c: Node[]) { this.children.unshift(...c); }
  append(...c: Node[]) { this.children.push(...c); }
  replaceChildren(...c: Node[]) { this.children = c; }
  setAttribute(k: string, v: string) { this.attributes[k] = v; }
  get all(): Node[] { return this.children.flatMap((c) => [c, ...c.all]); }
  querySelector(s: string): Node | null { return this.all.find((n) => (s[0] === '.' ? n.className.split(' ').includes(s.slice(1)) : n.tag === s)) ?? null; }
}
const root = new Node('div');
let make: typeof Bench;
const store = new Map<string, string>();
beforeAll(async () => {
  vi.stubGlobal('document', { getElementById: () => root, createElement: (t: string) => new Node(t) });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  ({ Bench: make } = await import('./bench'));
});

const buttons = (text: string) => root.all.filter((n) => n.tag === 'button' && n.textContent.startsWith(text));
function open(known: Set<DiscoveryId>, beasts = new Map<BeastId, Page>(), pondered = new Map<DiscoveryId, number>()) {
  const bag = new Bag(), none = () => {};
  for (const m of Object.values(BASES)) bag.add(m, 2);
  const bench = new make(bag, new Belt(), known, { paint: none } as unknown as Thumbs, { assemble: () => null, drop: none, hold: none, eat: none, release: none, holding: () => null, stow: none, strap: none, close: none, chronicle: () => null, atlas: { sheets: () => [], relief: async () => new Float32Array(), pin: () => false, unpin() {} }, era: () => ({ name: 'L’âge de la pierre taillée', share: 0, scent: '', offer: [], have: [] }), learn() {}, almanac: () => '', beasts, pondered, settings: () => [], diary: () => [{ title: 'Jour 1', lines: ['Une vague.'] }], portray: none });
  bench.toggle(true, 'carnet');
  return bench;
}

it('on peut réfléchir à chaque pressentiment jusqu’au bout, et le carnet s’ouvre encore', () => {
  const all = BRANCHES.flatMap((b) => b.items), known = new Set<DiscoveryId>();
  // De proche en proche, jusqu'à avoir tout trouvé.
  while (known.size < all.length) {
    const felt = all.filter((d) => insight(d.id, known) === 'pressenti'), bench = open(known);
    for (let n = 0; buttons('Réfléchir').length; n++) {
      expect(n).toBeLessThan(200);
      buttons('Réfléchir')[0].onclick!();
    }
    // Tout éclairé, chaque idée porte son nom.
    expect(root.all.filter((n) => n.tag === 'strong').map((n) => n.textContent).sort()).toEqual([...felt.map((d) => d.name), 'L’âge de la pierre taillée'].sort());
    for (const page of ['Sac', 'Assembler', 'Carnet']) {
      buttons(page)[0].onclick!();
      expect(root.all.find((n) => n.tag === 'nav')!.all.find((n) => n.attributes['aria-pressed'] === 'true')!.textContent).toContain(page);
    }
    // Tout ce qui est trouvé se retrouve à sa page, et se relit.
    buttons('Trouvailles')[0].onclick!();
    for (const b of BRANCHES) if (b.items.some((d) => known.has(d.id))) buttons(b.name)[0].onclick!();
    expect(root.all.filter((n) => n.className === 'found').length).toBe(known.size);
    bench.toggle(false);
    bench.toggle(true, 'carnet');
    for (const d of felt) known.add(d.id);
  }
});

it('le bestiaire montre ce qu’on a vu, et ne nomme pas le reste', () => {
  open(new Set(), new Map<BeastId, Page>([['bar', { n: 2, kg: 2.3 }], ['crabe', { n: 0 }]]));
  buttons('Bestiaire2/')[0].onclick!();
  expect(root.textContent).not.toContain('Congre');
  buttons('Bar')[0].onclick!();
  expect(root.textContent).toContain('Le plus gros : 2,3 kg');
  expect(root.textContent).toContain('longues fuites');
  buttons('Crabe')[0].onclick!();
  expect(root.textContent).toContain('Il reste à savoir ce qu’il donne.');
  buttons('Trouvailles')[0].onclick!();
  expect(root.textContent).toContain('encore blancs');
});

it('le niveau d’aide borne les indices de chaque création', () => {
  const known = new Set<DiscoveryId>(), felt = BRANCHES.flatMap((b) => b.items).filter((d) => insight(d.id, known) === 'pressenti');
  for (const most of AIDS) {
    const pondered = new Map(felt.map((d) => [d.id, 9]));
    store.set('funn.aide', most === Infinity ? 'tous' : String(most));
    open(known, undefined, pondered);
    const ideas = root.all.filter((n) => n.className.startsWith('idea'));
    expect(ideas.length).toBe(felt.length);
    // Avoir déjà réfléchi ne donne pas plus que ce qu'on a choisi.
    for (const i of ideas) expect(i.all.filter((n) => n.tag === 'li' && n.className !== 'rest').length).toBeLessThanOrEqual(most);
    if (!most) expect(buttons('Réfléchir').length).toBe(0);
  }
});

it('d’une idée à l’atelier, les pièces se présentent l’une après l’autre', () => {
  const pondered = new Map<DiscoveryId, number>([['eclat', 9]]);
  open(new Set(), undefined, pondered);
  buttons('Essayer')[0].onclick!();
  for (let n = 0; n < 2; n++) root.all.find((x) => x.className === 'grid')!.children[0].onclick!();
  expect(root.textContent).toContain('Les pièces s’accordent.');
});

it('ce que l’on sait faire se fabrique en série, d’autant de pièces que le sac en a', () => {
  const made: [string, number][] = [], bench = open(new Set<DiscoveryId>(['eclat']));
  const actions = (bench as unknown as { actions: { assemble(parts: { name: string }[], n: number): null } }).actions;
  actions.assemble = (parts, n) => (made.push([parts.map((p) => p.name).join('+'), n]), null);
  const inner = bench as unknown as { bag: Bag };
  for (const m of Object.values(BASES)) inner.bag.add(m, 8);
  bench.toggle(false);
  bench.toggle(true, 'atelier');
  buttons('Refaire')[0].onclick!();
  root.all.find((n) => n.className === 'grid redo')!.children[0].onclick!();
  const most = inner.bag.times((bench as unknown as { parts: [] }).parts);
  expect(most).toBeGreaterThan(1);
  buttons('+').at(-1)!.onclick!();
  expect(buttons('Assembler ×2').length).toBe(1);
  buttons('Tout (')[0].onclick!();
  buttons('Assembler ×')[0].onclick!();
  expect(made[0][1]).toBe(most);
});
