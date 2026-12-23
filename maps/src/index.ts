import { buildKonigsberg, konigsbergMeta } from './konigsberg';
import { buildNormandy, normandyMeta } from './normandy';
import { buildStalingrad, stalingradMeta } from './stalingrad';
import type { MapData, MapId, MapMeta } from './types';

export * from './types';

const BUILDERS: Record<MapId, () => MapData> = { stalingrad: buildStalingrad, normandy: buildNormandy, konigsberg: buildKonigsberg };
export const MAP_META: Record<MapId, MapMeta> = { stalingrad: stalingradMeta, normandy: normandyMeta, konigsberg: konigsbergMeta };
/** Rotation order. */
export const MAP_IDS: readonly MapId[] = ['stalingrad', 'normandy', 'konigsberg'];

/** Maps are generated deterministically, so client and server always agree on geometry. */
export function buildMap(id: MapId): MapData {
  if (!Object.hasOwn(BUILDERS, id)) throw new Error(`Unknown map: ${id}`);
  return BUILDERS[id]();
}
