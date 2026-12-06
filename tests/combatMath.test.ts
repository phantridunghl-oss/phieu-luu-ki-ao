import { describe, expect, it } from 'vitest';
import levelsData from '../shared/balance/levels_9999.json';
import simulationCases from '../shared/balance/simulation_cases.json';
import {
  clampLevel,
  computeBaseStats,
  computeDamage,
  getRealmByLevel,
  MAX_LEVEL,
} from '../shared/balance/combatMath';

describe('combatMath.ts — Đối chiếu 100% Excel 9.999 cấp & BigInt', () => {
  it('khớp toàn bộ 9.999 cấp độ với levels_9999.json', () => {
    expect(levelsData.levels).toHaveLength(MAX_LEVEL);
    const mismatches: string[] = [];
    for (let i = 0; i < levelsData.levels.length; i++) {
      const row = levelsData.levels[i];
      const stats = computeBaseStats(row.level);
      if (
        stats.level !== row.level ||
        stats.realm.realmIndex !== row.realmIndex ||
        stats.realm.realmName !== row.realmName ||
        stats.realm.subRealmIndex !== row.subRealmIndex ||
        stats.realm.subRealmName !== row.subRealmName ||
        stats.atk !== row.atk ||
        stats.hp !== row.hp
      ) {
        mismatches.push(`lv=${row.level}`);
      }
    }
    expect(mismatches).toEqual([]);
  }, 20000);

  it('khớp toàn bộ các ca mô phỏng Excel & biên BigInt vượt MAX_SAFE_INTEGER', () => {
    for (const c of simulationCases.cases) {
      const res = computeDamage({
        attackerLevel: c.attackerLevel,
        targetLevel: c.targetLevel,
        skillCoeffBps: c.skillCoeffBps,
        ignoreOneSuppression: c.ignoreOneSuppression,
      });
      expect(res.attackerRealm.realmIndex).toBe(c.expected.attackerRealmIndex);
      expect(res.targetRealm.realmIndex).toBe(c.expected.targetRealmIndex);
      expect(res.rawRealmDiff).toBe(c.expected.rawRealmDiff);
      expect(res.effectiveRealmDiff).toBe(c.expected.effectiveRealmDiff);
      expect(res.attackerAtk).toBe(c.expected.attackerAtk);
      expect(res.targetHp).toBe(c.expected.targetHp);
      expect(res.damagePerHit).toBe(c.expected.damagePerHit);
      expect(res.hitsToKill).toBe(c.expected.hitsToKill);
      expect(res.rating).toBe(c.expected.rating);
    }
  });

  it('giới hạn cấp độ an toàn 1..9999', () => {
    expect(clampLevel(0)).toBe(1);
    expect(clampLevel(-50)).toBe(1);
    expect(clampLevel(15000)).toBe(9999);
    expect(getRealmByLevel(9999).realmName).toBe('Đạo Tổ');
    expect(getRealmByLevel(9999).subRealmName).toBe('Đỉnh phong');
  });
});
