import { describe, expect, it } from 'vitest';
import {
  applyExpGain,
  balanceConfig,
  computeDamage,
  computeKimCoBonusBps,
  computeLifesteal,
  computeNoLienChauVanTienBps,
  computeTuKiemBonusBps,
  formatBigIntCompact,
  getExpRequiredForNextLevel,
  isBreakthroughLevel,
  MAX_LEVEL,
  triggerBreakthrough,
} from '../shared/index';

describe('progressionMath.ts — EXP, Thăng Cấp & Đột Phá Cảnh Giới', () => {
  it('xác định chính xác 13 mốc cuối đại cảnh giới để đột phá', () => {
    const expectedBreakthroughs = balanceConfig.realms
      .filter((r) => r.endLevel < MAX_LEVEL)
      .map((r) => r.endLevel);

    expect(expectedBreakthroughs).toHaveLength(13);
    for (const lv of expectedBreakthroughs) {
      expect(isBreakthroughLevel(lv)).toBe(true);
      expect(isBreakthroughLevel(lv + 1)).toBe(false);
    }
    expect(isBreakthroughLevel(9999)).toBe(false);
  });

  it('EXP cần lên cấp tăng dần và bằng 0 ở cấp 9999', () => {
    let prev = 0n;
    for (const lv of [1, 2, 13, 14, 50, 51, 1000, 5000, 9998]) {
      const req = getExpRequiredForNextLevel(lv);
      expect(req > prev).toBe(true);
      prev = req;
    }
    expect(getExpRequiredForNextLevel(9999)).toBe(0n);
  });

  it('dừng tại Luyện Khí Tầng 13 chờ Đột Phá rồi lên Trúc Cơ cấp 14 (ATK=224, HP=2688)', () => {
    // Cộng một lượng EXP lớn từ cấp 12 -> lên 13 và dừng chờ đột phá
    const req12 = getExpRequiredForNextLevel(12);
    const req13 = getExpRequiredForNextLevel(13);
    const gained = applyExpGain(12, 0n, req12 + req13 + 50n);

    expect(gained.level).toBe(13);
    expect(gained.pendingBreakthrough).toBe(true);
    expect(gained.exp).toBe(req13 + 50n);

    // Thực hiện Đột Phá
    const bt = triggerBreakthrough(gained.level, gained.exp);
    expect(bt.success).toBe(true);
    expect(bt.level).toBe(14);
    expect(bt.exp).toBe(50n);
    expect(bt.newRealm.realmName).toBe('Trúc Cơ');
    expect(bt.newRealm.subRealmName).toBe('Sơ kỳ');
    expect(bt.stats.atk).toBe('224');
    expect(bt.stats.hp).toBe('2688');
  });

  it('định dạng số lớn BigInt gọn đẹp', () => {
    expect(formatBigIntCompact(125829n)).toBe('125.829');
    expect(formatBigIntCompact(4831836n)).toBe('4,83 Triệu');
    expect(formatBigIntCompact(30220123394539520n)).toBe('30,22 Triệu Tỷ');
  });
});

describe('skillRules.ts — Luật tính hệ số 3 Tuyến Vũ Khí', () => {
  it('tính đúng thưởng Đại Tướng + đổi dạng + combo 3 + Bạo Thể của Kim Cô Bổng', () => {
    const bps = computeKimCoBonusBps({
      stance: 'dai_tuong',
      hasSwitchToBigBuff: true,
      inBaoThe: true,
      comboHit: 3,
    });
    // 10000 + 2500 + 3000 + 1000 + 1500 = 18000 (180%)
    expect(bps).toBe(18000n);
  });

  it('tính đúng Vạn Tiễn Quy Tông (+10% mỗi Linh Tiễn thừa, tối đa 8 viên)', () => {
    const bps8 = computeNoLienChauVanTienBps(320, 8);
    // 320% * 1.8 = 576% -> 57600 bps
    expect(bps8).toBe(57600n);
  });

  it('tính đúng Sát Khí, Phá Giáp, Tuyệt Mệnh & Tuyệt Tiên Diệt Thế bỏ qua 1 bậc áp chế', () => {
    const truTienBps = computeTuKiemBonusBps({
      swordId: 'tru_tien',
      satKhiStacks: 10,
      targetHpPct: 80,
      isCrit: false,
      targetArmorShred: true,
    });
    // 10000 + 3000 (10 stacks) + 3000 (armor shred) = 16000
    expect(truTienBps).toBe(16000n);

    const tuyetMenhCritBps = computeTuKiemBonusBps({
      swordId: 'tuyet_tien',
      satKhiStacks: 0,
      targetHpPct: 20,
      isCrit: true,
      targetArmorShred: false,
    });
    // Tuyệt Mệnh < 30% HP -> x2 crit = 20000 bps
    expect(tuyetMenhCritBps).toBe(20000n);

    // Tuyệt Tiên Diệt Thế cấp 10 đánh cấp 14 (Luyện Khí vs Trúc Cơ, chênh -1 -> hiệu lực 0)
    const normalUnderdog = computeDamage({
      attackerLevel: 10,
      targetLevel: 14,
      skillCoeffBps: 42000n,
      ignoreOneSuppression: false,
    });
    const dietTheUnderdog = computeDamage({
      attackerLevel: 10,
      targetLevel: 14,
      skillCoeffBps: 42000n,
      ignoreOneSuppression: true,
    });
    expect(dietTheUnderdog.effectiveRealmDiff).toBe(0);
    expect(BigInt(dietTheUnderdog.damagePerHit)).toBe(BigInt(normalUnderdog.damagePerHit) * 4n);

    expect(computeLifesteal(1000n, 5)).toBe(50n);
  });
});
