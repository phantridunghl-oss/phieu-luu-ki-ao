// ==========================================================
// PHIÊU LƯU KÌ ẢO — BigInt Authoritative Combat & Realm Math
// Khớp 100% với công thức trong Cap_va_chi_so_9999lv.xlsx:
//   - Công = ROUND(10 * Cấp * (8/5)^(STT đại cảnh giới - 1), 0)
//   - Máu = Công * 12
//   - Sát thương = MAX(1, ROUND(Công * HệSố * 4^(diff) * 0.85^(subDiff nếu cùng đại cảnh giới), 0))
// Sử dụng phép chia nguyên BigInt (half-away-from-zero) để tuyệt đối
// không bị sai số dấu phẩy động ở cấp độ cao (tới 9.999).
// ==========================================================

import balanceConfig from './balance_config.json';
import type {
  BaseStats,
  CombatRating,
  DamageCalculationInput,
  DamageCalculationResult,
  RealmDefinition,
  RealmInfo,
} from '../types/game';

export const MAX_LEVEL = balanceConfig.maxLevel; // 9999
export const REALMS: RealmDefinition[] = balanceConfig.realms as RealmDefinition[];

const BASE_ATK_PER_LEVEL = BigInt(balanceConfig.formulas.baseAtkPerLevel); // 10n
const ATK_MULT_NUM = BigInt(balanceConfig.formulas.realmAtkMultiplier.num); // 8n
const ATK_MULT_DEN = BigInt(balanceConfig.formulas.realmAtkMultiplier.den); // 5n
const HP_PER_ATK = BigInt(balanceConfig.formulas.hpPerAtk); // 12n
const SUB_FACTOR_NUM = BigInt(balanceConfig.formulas.subRealmFactor.num); // 17n
const SUB_FACTOR_DEN = BigInt(balanceConfig.formulas.subRealmFactor.den); // 20n
const SUPPRESSION_BASE = BigInt(balanceConfig.formulas.majorRealmSuppressionBase); // 4n
const MIN_DAMAGE = BigInt(balanceConfig.formulas.minDamage); // 1n

/**
 * Làm tròn số hữu tỉ không âm (num / den) theo chuẩn Excel ROUND(..., 0) (half-away-from-zero).
 */
export function roundDivHalfUp(num: bigint, den: bigint): bigint {
  if (den <= 0n) {
    throw new Error('Denominator must be positive');
  }
  if (num < 0n) {
    return -roundDivHalfUp(-num, den);
  }
  const q = num / den;
  const r = num % den;
  return r * 2n >= den ? q + 1n : q;
}

/**
 * Chia làm tròn lên (tương đương Excel ROUNDUP(num / den, 0)) cho số dương.
 */
export function ceilDiv(num: bigint, den: bigint): bigint {
  if (den <= 0n) {
    throw new Error('Denominator must be positive');
  }
  if (num <= 0n) {
    return 0n;
  }
  return (num + den - 1n) / den;
}

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  const floored = Math.floor(level);
  if (floored < 1) return 1;
  if (floored > MAX_LEVEL) return MAX_LEVEL;
  return floored;
}

/**
 * Tra đại cảnh giới và tiểu cảnh giới (1-4) tự động theo cấp độ 1..9999.
 * Khớp công thức Excel:
 *   B = MATCH(level, startLevels, 1)
 *   D = INT((level - start) / (end - start + 1) * 4) + 1
 */
export function getRealmByLevel(rawLevel: number): RealmInfo {
  const level = clampLevel(rawLevel);
  let matched = REALMS[0];
  for (let i = 0; i < REALMS.length; i++) {
    const r = REALMS[i];
    if (level >= r.startLevel && level <= r.endLevel) {
      matched = r;
      break;
    }
  }

  const span = matched.endLevel - matched.startLevel + 1;
  const offset = level - matched.startLevel;
  const subIndexRaw = Math.floor((offset / span) * 4) + 1;
  const subRealmIndex = Math.min(4, Math.max(1, subIndexRaw));

  let subRealmName: string;
  if (matched.index === 1) {
    subRealmName = `${balanceConfig.subRealmNames.luyenKhiPrefix}${level}`;
  } else if (matched.index >= 10) {
    subRealmName = balanceConfig.subRealmNames.tienGioi[subRealmIndex - 1];
  } else {
    subRealmName = balanceConfig.subRealmNames.haGioi[subRealmIndex - 1];
  }

  return {
    level,
    realmIndex: matched.index,
    realmName: matched.name,
    subRealmIndex,
    subRealmName,
    world: matched.world,
  };
}

/**
 * Tính Công và Máu cơ bản bằng BigInt chính xác tuyệt đối.
 */
export function computeBaseStatsBigInt(rawLevel: number): {
  level: number;
  realm: RealmInfo;
  atk: bigint;
  hp: bigint;
} {
  const realm = getRealmByLevel(rawLevel);
  const exp = realm.realmIndex - 1;
  const num = BASE_ATK_PER_LEVEL * BigInt(realm.level) * ATK_MULT_NUM ** BigInt(exp);
  const den = ATK_MULT_DEN ** BigInt(exp);
  const atk = roundDivHalfUp(num, den);
  const hp = atk * HP_PER_ATK;
  return { level: realm.level, realm, atk, hp };
}

export function computeBaseStats(rawLevel: number): BaseStats {
  const res = computeBaseStatsBigInt(rawLevel);
  return {
    level: res.level,
    realm: res.realm,
    atk: res.atk.toString(),
    hp: res.hp.toString(),
  };
}

export function classifyCombatHits(hits: bigint): CombatRating {
  if (hits <= 5n) return 'Hạ rất nhanh';
  if (hits <= 50n) return 'Cân bằng';
  if (hits <= 500n) return 'Khó khăn';
  return 'Gần như không thể';
}

/**
 * Tính sát thương mỗi đòn theo công thức chuẩn Excel:
 *   effectiveDiff = (ignoreOneSuppression && rawDiff < 0) ? rawDiff + 1 : rawDiff
 *   majorMult = 4 ^ effectiveDiff
 *   subMult = (rA === rT) ? (17/20) ^ (subT - subA) : 1
 *   dmg = MAX(1, ROUND(ATK * (skillCoeffBps / 10000) * (bonusMultiplierBps / 10000) * majorMult * subMult, 0))
 */
export function computeDamage(input: DamageCalculationInput): DamageCalculationResult {
  const attacker = computeBaseStatsBigInt(input.attackerLevel);
  const target = computeBaseStatsBigInt(input.targetLevel);

  const rawRealmDiff = attacker.realm.realmIndex - target.realm.realmIndex;
  const effectiveRealmDiff =
    input.ignoreOneSuppression && rawRealmDiff < 0
      ? rawRealmDiff + 1
      : rawRealmDiff;

  const skillBps = BigInt(
    typeof input.skillCoeffBps === 'bigint'
      ? input.skillCoeffBps
      : Math.round(input.skillCoeffBps)
  );
  const bonusBps =
    input.bonusMultiplierBps !== undefined
      ? BigInt(
          typeof input.bonusMultiplierBps === 'bigint'
            ? input.bonusMultiplierBps
            : Math.round(input.bonusMultiplierBps)
        )
      : 10000n;

  let num = attacker.atk * skillBps * bonusBps;
  let den = 10000n * 10000n;

  if (effectiveRealmDiff >= 0) {
    num *= SUPPRESSION_BASE ** BigInt(effectiveRealmDiff);
  } else {
    den *= SUPPRESSION_BASE ** BigInt(-effectiveRealmDiff);
  }

  // Excel sheet Mô phỏng & Cấu hình B7: chỉ áp dụng khi cùng đại cảnh giới
  if (attacker.realm.realmIndex === target.realm.realmIndex) {
    const subPower = target.realm.subRealmIndex - attacker.realm.subRealmIndex;
    if (subPower > 0) {
      num *= SUB_FACTOR_NUM ** BigInt(subPower);
      den *= SUB_FACTOR_DEN ** BigInt(subPower);
    } else if (subPower < 0) {
      num *= SUB_FACTOR_DEN ** BigInt(-subPower);
      den *= SUB_FACTOR_NUM ** BigInt(-subPower);
    }
  }

  const rounded = roundDivHalfUp(num, den);
  const damagePerHit = rounded < MIN_DAMAGE ? MIN_DAMAGE : rounded;
  const hitsToKill = ceilDiv(target.hp, damagePerHit);

  return {
    attackerAtk: attacker.atk.toString(),
    targetHp: target.hp.toString(),
    attackerRealm: attacker.realm,
    targetRealm: target.realm,
    rawRealmDiff,
    effectiveRealmDiff,
    damagePerHit: damagePerHit.toString(),
    hitsToKill: hitsToKill.toString(),
    rating: classifyCombatHits(hitsToKill),
  };
}
