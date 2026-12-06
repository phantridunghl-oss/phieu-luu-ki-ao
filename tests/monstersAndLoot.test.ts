import { describe, expect, it } from 'vitest';
import {
  consumeBossEntry,
  evaluateDefenseModifier,
  getMonsterDef,
  monstersBossesConfig,
  rollMonsterDrops,
} from '../shared/index';

describe('lootTable.ts — Quái vật, Khắc chế, Tỉ lệ rơi & Giới hạn Boss', () => {
  it('có đủ 6 quái/tinh anh và 3 Boss tuyến Như Ý Kim Cô Bổng cùng dữ liệu Nỏ & Tứ Kiếm', () => {
    const kimCoMobs = monstersBossesConfig.monstersAndBosses.filter(
      (m) => m.line === 'nhu_y_kim_co_bong'
    );
    expect(kimCoMobs).toHaveLength(9); // 3 thường + 3 tinh anh + 3 boss
    expect(getMonsterDef('dong_hai_long_vuong')?.tier).toBe('boss');
    expect(getMonsterDef('hac_phong_dai_vuong')?.phases).toHaveLength(2);
  });

  it('evaluateDefenseModifier xử lý đúng giáp dày, mai cua, ẩn cát & phản công bay', () => {
    // Hắc Hùng Tinh: chưa choáng -50%, đã choáng +25%
    const bearArmor = evaluateDefenseModifier({
      monsterId: 'hac_hung_tinh',
      isStunned: false,
      isBurrowed: false,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'hoanh_tao_thien_quan',
      stance: 'tieu_tuong',
    });
    expect(bearArmor.multiplierBps).toBe(5000n);
    expect(bearArmor.countered).toBe(false);

    const bearStunned = evaluateDefenseModifier({
      monsterId: 'hac_hung_tinh',
      isStunned: true,
      isBurrowed: false,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'dinh_hai_than_cham',
      stance: 'tieu_tuong',
    });
    expect(bearStunned.multiplierBps).toBe(12500n);
    expect(bearStunned.countered).toBe(true);

    // Hà Binh Giải Tướng: chính diện chặn 70%, 72 Biến hoặc sau lưng +25%
    const crabFront = evaluateDefenseModifier({
      monsterId: 'ha_binh_giai_tuong',
      isStunned: false,
      isBurrowed: false,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'hoanh_tao_thien_quan',
      stance: 'tieu_tuong',
    });
    expect(crabFront.multiplierBps).toBe(3000n);

    const crabClone = evaluateDefenseModifier({
      monsterId: 'ha_binh_giai_tuong',
      isStunned: false,
      isBurrowed: false,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'that_thap_nhi_bien',
      stance: 'tieu_tuong',
    });
    expect(crabClone.multiplierBps).toBe(12500n);
    expect(crabClone.countered).toBe(true);

    // Sa Yêu Thủy Quái: ẩn cát dùng Cân Đẩu Vân Phi Kích phá ẩn
    const sandCounter = evaluateDefenseModifier({
      monsterId: 'sa_yeu_thuy_quai',
      isStunned: false,
      isBurrowed: true,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'can_dau_van_phi_kich',
      stance: 'tieu_tuong',
    });
    expect(sandCounter.breakBurrow).toBe(true);
    expect(sandCounter.multiplierBps).toBe(14000n);

    // Kim Sí Đại Bàng: đáp xuống gặp Đại Tướng phản công
    const eagleCounter = evaluateDefenseModifier({
      monsterId: 'kim_si_dai_bang',
      isStunned: false,
      isBurrowed: false,
      isAirborne: false,
      hitFromBehind: false,
      skillId: 'hoanh_tao_thien_quan',
      stance: 'dai_tuong',
    });
    expect(eagleCounter.multiplierBps).toBe(13500n);
    expect(eagleCounter.countered).toBe(true);
  });

  it('Boss luôn rơi nguyên liệu chính & thưởng +10% khi khắc chế không trúng đòn', () => {
    const normalBossDrop = rollMonsterDrops('dong_hai_long_vuong', {
      counteredNoHit: false,
      rng: () => 0.0,
    });
    expect(normalBossDrop.items.some((i) => i.itemId === 'long_cung_thiet')).toBe(true);
    expect(normalBossDrop.items.some((i) => i.itemId === 'dinh_hai_than_thiet')).toBe(true);
    expect(normalBossDrop.noHitBonusApplied).toBe(false);

    const bonusBossDrop = rollMonsterDrops('dong_hai_long_vuong', {
      counteredNoHit: true,
      rng: () => 0.0,
    });
    expect(bonusBossDrop.noHitBonusApplied).toBe(true);
    expect(bonusBossDrop.gold > normalBossDrop.gold).toBe(true);
    expect(bonusBossDrop.items[0].quantity).toBeGreaterThan(normalBossDrop.items[0].quantity);
  });

  it('kiểm soát đúng giới hạn 3 lượt Boss miễn phí/ngày và Vé Thiên Cung', () => {
    const r1 = consumeBossEntry(0, 0);
    expect(r1.allowed).toBe(true);
    expect(r1.usedTicket).toBe(false);
    expect(r1.remainingFreeRuns).toBe(2);

    const r4WithTicket = consumeBossEntry(3, 1);
    expect(r4WithTicket.allowed).toBe(true);
    expect(r4WithTicket.usedTicket).toBe(true);

    const r4NoTicket = consumeBossEntry(3, 0);
    expect(r4NoTicket.allowed).toBe(false);
  });
});
