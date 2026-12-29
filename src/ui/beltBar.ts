import type { Bag } from '../craft/bag';
import { BELT_SIZE, type Belt } from '../craft/belt';
import type { Matter } from '../craft/matter';
import { plainKey, wearOf } from '../craft/wear';
import type { Thumbs } from './thumbs';

/** Ceinture affichée au bas de l'écran : une touche ou un doigt suffit pour changer d'objet. */
export class BeltBar {
  private readonly root = document.getElementById('belt')!;
  /** Range ce qu'on tient : visible seulement quand la main est prise. */
  private readonly release = document.getElementById('release') as HTMLButtonElement;
  private readonly tiles: HTMLButtonElement[] = [];

  constructor(private readonly bag: Bag, private readonly belt: Belt, private readonly thumbs: Thumbs, private readonly onPick: (slot: number) => void, onRelease: () => void) {
    this.release.onclick = onRelease;
    this.fit();
  }

  /** Autant de cases que de places : un panier en ajoute. Les vivres viennent après, à part. */
  private fit(): void {
    const n = this.belt.slots.length, all = this.belt.all.length;
    this.tiles.length = 0;
    for (let i = 0; i < all; i++) {
      const b = document.createElement('button');
      b.className = i < n ? 'slot' : i === n ? 'slot meal first' : 'slot meal';
      b.innerHTML = `<i class="thumb"></i><kbd>${i + 1}</kbd><b></b>`;
      b.onclick = () => this.onPick(i);
      this.tiles.push(b);
    }
    this.root.replaceChildren(...this.tiles);
    this.root.classList.toggle('wide', n > BELT_SIZE);
  }

  show(held: Matter | null): void {
    const keys = this.belt.all, tools = this.belt.slots.length;
    if (this.tiles.length !== keys.length) this.fit();
    this.release.hidden = !held;
    if (held) this.release.lastElementChild!.textContent = `Ranger : ${held.name}`;
    const byKey = new Map(this.bag.list().map((s) => [s.matter.key, s]));
    this.tiles.forEach((b, i) => {
      const key = keys[i], s = key ? byKey.get(key) : undefined, pic = b.firstElementChild as HTMLElement;
      b.classList.toggle('empty', !s);
      b.setAttribute('aria-pressed', String(!!s && s.matter.key === held?.key));
      b.setAttribute('aria-label', s ? `Tenir : ${s.matter.name}` : i < tools ? 'Place d’outil, libre' : 'Place de vivres, libre');
      b.title = s?.matter.name ?? '';
      b.dataset.dull = String(s ? wearOf(s.matter).dull : 0);
      b.lastElementChild!.textContent = s && s.count > 1 ? String(s.count) : '';
      if (pic.dataset.thumb === (s ? plainKey(s.matter) : '')) return;
      pic.style.backgroundImage = '';
      if (s) this.thumbs.paint(pic, s.matter);
      else pic.dataset.thumb = '';
    });
  }
}
