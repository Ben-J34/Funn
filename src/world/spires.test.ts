import { expect, it } from 'vitest';
import { WEST } from '../survival/climate';
import { ISLES } from './isle';
import { BEYOND, spiresOf } from './spires';

it.each(Object.values(ISLES))('dresse des pitons hors d’atteinte du radeau, et laisse la mer ouverte dans l’axe du passage (%#)', (isle) => {
  const all = spiresOf(isle), gate = Math.atan2(WEST[1] * isle.way, WEST[0] * isle.way);
  expect(all.length).toBeGreaterThan(8);
  for (const s of all) {
    const r = Math.hypot(s.x, s.z), away = Math.atan2(s.z, s.x) - gate;
    if (!s.hill) expect(r - s.wide).toBeGreaterThanOrEqual(isle.bar + BEYOND - 1);
    if (!s.hill) expect(Math.abs(Math.atan2(Math.sin(away), Math.cos(away))) * r).toBeGreaterThan(s.wide);
  }
  // Toujours les mêmes : l'horizon ne change pas d'une visite à l'autre.
  expect(spiresOf(isle)).toEqual(all);
});
