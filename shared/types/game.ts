// ==========================================================
// PHIÊU LƯU KÌ ẢO — Shared Types (Client & Server)
// Lưu ý: Các chỉ số lớn (ATK, HP, Damage, EXP, Gold) được
// truyền qua mạng dưới dạng string số nguyên để tránh sai số
// JavaScript float64 (Number.MAX_SAFE_INTEGER = 9.007e15).
// ==========================================================

export type WorldTier = 'Hạ' | 'Tiên';

export interface RealmDefinition {
  index: number; // 1..14
  name: string;
  startLevel: number;
  endLevel: number;
  world: WorldTier;
}

export interface RealmInfo {
  level: number;
  realmIndex: number; // 1..14
  realmName: string;
  subRealmIndex: number; // 1..4
  subRealmName: string;
  world: WorldTier;
}

export interface BaseStats {
  level: number;
  realm: RealmInfo;
  atk: string; // BigInt string
  hp: string;  // BigInt string
}

export type CombatRating =
  | 'Hạ rất nhanh'
  | 'Cân bằng'
  | 'Khó khăn'
  | 'Gần như không thể';

export interface DamageCalculationInput {
  attackerLevel: number;
  targetLevel: number;
  /** Hệ số kỹ năng tính theo Basis Points (10000 = 100%, 30000 = 300%) */
  skillCoeffBps: bigint | number;
  /** Chỉ áp dụng cho kỹ năng như Tuyệt Tiên Diệt Thế khi đánh mục tiêu cảnh giới cao hơn */
  ignoreOneSuppression?: boolean;
  /** Hệ số thưởng thêm từ nội tại/trang bị tính theo Basis Points (mặc định 10000 = 100%) */
  bonusMultiplierBps?: bigint | number;
}

export interface DamageCalculationResult {
  attackerAtk: string;
  targetHp: string;
  attackerRealm: RealmInfo;
  targetRealm: RealmInfo;
  rawRealmDiff: number;
  effectiveRealmDiff: number;
  damagePerHit: string;
  hitsToKill: string;
  rating: CombatRating;
}

export type WeaponLineId =
  | 'nhu_y_kim_co_bong'
  | 'no_lien_chau'
  | 'tru_tien_tu_kiem';

export type StaffStance = 'tieu_tuong' | 'dai_tuong';

export type SwordId = 'tru_tien' | 'luc_tien' | 'ham_tien' | 'tuyet_tien';

export type SwordGrade = 'Linh Khí' | 'Bảo Khí' | 'Tiên Khí';

export interface SkillDefinition {
  id: string;
  name: string;
  category: 'normal' | 'stance_toggle' | 'active' | 'ultimate' | 'awakening' | 'passive';
  cooldownSec: number;
  manaCost: number;
  spiritArrowCost?: number;
  skillCoeffPct: number;
  proposed?: boolean;
  ignoreOneSuppression?: boolean;
  description: string;
  visualEffect: string;
}

export interface ArmorPieceDefinition {
  slot: 'helmet' | 'armor' | 'bracers' | 'boots';
  name: string;
  statSharePct: number;
  unlockEffectLevel: number;
  effectDescription: string;
}

export interface UpgradeRequirement {
  fromLevel: number;
  toLevel: number;
  materials: Array<{ materialId: string; quantity: number }>;
  gold: number;
  successRatePct: number;
}

export interface MapPortal {
  id: string;
  targetMapId: string;
  label: string;
  x: number;
  y: number;
  minLevel?: number;
}

export interface MapZoneConfig {
  id: string;
  name: string;
  line: WeaponLineId | 'hub' | 'tien_gioi';
  recommendedLevelMin: number;
  recommendedLevelMax: number;
  isSafeZone: boolean;
  isBossArena: boolean;
  backgroundAsset: string;
  bgmKey: string;
  spawnPoint: { x: number; y: number };
  portals: MapPortal[];
  monsterIds: string[];
  bossId?: string;
  materialIds: string[];
  description: string;
}

export interface DropEntry {
  itemId: string;
  itemType: 'material' | 'fragment' | 'ticket' | 'gold';
  dropRatePct: number;
  minQty: number;
  maxQty: number;
  guaranteedOnBoss?: boolean;
}

export interface MonsterConfig {
  id: string;
  name: string;
  tier: 'normal' | 'elite' | 'boss';
  line: WeaponLineId | 'tien_gioi';
  mapId: string;
  baseLevel: number;
  assetPath?: string;
  aiBehaviors: string[];
  counterHint: string;
  phases?: Array<{
    phase: number;
    hpThresholdPct: number;
    mechanic: string;
  }>;
  drops: DropEntry[];
  noHitCounterBonusPct?: number;
}

export interface CharacterSummary {
  id: string;
  userId: string;
  name: string;
  level: number;
  exp: string;
  realm: RealmInfo;
  activeWeaponLine: WeaponLineId;
  currentMapId: string;
  posX: number;
  posY: number;
  gold: string;
  jade: string;
  updatedAt: string;
}

export interface InventoryItemRecord {
  id: string;
  itemId: string;
  itemType: 'weapon' | 'armor' | 'material' | 'fragment' | 'consumable' | 'ticket';
  quantity: number;
  upgradeLevel: number;
  stars: number;
  pityLuck: number;
  grade?: SwordGrade;
  equippedSlot?: string | null;
}

export interface QuestProgressRecord {
  questId: string;
  status: 'locked' | 'active' | 'completed';
  progress: Record<string, number>;
}
