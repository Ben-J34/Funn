import { expect, it } from 'vitest';
import { isleOf } from './isle';
import { BEYOND, gatesOf, spiresOf } from './spires';

it.each([isleOf('epave'), isleOf('grande'), ...[1, 2, 3, 4, 5].map((n) => isleOf(`ile-${n}`, 77))])('dresse des pitons hors d’atteinte du radeau, et laisse la mer ouverte dans l’axe du passage (%#)', (isle) => {
  const all = spiresOf(isle), gates = gatesOf(isle);
  expect(all.length).toBeGreaterThan(isle.way ? 8 : 4);
  for (const s of all) {
    const r = Math.hypot(s.x, s.z);
    if (!s.hill) expect(r - s.wide).toBeGreaterThanOrEqual(isle.bar + BEYOND - 1);
    for (const gate of gates) {
      const away = Math.atan2(s.z, s.x) - gate;
      if (!s.hill) expect(Math.abs(Math.atan2(Math.sin(away), Math.cos(away))) * r).toBeGreaterThan(s.wide);
    }
  }
  // Toujours les mêmes : l'horizon ne change pas d'une visite à l'autre.
  expect(spiresOf(isle)).toEqual(all);
});
