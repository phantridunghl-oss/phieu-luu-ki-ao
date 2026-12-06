// ==========================================================
// PHIÊU LƯU KÌ ẢO — Hệ thống Trang bị, Giáp Tề Thiên & Lò Rèn
// Khớp thiết kế Nhu_Y_Kim_Co_Bong.docx, No_Lien_Chau.docx & UI Icon 1.docx:
//   - 5 cấp nâng cấp (Phàm Thiết -> Như Ý Kim Cô)
//   - 5 sao mỗi cấp (+4% chỉ số/sao, tối đa +20%)
//   - Đủ 5 sao mới được lên cấp kế tiếp
//   - Thất bại không tụt cấp, mất 50% nguyên liệu & +25 Phúc Duyên (đủ 100 = 100% thành công)
//   - Quy đổi 10 mảnh hiếm = 1 nguyên liệu hoàn chỉnh
// ==========================================================

import materialsForgeData from '../configs/materials_forge.json';
import weaponsData from '../configs/weapons.json';
import type { UpgradeRequirement, WeaponLineId } from '../types/game';

export type EquipmentSlot = 'weapon' | 'helmet' | 'armor' | 'bracers' | 'boots';

export interface EquipmentItemState {
  slot: EquipmentSlot;
  itemId: string;
  name: string;
  upgradeLevel: number; // 1..5
  stars: number; // 0..5
  pityLuck: number; // 0..100
}

export type EquipmentSetMap = Record<EquipmentSlot, EquipmentItemState>;

const WEAPON_LEVEL_STATS = [
  { level: 1, name: 'Phàm Thiết', atk: 100, def: 80, hp: 1000 },
  { level: 2, name: 'Huyền Thiết', atk: 180, def: 150, hp: 1800 },
  { level: 3, name: 'Tử Kim', atk: 300, def: 260, hp: 3000 },
  { level: 4, name: 'Thần Thiết', atk: 480, def: 420, hp: 4800 },
  { level: 5, name: 'Như Ý Kim Cô', atk: 750, def: 650, hp: 7500 },
];

const ARMOR_SHARE_PCT: Record<Exclude<EquipmentSlot, 'weapon'>, number> = {
  helmet: 20,
  armor: 40,
  bracers: 15,
  boots: 25,
};

export function createDefaultEquipment(weaponLine: WeaponLineId): EquipmentSetMap {
  const wpnName =
    weaponLine === 'nhu_y_kim_co_bong'
      ? 'Như Ý Kim Cô Bổng'
      : weaponLine === 'no_lien_chau'
      ? 'Nỏ Liên Châu'
      : 'Tru Tiên Tứ Kiếm';

  return {
    weapon: { slot: 'weapon', itemId: weaponLine, name: wpnName, upgradeLevel: 1, stars: 0, pityLuck: 0 },
    helmet: { slot: 'helmet', itemId: 'phuong_si_tu_kim_quan', name: 'Phượng Sí Tử Kim Quán', upgradeLevel: 1, stars: 0, pityLuck: 0 },
    armor: { slot: 'armor', itemId: 'toa_tu_hoang_kim_giap', name: 'Tỏa Tử Hoàng Kim Giáp', upgradeLevel: 1, stars: 0, pityLuck: 0 },
    bracers: { slot: 'bracers', itemId: 'kim_tinh_ho_uyen', name: 'Kim Tinh Hộ Uyển', upgradeLevel: 1, stars: 0, pityLuck: 0 },
    boots: { slot: 'boots', itemId: 'bo_van_ly', name: 'Bộ Vân Lý', upgradeLevel: 1, stars: 0, pityLuck: 0 },
  };
}

export interface ComputedEquipmentBonuses {
  bonusAtk: number;
  bonusDef: number;
  bonusHp: number;
  set2Unlocked: boolean;
  set4Unlocked: boolean;
  lv5Empowered: boolean;
  furyGainMultiplierPct: number;
  baoTheExtraSec: number;
  stanceShieldHpPct: number;
  helmetCooldownRedPct: number;
  armorBigDamageRedPct: number;
  bootsMoveSpeedPct: number;
}

/**
 * Tính chỉ số cộng thêm & hiệu ứng Giáp Tề Thiên Hoàng Kim Bộ tách biệt khỏi chỉ số cơ bản Excel.
 */
export function computeEquipmentBonuses(equipment: EquipmentSetMap): ComputedEquipmentBonuses {
  const wpn = equipment.weapon;
  const wpnTier = WEAPON_LEVEL_STATS[Math.min(5, Math.max(1, wpn.upgradeLevel)) - 1];
  const wpnStarMult = 1 + Math.min(5, Math.max(0, wpn.stars)) * 0.04;
  const bonusAtk = Math.round(wpnTier.atk * wpnStarMult);

  let rawDef = 0;
  let rawHp = 0;
  const armorSlots: Array<Exclude<EquipmentSlot, 'weapon'>> = ['helmet', 'armor', 'bracers', 'boots'];

  let countLv2Plus = 0;
  let countLv4Plus = 0;
  let countLv5 = 0;

  for (const slot of armorSlots) {
    const piece = equipment[slot];
    const lv = Math.min(5, Math.max(1, piece.upgradeLevel));
    const tier = WEAPON_LEVEL_STATS[lv - 1];
    const share = ARMOR_SHARE_PCT[slot] / 100;
    const starMult = 1 + Math.min(5, Math.max(0, piece.stars)) * 0.04;
    rawDef += tier.def * share * starMult;
    rawHp += tier.hp * share * starMult;

    if (lv >= 2) countLv2Plus++;
    if (lv >= 4) countLv4Plus++;
    if (lv >= 5) countLv5++;
  }

  const bonusDef = Math.round(rawDef);
  const bonusHp = Math.round(rawHp);

  const set2Unlocked = countLv2Plus >= 2;
  const set4Unlocked = countLv4Plus >= 4;
  const lv5Empowered = countLv5 >= 4;
  const empMult = lv5Empowered ? 1.2 : 1.0;

  let furyGainMultiplierPct = 100;
  if (set2Unlocked) furyGainMultiplierPct += Math.round(20 * empMult);
  if (equipment.bracers.upgradeLevel >= 3) furyGainMultiplierPct += Math.round(10 * empMult);

  const helmetCooldownRedPct = equipment.helmet.upgradeLevel >= 3 ? Math.round(5 * empMult) : 0;
  const armorBigDamageRedPct = equipment.armor.upgradeLevel >= 3 ? Math.round(15 * empMult) : 0;
  const bootsMoveSpeedPct = equipment.boots.upgradeLevel >= 3 ? Math.round(10 * empMult) : 0;
  const stanceShieldHpPct = set4Unlocked ? Math.round(10 * empMult) : 0;
  const baoTheExtraSec = set4Unlocked ? 2 : 0;

  return {
    bonusAtk,
    bonusDef,
    bonusHp,
    set2Unlocked,
    set4Unlocked,
    lv5Empowered,
    furyGainMultiplierPct,
    baoTheExtraSec,
    stanceShieldHpPct,
    helmetCooldownRedPct,
    armorBigDamageRedPct,
    bootsMoveSpeedPct,
  };
}

export interface StarCost {
  materials: Array<{ materialId: string; quantity: number }>;
  gold: number;
}

export function getStarUpgradeCost(
  item: EquipmentItemState,
  weaponLine: WeaponLineId
): StarCost | null {
  if (item.stars >= 5) return null;
  const lv = Math.min(5, Math.max(1, item.upgradeLevel));
  const starNext = item.stars + 1;
  const isCrossbow = item.slot === 'weapon' && weaponLine === 'no_lien_chau';

  const matByLv = isCrossbow
    ? ['tung_moc_thiet', 'thanh_ngoc_thach', 'ngan_ti_bac', 'linh_hon_ngoc', 'than_co_loi_no']
    : ['linh_thiet', 'hoa_tinh', 'huyen_thiet', 'tu_kim_sa', 'long_cung_thiet'];

  const baseQty = item.slot === 'weapon' ? 3 : 2;
  return {
    materials: [{ materialId: matByLv[lv - 1], quantity: baseQty * starNext }],
    gold: 500 * lv * starNext,
  };
}

export interface ForgeActionResult {
  success: boolean;
  outcome: 'upgraded' | 'failed_pity' | 'rejected';
  message: string;
  item: EquipmentItemState;
  materials: Record<string, number>;
  gold: string;
}

export function upgradeEquipmentStar(params: {
  item: EquipmentItemState;
  weaponLine: WeaponLineId;
  materials: Record<string, number>;
  gold: string | bigint;
}): ForgeActionResult {
  const { item, weaponLine } = params;
  const mats = { ...params.materials };
  let gold = BigInt(params.gold);

  if (item.stars >= 5) {
    return {
      success: false,
      outcome: 'rejected',
      message: 'Trang bị đã đạt tối đa 5 sao ở cấp hiện tại. Hãy đột phá lên cấp kế tiếp!',
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  const cost = getStarUpgradeCost(item, weaponLine);
  if (!cost) {
    return {
      success: false,
      outcome: 'rejected',
      message: 'Không tìm thấy công thức nâng sao.',
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  if (gold < BigInt(cost.gold)) {
    return {
      success: false,
      outcome: 'rejected',
      message: `Không đủ Vàng (cần ${cost.gold}).`,
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  for (const req of cost.materials) {
    if ((mats[req.materialId] ?? 0) < req.quantity) {
      return {
        success: false,
        outcome: 'rejected',
        message: `Thiếu nguyên liệu ${req.materialId} (cần ${req.quantity}).`,
        item: { ...item },
        materials: mats,
        gold: gold.toString(),
      };
    }
  }

  // Trừ tài nguyên nguyên tử
  gold -= BigInt(cost.gold);
  for (const req of cost.materials) {
    mats[req.materialId] = Math.max(0, (mats[req.materialId] ?? 0) - req.quantity);
  }

  const nextItem: EquipmentItemState = { ...item, stars: item.stars + 1 };
  return {
    success: true,
    outcome: 'upgraded',
    message: `Nâng sao thành công! ${nextItem.name} đạt ${nextItem.stars}★ (+${nextItem.stars * 4}% chỉ số).`,
    item: nextItem,
    materials: mats,
    gold: gold.toString(),
  };
}

export function getLevelUpgradeRecipe(
  weaponLine: WeaponLineId,
  fromLevel: number,
  slot: EquipmentSlot = 'weapon'
): UpgradeRequirement | undefined {
  const isCrossbow = slot === 'weapon' && weaponLine === 'no_lien_chau';
  const list = (
    isCrossbow
      ? materialsForgeData.upgradeRecipes.no_lien_chau
      : materialsForgeData.upgradeRecipes.nhu_y_kim_co_bong
  ) as UpgradeRequirement[];
  const base = list.find((r) => r.fromLevel === fromLevel);
  if (!base) return undefined;

  // Giáp nâng từng món nên chi phí bằng 50% vũ khí (giữ nguyên danh sách nguyên liệu & tỉ lệ thành công)
  if (slot !== 'weapon') {
    return {
      ...base,
      gold: Math.max(1000, Math.round(base.gold * 0.5)),
      materials: base.materials.map((m) => ({
        materialId: m.materialId,
        quantity: Math.max(1, Math.ceil(m.quantity * 0.5)),
      })),
    };
  }
  return base;
}

export function upgradeEquipmentLevel(params: {
  item: EquipmentItemState;
  weaponLine: WeaponLineId;
  materials: Record<string, number>;
  gold: string | bigint;
  rng?: () => number;
}): ForgeActionResult {
  const { item, weaponLine } = params;
  const mats = { ...params.materials };
  let gold = BigInt(params.gold);
  const rng = params.rng ?? Math.random;

  if (item.upgradeLevel >= 5) {
    return {
      success: false,
      outcome: 'rejected',
      message: 'Trang bị đã đạt cấp tối đa (Cấp 5).',
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  if (item.stars < 5) {
    return {
      success: false,
      outcome: 'rejected',
      message: 'Cần đạt đủ 5★ ở cấp hiện tại trước khi đột phá cấp mới!',
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  const recipe = getLevelUpgradeRecipe(weaponLine, item.upgradeLevel, item.slot);
  if (!recipe) {
    return {
      success: false,
      outcome: 'rejected',
      message: 'Không tìm thấy công thức lên cấp.',
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  if (gold < BigInt(recipe.gold)) {
    return {
      success: false,
      outcome: 'rejected',
      message: `Không đủ Vàng (cần ${recipe.gold}).`,
      item: { ...item },
      materials: mats,
      gold: gold.toString(),
    };
  }

  for (const req of recipe.materials) {
    if ((mats[req.materialId] ?? 0) < req.quantity) {
      return {
        success: false,
        outcome: 'rejected',
        message: `Thiếu nguyên liệu ${req.materialId} (cần ${req.quantity}).`,
        item: { ...item },
        materials: mats,
        gold: gold.toString(),
      };
    }
  }

  const guaranteedByPity = item.pityLuck >= 100;
  const rolledSuccess = guaranteedByPity || rng() * 100 < recipe.successRatePct;

  if (rolledSuccess) {
    gold -= BigInt(recipe.gold);
    for (const req of recipe.materials) {
      mats[req.materialId] = Math.max(0, (mats[req.materialId] ?? 0) - req.quantity);
    }
    const nextItem: EquipmentItemState = {
      ...item,
      upgradeLevel: item.upgradeLevel + 1,
      stars: 0,
      pityLuck: 0,
    };
    return {
      success: true,
      outcome: 'upgraded',
      message: guaranteedByPity
        ? `Phúc Duyên 100! Đột phá chắc chắn thành công lên Cấp ${nextItem.upgradeLevel}!`
        : `Chúc mừng! Đột phá thành công lên Cấp ${nextItem.upgradeLevel}!`,
      item: nextItem,
      materials: mats,
      gold: gold.toString(),
    };
  }

  // Thất bại: không tụt cấp/sao, mất 50% nguyên liệu + 50% Vàng, cộng +25 Phúc Duyên
  gold -= BigInt(Math.ceil(recipe.gold * 0.5));
  for (const req of recipe.materials) {
    const loss = Math.max(1, Math.ceil(req.quantity * 0.5));
    mats[req.materialId] = Math.max(0, (mats[req.materialId] ?? 0) - loss);
  }
  const nextPity = Math.min(100, item.pityLuck + 25);
  const nextItem: EquipmentItemState = { ...item, pityLuck: nextPity };

  return {
    success: false,
    outcome: 'failed_pity',
    message: `Rèn thất bại! Không tụt cấp, tiêu hao 50% nguyên liệu & nhận +25 Phúc Duyên (${nextPity}/100).`,
    item: nextItem,
    materials: mats,
    gold: gold.toString(),
  };
}

export interface FragmentConvertResult {
  success: boolean;
  convertedCount: number;
  targetMaterialId?: string;
  message: string;
  materials: Record<string, number>;
}

/**
 * Quy đổi 10 mảnh hiếm = 1 nguyên liệu hoàn chỉnh.
 */
export function convertFragments(params: {
  fragmentId: string;
  times?: number;
  materials: Record<string, number>;
}): FragmentConvertResult {
  const mats = { ...params.materials };
  const rule = materialsForgeData.fragmentConversions.find(
    (f) => f.fragmentId === params.fragmentId
  );
  if (!rule) {
    return {
      success: false,
      convertedCount: 0,
      message: 'Loại mảnh không hợp lệ.',
      materials: mats,
    };
  }

  const have = mats[params.fragmentId] ?? 0;
  const maxPossible = Math.floor(have / rule.ratio);
  const want = params.times !== undefined ? Math.max(1, Math.floor(params.times)) : maxPossible;

  if (maxPossible < 1 || have < want * rule.ratio) {
    return {
      success: false,
      convertedCount: 0,
      message: `Cần tối thiểu ${rule.ratio} mảnh để quy đổi (hiện có ${have}).`,
      materials: mats,
    };
  }

  mats[params.fragmentId] = have - want * rule.ratio;
  mats[rule.targetMaterialId] = (mats[rule.targetMaterialId] ?? 0) + want;

  return {
    success: true,
    convertedCount: want,
    targetMaterialId: rule.targetMaterialId,
    message: `Quy đổi thành công ${want * rule.ratio} mảnh → +${want} nguyên liệu hoàn chỉnh!`,
    materials: mats,
  };
}

export interface WeaponTierVisual {
  level: number;
  tierName: string;
  bodyColorHex: number;
  slashColorHex: number;
  hasAura: boolean;
}

export function getWeaponTierVisual(
  weaponLine: WeaponLineId,
  upgradeLevel: number
): WeaponTierVisual {
  const lv = Math.min(5, Math.max(1, upgradeLevel));
  if (weaponLine === 'no_lien_chau') {
    const nlc = weaponsData.weaponLines[1].levels?.[lv - 1];
    const colors = [0x78716c, 0x2dd4bf, 0x0d9488, 0x5eead4, 0xfacc15];
    return {
      level: lv,
      tierName: nlc?.name ?? `Cấp ${lv}`,
      bodyColorHex: colors[lv - 1],
      slashColorHex: colors[lv - 1],
      hasAura: lv >= 4,
    };
  }
  const tier = WEAPON_LEVEL_STATS[lv - 1];
  const bodyColors = [0x64748b, 0x334155, 0x991b1b, 0xb91c1c, 0xdc2626];
  const slashColors = [0xe2e8f0, 0xea580c, 0xf59e0b, 0xfacc15, 0x2dd4bf];
  return {
    level: lv,
    tierName: tier.name,
    bodyColorHex: bodyColors[lv - 1],
    slashColorHex: slashColors[lv - 1],
    hasAura: lv >= 3,
  };
}
