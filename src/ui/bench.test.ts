import { beforeAll, expect, it, vi } from 'vitest';
import { Bag } from '../craft/bag';
import { Belt } from '../craft/belt';
import { BASES } from '../craft/matter';
import { BRANCHES, insight, type DiscoveryId } from '../craft/plans';
import type { BeastId, Page } from '../survival/bestiary';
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
beforeAll(async () => {
  vi.stubGlobal('document', { getElementById: () => root, createElement: (t: string) => new Node(t) });
  make = (await import('./bench')).Bench;
});

const buttons = (text: string) => root.all.filter((n) => n.tag === 'button' && n.textContent.startsWith(text));
function open(known: Set<DiscoveryId>, beasts = new Map<BeastId, Page>()) {
  const bag = new Bag(), none = () => {};
  for (const m of Object.values(BASES)) bag.add(m, 2);
  const bench = new make(bag, new Belt(), known, { paint: none } as unknown as Thumbs, { assemble: () => null, drop: none, hold: none, eat: none, release: none, holding: () => null, stow: none, strap: none, close: none, chronicle: () => null, almanac: () => '', beasts, portray: none });
  bench.toggle(true, 'carnet');
  for (const b of BRANCHES) if (root.all.find((n) => n.className === 'fold' && n.textContent.startsWith(b.name))!.attributes['aria-expanded'] === 'false') buttons(b.name)[0].onclick!();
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
    expect(root.all.filter((n) => n.tag === 'strong').map((n) => n.textContent)).toEqual(felt.map((d) => d.name));
    for (const page of ['Sac', 'Assembler', 'Carnet']) {
      buttons(page)[0].onclick!();
      expect(root.all.find((n) => n.attributes['aria-pressed'] === 'true')!.textContent).toContain(page);
    }
    bench.toggle(false);
    bench.toggle(true, 'carnet');
    for (const d of felt) known.add(d.id);
  }
});

it('le bestiaire montre ce qu’on a vu, et ne nomme pas le reste', () => {
  open(new Set(), new Map<BeastId, Page>([['bar', { n: 2, kg: 2.3 }], ['crabe', { n: 0 }]]));
  buttons('Bestiaire 2/')[0].onclick!();
  expect(root.textContent).not.toContain('Congre');
  buttons('Bar')[0].onclick!();
  expect(root.textContent).toContain('Le plus gros : 2,3 kg');
  expect(root.textContent).toContain('longues fuites');
  buttons('Crabe')[0].onclick!();
  expect(root.textContent).toContain('Il reste à savoir ce qu’il donne.');
  buttons('Trouvailles')[0].onclick!();
  expect(root.textContent).toContain(BRANCHES[0].name);
});
