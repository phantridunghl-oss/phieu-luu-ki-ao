// ==========================================================
// PHIÊU LƯU KÌ ẢO — Luật tính hệ số thưởng thực chiến 3 Tuyến Thần Khí
// Mọi hệ số dùng Basis Points (10000n = 100%) để kết hợp trực tiếp
// với computeDamage() bằng BigInt.
// ==========================================================

import type { StaffStance, SwordId } from '../types/game';

export interface KimCoBonusInput {
  stance: StaffStance;
  hasSwitchToBigBuff: boolean;
  inBaoThe: boolean;
  comboHit: 1 | 2 | 3;
}

/**
 * Như Ý Kim Cô Bổng:
 *  - Đại Tướng: +25% (12500 bps)
 *  - Đòn kế tiếp ngay sau khi biến sang Đại Tướng: +30% (+3000 bps)
 *  - Đòn 3 Hoành Tảo Thiên Quân: +10% (+1000 bps)
 *  - Bạo Thể (đủ 100 Chiến Ý): +15% uy lực (+1500 bps)
 */
export function computeKimCoBonusBps(input: KimCoBonusInput): bigint {
  let bps = 10000n;
  if (input.stance === 'dai_tuong') {
    bps += 2500n;
  }
  if (input.hasSwitchToBigBuff) {
    bps += 3000n;
  }
  if (input.comboHit === 3) {
    bps += 1000n;
  }
  if (input.inBaoThe) {
    bps += 1500n;
  }
  return bps;
}

/**
 * Nỏ Liên Châu — Vạn Tiễn Quy Tông:
 *  Mỗi viên Linh Tiễn thừa trước đó tăng 10% sát thương (tối đa 8 viên = +80%).
 */
export function computeNoLienChauVanTienBps(
  baseCoeffPct: number,
  arrowsConsumed: number
): bigint {
  const clampedArrows = Math.max(0, Math.min(8, Math.floor(arrowsConsumed)));
  const bonusPct = 100 + clampedArrows * 10;
  // baseCoeffPct (VD: 320 = 320%) * bonusPct / 100 -> * 100 để ra bps
  return BigInt(Math.round(baseCoeffPct * bonusPct));
}

export interface TuKiemBonusInput {
  swordId: SwordId;
  satKhiStacks: number;
  targetHpPct: number;
  isCrit: boolean;
  targetArmorShred: boolean;
}

/**
 * Tru Tiên Tứ Kiếm:
 *  - Sát Khí Tích Lũy (Tru Tiên): +3% / tầng (tối đa 10 tầng = +30%)
 *  - Phá Giáp Chỉ: mục tiêu giảm 30% giáp -> tăng +30% sát thương nhận
 *  - Chí mạng: ×1.5 mặc định; riêng Tuyệt Mệnh (Tuyệt Tiên khi địch <30% HP) -> ×2.0
 */
export function computeTuKiemBonusBps(input: TuKiemBonusInput): bigint {
  let bps = 10000n;
  const stacks = Math.max(0, Math.min(10, Math.floor(input.satKhiStacks)));
  if (input.swordId === 'tru_tien' && stacks > 0) {
    bps += BigInt(stacks * 300);
  }
  if (input.targetArmorShred) {
    bps += 3000n;
  }
  if (input.isCrit) {
    const isTuyetMenh = input.swordId === 'tuyet_tien' && input.targetHpPct < 30;
    bps = isTuyetMenh ? bps * 2n : (bps * 15n) / 10n;
  }
  return bps;
}

/**
 * Nội tại Sinh Cơ (Lục Tiên Kiếm): hồi máu theo % sát thương gây ra (tối thiểu 1n).
 */
export function computeLifesteal(damage: bigint, pct: number): bigint {
  if (damage <= 0n || pct <= 0) return 0n;
  const heal = (damage * BigInt(Math.round(pct))) / 100n;
  return heal < 1n ? 1n : heal;
}
