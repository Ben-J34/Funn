import { assemble } from './assemble';
import { BASES, PROPERTIES, USES, type Matter } from './matter';

/** Pour les tests : tous les mélanges de matières brutes, dans tous les ordres. `heart` ne garde que ceux dont le cœur est l'une d'elles. */
export function* mixes(max: number, heart = Object.values(BASES)): Generator<Matter[]> {
  const all = Object.values(BASES);
  const grow = function* (prefix: Matter[]): Generator<Matter[]> {
    if (prefix.length >= 2) yield prefix;
    if (prefix.length < max) for (const m of prefix.length ? all : heart) yield* grow([...prefix, m]);
  };
  yield* grow([]);
}

/** Vérifie une part des mélanges de 2 à 4 matières : bornés, et toujours les mêmes. Un million en tout, partagé entre plusieurs fichiers qui tournent côte à côte. */
export function flaw(part: number, of: number): string | null {
  for (const parts of mixes(4, Object.values(BASES).filter((_, i) => i % of === part))) {
    const r = assemble(parts), again = assemble(parts);
    if (!PROPERTIES.every((k) => r.item.props[k] >= 0 && r.item.props[k] <= 1)) return `hors bornes : ${r.item.key}`;
    const same = r.item.key === again.item.key && r.item.name === again.item.name && r.item.mass === again.item.mass && r.use === again.use && r.cohesion === again.cohesion && r.effect?.kind === again.effect?.kind && r.effect?.power === again.effect?.power
      && PROPERTIES.every((k) => r.item.props[k] === again.item.props[k]) && USES.every((k) => r.uses[k] === again.uses[k]);
    if (!same) return `changeant : ${r.item.key}`;
  }
  return null;
}
