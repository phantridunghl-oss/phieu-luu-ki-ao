// ==========================================================
// PHIÊU LƯU KÌ ẢO — Bảng Rơi Vật Phẩm, Cơ chế Khắc Chế & Giới hạn Boss
// ==========================================================

import monstersBossesData from '../configs/monsters_bosses.json';
import materialsForgeData from '../configs/materials_forge.json';
import type { MonsterConfig, StaffStance } from '../types/game';

const MONSTERS = monstersBossesData.monstersAndBosses as unknown as MonsterConfig[];
const MONSTER_MAP = new Map<string, MonsterConfig>(MONSTERS.map((m) => [m.id, m]));

const MATERIAL_NAME_MAP = new Map<string, string>(
  materialsForgeData.materials.map((m) => [m.id, m.name])
);

export function getMonsterDef(monsterId: string): MonsterConfig | undefined {
  return MONSTER_MAP.get(monsterId);
}

export function getMaterialName(materialId: string): string {
  if (materialId === 'manh_phuong_vu') return 'Mảnh Phượng Vũ';
  if (materialId === 'manh_dinh_hai_than_thiet') return 'Mảnh Định Hải Thần Thiết';
  if (materialId === 'manh_than_co_loi_no') return 'Mảnh Thần Cơ Lõi Nỏ';
  if (materialId === 'manh_tien_khi_kiem_hon') return 'Mảnh Tiên Khí Kiếm Hồn';
  return MATERIAL_NAME_MAP.get(materialId) ?? materialId;
}

export interface DefenseModifierInput {
  monsterId: string;
  isStunned: boolean;
  isBurrowed: boolean;
  isAirborne: boolean;
  hitFromBehind: boolean;
  skillId: string;
  stance: StaffStance;
}

export interface DefenseModifierResult {
  /** Hệ số nhân sát thương theo Basis Points (10000n = 100%) */
  multiplierBps: bigint;
  countered: boolean;
  breakBurrow?: boolean;
  calloutText?: string;
}

/**
 * Đánh giá cơ chế phòng thủ & kỹ năng khắc chế của từng Quái / Boss Tây Du.
 */
export function evaluateDefenseModifier(
  input: DefenseModifierInput
): DefenseModifierResult {
  const id = input.monsterId;

  if (id === 'hac_hung_tinh') {
    if (input.skillId === 'dinh_hai_than_cham' || input.isStunned) {
      return {
        multiplierBps: 12500n,
        countered: true,
        calloutText: '⚡ PHÁ GIÁP ĐỊNH HẢI!',
      };
    }
    return {
      multiplierBps: 5000n,
      countered: false,
      calloutText: 'GIÁP DÀY -50%',
    };
  }

  if (id === 'ha_binh_giai_tuong') {
    const isBehindOrClone =
      input.hitFromBehind || input.skillId === 'that_thap_nhi_bien';
    if (isBehindOrClone) {
      return {
        multiplierBps: 12500n,
        countered: true,
        calloutText: '⚡ ĐÁNH VÒNG SAU LƯNG!',
      };
    }
    return {
      multiplierBps: 3000n,
      countered: false,
      calloutText: 'MAI CUA CHẶN -70%',
    };
  }

  if (id === 'sa_yeu_thuy_quai') {
    if (input.isBurrowed) {
      if (input.skillId === 'can_dau_van_phi_kich') {
        return {
          multiplierBps: 14000n,
          countered: true,
          breakBurrow: true,
          calloutText: '⚡ ĐẬP VỠ ẨN CÁT!',
        };
      }
      return {
        multiplierBps: 4000n,
        countered: false,
        calloutText: 'ẨN DƯỚI CÁT -60%',
      };
    }
    if (input.skillId === 'can_dau_van_phi_kich') {
      return {
        multiplierBps: 12500n,
        countered: true,
        calloutText: '⚡ KHẮC CHẾ!',
      };
    }
  }

  if (id === 'kim_si_dai_bang') {
    if (input.isAirborne) {
      return {
        multiplierBps: 4000n,
        countered: false,
        calloutText: 'ĐANG BAY CAO -60%',
      };
    }
    if (input.stance === 'dai_tuong') {
      return {
        multiplierBps: 13500n,
        countered: true,
        calloutText: '⚡ PHẢN CÔNG ĐẠI TƯỚNG!',
      };
    }
  }

  if (id === 'yeu_lang' && input.stance === 'dai_tuong') {
    return { multiplierBps: 12000n, countered: true, calloutText: '⚡ QUÉT RỘNG ĐẠI TƯỚNG!' };
  }

  if (id === 'hoa_diem_yeu' && input.stance === 'tieu_tuong') {
    return { multiplierBps: 11500n, countered: true };
  }

  if (id === 'hac_phong_dai_vuong' && input.skillId === 'dai_nao_thien_cung') {
    return { multiplierBps: 13000n, countered: true, calloutText: '⚡ PHÁ CHẤN ĐỘNG!' };
  }

  if (id === 'kim_si_dai_bang_vuong' && input.skillId === 'can_dau_van_phi_kich') {
    return { multiplierBps: 13000n, countered: true, calloutText: '⚡ ĐUỔI KỊP ĐẠI BÀNG!' };
  }

  if (id === 'dong_hai_long_vuong' && input.skillId === 'that_thap_nhi_bien') {
    return { multiplierBps: 12000n, countered: true };
  }

  return { multiplierBps: 10000n, countered: false };
}

export interface DroppedLootItem {
  itemId: string;
  itemType: 'material' | 'fragment' | 'ticket' | 'gold';
  quantity: number;
}

export interface LootRollResult {
  items: DroppedLootItem[];
  gold: bigint;
  noHitBonusApplied: boolean;
}

/**
 * Quay vật phẩm rơi từ bảng drops của Quái / Tinh Anh / Boss.
 * Nếu `counteredNoHit = true`, thưởng +10% nguyên liệu (làm tròn tối thiểu +1) và +10% Vàng.
 */
export function rollMonsterDrops(
  monsterId: string,
  opts?: { counteredNoHit?: boolean; rng?: () => number }
): LootRollResult {
  const def = MONSTER_MAP.get(monsterId);
  const rng = opts?.rng ?? Math.random;
  const noHitBonus = Boolean(opts?.counteredNoHit);

  if (!def) {
    return { items: [], gold: 0n, noHitBonusApplied: false };
  }

  const items: DroppedLootItem[] = [];
  for (const d of def.drops) {
    const rollPct = rng() * 100;
    const guaranteed = Boolean(d.guaranteedOnBoss) || d.dropRatePct >= 100;
    if (guaranteed || rollPct <= d.dropRatePct) {
      const span = Math.max(0, d.maxQty - d.minQty);
      const baseQty = d.minQty + Math.floor(rng() * (span + 1));
      const bonusQty = noHitBonus ? Math.max(1, Math.floor(baseQty * 0.1)) : 0;
      items.push({
        itemId: d.itemId,
        itemType: d.itemType,
        quantity: baseQty + bonusQty,
      });
    }
  }

  const baseGold =
    def.tier === 'boss'
      ? BigInt(def.baseLevel * 120)
      : def.tier === 'elite'
      ? BigInt(def.baseLevel * 35)
      : BigInt(def.baseLevel * 12);
  const gold = noHitBonus ? (baseGold * 11n) / 10n : baseGold;

  return {
    items,
    gold,
    noHitBonusApplied: noHitBonus && items.length > 0,
  };
}

export interface BossEntryCheckResult {
  allowed: boolean;
  usedTicket: boolean;
  remainingFreeRuns: number;
  reason?: string;
}

/**
 * Kiểm tra giới hạn 3 lượt Boss miễn phí/ngày; hết lượt miễn phí cần Vé Thiên Cung.
 */
export function consumeBossEntry(
  freeRunsUsed: number,
  ticketCount: number
): BossEntryCheckResult {
  const limit = monstersBossesData.dropRules.bossDailyFreeLimit; // 3
  if (freeRunsUsed < limit) {
    return {
      allowed: true,
      usedTicket: false,
      remainingFreeRuns: limit - (freeRunsUsed + 1),
    };
  }
  if (ticketCount >= 1) {
    return {
      allowed: true,
      usedTicket: true,
      remainingFreeRuns: 0,
    };
  }
  return {
    allowed: false,
    usedTicket: false,
    remainingFreeRuns: 0,
    reason: 'Đã hết 3 lượt đánh Boss miễn phí hôm nay và không có Vé Thiên Cung.',
  };
}
