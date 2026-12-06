// ==========================================================
// PHIÊU LƯU KÌ ẢO — Toán học EXP & Đột Phá Cảnh Giới (BigInt)
// Đề xuất cân bằng tách biệt khỏi công thức Công/Máu Excel:
//   EXP(L -> L+1) = floor(100 * L^1.5) * 5^(r-1) / 4^(r-1)
// Tại các cấp cuối mỗi đại cảnh giới (13, 50, 120, ..., 8500),
// nhân vật dừng lại chờ Đột Phá Cảnh Giới.
// ==========================================================

import {
  clampLevel,
  computeBaseStats,
  getRealmByLevel,
  MAX_LEVEL,
  REALMS,
} from './combatMath';
import type { BaseStats, RealmInfo } from '../types/game';

const BREAKTHROUGH_LEVELS = new Set<number>(
  REALMS.filter((r) => r.endLevel < MAX_LEVEL).map((r) => r.endLevel)
);

/**
 * Trả về true nếu cấp độ hiện tại là mốc cuối đại cảnh giới (cần đột phá để lên cấp kế).
 */
export function isBreakthroughLevel(level: number): boolean {
  return BREAKTHROUGH_LEVELS.has(Math.floor(level));
}

/**
 * EXP cần để lên từ `level` -> `level + 1`. Trả về 0n ở cấp tối đa 9.999.
 */
export function getExpRequiredForNextLevel(rawLevel: number): bigint {
  const level = clampLevel(rawLevel);
  if (level >= MAX_LEVEL) return 0n;
  const realm = getRealmByLevel(level);
  const expPow = BigInt(realm.realmIndex - 1);
  const basePoly = BigInt(Math.floor(100 * Math.pow(level, 1.5)));
  const num = basePoly * 5n ** expPow;
  const den = 4n ** expPow;
  const q = num / den;
  return q < 100n ? 100n : q;
}

export interface ExpGainResult {
  startLevel: number;
  level: number;
  exp: bigint;
  expRequired: bigint;
  levelsGained: number;
  pendingBreakthrough: boolean;
  realm: RealmInfo;
  stats: BaseStats;
}

/**
 * Cộng EXP cho nhân vật. Tự động tăng cấp khi đủ EXP; nếu chạm mốc đột phá
 * đại cảnh giới (VD: 13 -> 14) và đủ EXP thì dừng lại và bật `pendingBreakthrough = true`.
 */
export function applyExpGain(
  rawLevel: number,
  currentExp: bigint,
  gain: bigint
): ExpGainResult {
  const startLevel = clampLevel(rawLevel);
  let level = startLevel;
  let exp = currentExp < 0n ? 0n : currentExp;
  if (gain > 0n) {
    exp += gain;
  }

  let pendingBreakthrough = false;

  while (level < MAX_LEVEL) {
    const req = getExpRequiredForNextLevel(level);
    if (exp < req) {
      break;
    }
    if (isBreakthroughLevel(level)) {
      pendingBreakthrough = true;
      break;
    }
    exp -= req;
    level += 1;
  }

  if (level >= MAX_LEVEL) {
    level = MAX_LEVEL;
    exp = 0n;
    pendingBreakthrough = false;
  }

  const stats = computeBaseStats(level);
  return {
    startLevel,
    level,
    exp,
    expRequired: getExpRequiredForNextLevel(level),
    levelsGained: level - startLevel,
    pendingBreakthrough,
    realm: stats.realm,
    stats,
  };
}

export interface BreakthroughResult {
  success: boolean;
  reason?: string;
  level: number;
  exp: bigint;
  expRequired: bigint;
  newRealm: RealmInfo;
  stats: BaseStats;
}

/**
 * Thực hiện Đột Phá Cảnh Giới từ cấp cuối đại cảnh giới (VD: 13 -> 14).
 */
export function triggerBreakthrough(
  rawLevel: number,
  currentExp: bigint
): BreakthroughResult {
  const level = clampLevel(rawLevel);
  const exp = currentExp < 0n ? 0n : currentExp;

  if (level >= MAX_LEVEL) {
    const stats = computeBaseStats(MAX_LEVEL);
    return {
      success: false,
      reason: 'Đã đạt cảnh giới Đạo Tổ Đỉnh Phong (cấp tối đa 9.999).',
      level: MAX_LEVEL,
      exp: 0n,
      expRequired: 0n,
      newRealm: stats.realm,
      stats,
    };
  }

  if (!isBreakthroughLevel(level)) {
    const stats = computeBaseStats(level);
    return {
      success: false,
      reason: 'Chưa chạm mốc cuối đại cảnh giới để đột phá.',
      level,
      exp,
      expRequired: getExpRequiredForNextLevel(level),
      newRealm: stats.realm,
      stats,
    };
  }

  const req = getExpRequiredForNextLevel(level);
  if (exp < req) {
    const stats = computeBaseStats(level);
    return {
      success: false,
      reason: 'Linh khí tích lũy (EXP) chưa đủ để đột phá.',
      level,
      exp,
      expRequired: req,
      newRealm: stats.realm,
      stats,
    };
  }

  // Đột phá thành công: trừ EXP của mốc đột phá, tăng 1 cấp sang đại cảnh giới kế tiếp
  const afterExp = exp - req;
  const nextResult = applyExpGain(level + 1, afterExp, 0n);

  return {
    success: true,
    level: nextResult.level,
    exp: nextResult.exp,
    expRequired: nextResult.expRequired,
    newRealm: nextResult.realm,
    stats: nextResult.stats,
  };
}

/**
 * EXP thưởng khi tiêu diệt quái/tinh anh/Boss, tự co giãn theo `getExpRequiredForNextLevel`
 * để quái cấp cao (Lv.251 -> 9.999) vẫn lên cấp đều bằng BigInt.
 */
export function getMonsterExpReward(
  monsterLevel: number,
  tier: 'normal' | 'elite' | 'boss'
): bigint {
  const lv = clampLevel(monsterLevel);
  const req = getExpRequiredForNextLevel(lv);
  const pct = tier === 'boss' ? 85n : tier === 'elite' ? 24n : 12n;
  const scaled = (req * pct) / 100n;
  const minFloor = BigInt(lv * (tier === 'boss' ? 180 : tier === 'elite' ? 95 : 50));
  return scaled > minFloor ? scaled : minFloor;
}

/**
 * Định dạng BigInt gọn đẹp cho UI di động (VD: 125.829 | 4,83 Triệu | 30,22 Triệu Tỷ).
 */
export function formatBigIntCompact(value: string | bigint): string {
  const v = typeof value === 'bigint' ? value : BigInt(value);
  const abs = v < 0n ? -v : v;
  const sign = v < 0n ? '-' : '';

  if (abs < 1_000_000n) {
    return sign + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  const units: Array<{ threshold: bigint; suffix: string }> = [
    { threshold: 1_000_000_000_000_000n, suffix: ' Triệu Tỷ' },
    { threshold: 1_000_000_000_000n, suffix: ' Nghìn Tỷ' },
    { threshold: 1_000_000_000n, suffix: ' Tỷ' },
    { threshold: 1_000_000n, suffix: ' Triệu' },
  ];

  for (const u of units) {
    if (abs >= u.threshold) {
      const scaled = (abs * 100n) / u.threshold;
      const whole = scaled / 100n;
      const dec = (scaled % 100n).toString().padStart(2, '0');
      return `${sign}${whole.toString()},${dec}${u.suffix}`;
    }
  }
  return sign + abs.toString();
}
