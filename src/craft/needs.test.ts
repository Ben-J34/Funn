import { expect, it } from 'vitest';
import { ALL_NEEDS, NEEDS, footing, needOf } from './needs';
import { BRANCHES, type DiscoveryId } from './plans';

const all = BRANCHES.flatMap((b) => b.items.map((d) => d.id));

it('range chaque trouvaille sous un besoin', () => {
  for (const id of all) expect(ALL_NEEDS, id).toContain(needOf(id));
  for (const n of ALL_NEEDS) expect(all.filter((id) => needOf(id) === n).length, n).toBeGreaterThan(2);
});

it('ne demande que des trouvailles qui existent, et se remplit peu à peu', () => {
  for (const n of ALL_NEEDS) {
    for (const id of NEEDS[n].base.flat()) expect(all, id).toContain(id);
    expect(footing(n, new Set())[0]).toBe(0);
    const [have, of] = footing(n, new Set(all));
    expect(have).toBe(of);
  }
  expect(footing('boire', new Set<DiscoveryId>(['source', 'eau', 'outre']))).toEqual([2, 3]);
});
