// ==========================================================
// PHIÊU LƯU KÌ ẢO — Map Registry (Data-Driven từ maps.json)
// ==========================================================

import mapsData from '../configs/maps.json';
import type { MapPortal, MapZoneConfig } from '../types/game';

export interface MapObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface MapNpc {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
}

export interface PlayableMapConfig extends MapZoneConfig {
  worldSize: { width: number; height: number };
  respawnPoint: { x: number; y: number };
  ambientTheme: { particleType: string; tintHex: string };
  obstacles: MapObstacle[];
  npcs: MapNpc[];
}

const CORE_MAPS = mapsData.coreMaps as unknown as PlayableMapConfig[];
const BOSS_ARENAS = mapsData.bossArenas as unknown as PlayableMapConfig[];
const ALL_PLAYABLE_MAPS: PlayableMapConfig[] = [...CORE_MAPS, ...BOSS_ARENAS];

const MAP_INDEX = new Map<string, PlayableMapConfig>(
  ALL_PLAYABLE_MAPS.map((m) => [m.id, m])
);

export function getAllPlayableMaps(): PlayableMapConfig[] {
  return ALL_PLAYABLE_MAPS;
}

export function getCoreMaps(): PlayableMapConfig[] {
  return CORE_MAPS;
}

export function getBossArenas(): PlayableMapConfig[] {
  return BOSS_ARENAS;
}

export function getMapById(mapId: string): PlayableMapConfig | undefined {
  return MAP_INDEX.get(mapId);
}

export function getPortalsForMap(mapId: string): MapPortal[] {
  return MAP_INDEX.get(mapId)?.portals ?? [];
}

export function checkMapEntry(
  mapId: string,
  playerLevel: number
): {
  exists: boolean;
  map?: PlayableMapConfig;
  underLeveled: boolean;
  recommendedMin: number;
} {
  const map = MAP_INDEX.get(mapId);
  if (!map) {
    return { exists: false, underLeveled: false, recommendedMin: 1 };
  }
  return {
    exists: true,
    map,
    underLeveled: playerLevel < map.recommendedLevelMin,
    recommendedMin: map.recommendedLevelMin,
  };
}

/**
 * Kiểm tra tọa độ (x, y) có nằm trong chướng ngại vật (có đệm pad px) hay không.
 */
export function isPointBlocked(
  map: PlayableMapConfig,
  x: number,
  y: number,
  pad = 0
): boolean {
  for (const obs of map.obstacles) {
    const halfW = obs.w / 2 + pad;
    const halfH = obs.h / 2 + pad;
    if (
      x >= obs.x - halfW &&
      x <= obs.x + halfW &&
      y >= obs.y - halfH &&
      y <= obs.y + halfH
    ) {
      return true;
    }
  }
  return false;
}
