import { assemble } from '../craft/assemble';
import { BASES } from '../craft/matter';
import { raftState } from '../craft/raft';
import { RATIONS } from './voyage';

/** De quoi essayer un départ et une sauvegarde. */
const { bois, liane, toile } = BASES, make = (...p: (typeof bois)[]) => assemble(p).item, float = make(bois, bois, bois, liane), claie = make(bois, bois, liane);
export const RAW = {
  wood: bois,
  crossing: { raft: raftState([float, float, float, liane, liane, make(toile, toile, bois, liane), make(claie, bois, bois, liane)]), food: RATIONS, weight: 20, clouds: 0 },
  save: { warmth: 0.8, food: 0.8, days: 3.3, looted: [], known: [], raft: { parts: [] }, lands: { grande: { camp: [], left: [] } } },
};
