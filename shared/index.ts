export * from './types/game';
export * from './balance/combatMath';
export * from './balance/progressionMath';
export * from './balance/skillRules';
export * from './combat/lootTable';
export * from './crafting/forgeSystem';
export * from './maps/mapRegistry';
export * from './social/mmorpgRules';

import balanceConfig from './balance/balance_config.json';
import suppressionMatrix from './balance/suppression_matrix.json';
import simulationCases from './balance/simulation_cases.json';
import weaponsConfig from './configs/weapons.json';
import mapsConfig from './configs/maps.json';
import monstersBossesConfig from './configs/monsters_bosses.json';
import materialsForgeConfig from './configs/materials_forge.json';
import assetManifest from './configs/asset_manifest.json';

export {
  balanceConfig,
  suppressionMatrix,
  simulationCases,
  weaponsConfig,
  mapsConfig,
  monstersBossesConfig,
  materialsForgeConfig,
  assetManifest,
};
