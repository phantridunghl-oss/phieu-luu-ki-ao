import { describe, expect, it } from 'vitest';
import {
  computeEquipmentBonuses,
  convertFragments,
  createDefaultEquipment,
  getWeaponTierVisual,
  upgradeEquipmentLevel,
  upgradeEquipmentStar,
} from '../shared/index';

describe('forgeSystem.ts — Trang bị, Giáp Tề Thiên, 5 Cấp 5 Sao & Phúc Duyên', () => {
  it('tính đúng chỉ số cơ bản vũ khí/giáp và hiệu ứng bộ theo cấp & sao', () => {
    const eq = createDefaultEquipment('nhu_y_kim_co_bong');
    const lv1 = computeEquipmentBonuses(eq);
    expect(lv1.bonusAtk).toBe(100);
    expect(lv1.bonusDef).toBe(80);
    expect(lv1.bonusHp).toBe(1000);
    expect(lv1.set2Unlocked).toBe(false);
    expect(lv1.set4Unlocked).toBe(false);

    // Nâng đủ 5 sao ở cấp 1 -> +20%
    eq.weapon.stars = 5;
    eq.helmet.stars = 5;
    eq.armor.stars = 5;
    eq.bracers.stars = 5;
    eq.boots.stars = 5;
    const lv1Star5 = computeEquipmentBonuses(eq);
    expect(lv1Star5.bonusAtk).toBe(120);
    expect(lv1Star5.bonusDef).toBe(96);
    expect(lv1Star5.bonusHp).toBe(1200);

    // Nâng cấp 5 (0 sao) cả bộ -> 750 ATK / 650 DEF / 7500 HP + mở bộ 2, bộ 4, cường hóa +20%
    for (const k of Object.keys(eq) as Array<keyof typeof eq>) {
      eq[k].upgradeLevel = 5;
      eq[k].stars = 0;
    }
    const lv5 = computeEquipmentBonuses(eq);
    expect(lv5.bonusAtk).toBe(750);
    expect(lv5.bonusDef).toBe(650);
    expect(lv5.bonusHp).toBe(7500);
    expect(lv5.set2Unlocked).toBe(true);
    expect(lv5.set4Unlocked).toBe(true);
    expect(lv5.lv5Empowered).toBe(true);
    expect(lv5.baoTheExtraSec).toBe(2);
    expect(lv5.stanceShieldHpPct).toBe(12); // 10% * 1.2
  });

  it('nâng sao tuần tự 0 -> 5 sao và từ chối nếu thiếu nguyên liệu', () => {
    const eq = createDefaultEquipment('nhu_y_kim_co_bong');
    const failRes = upgradeEquipmentStar({
      item: eq.weapon,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: { linh_thiet: 1 },
      gold: '10000',
    });
    expect(failRes.success).toBe(false);
    expect(failRes.outcome).toBe('rejected');

    let item = eq.weapon;
    let mats: Record<string, number> = { linh_thiet: 100 };
    let gold = '50000';
    for (let s = 0; s < 5; s++) {
      const okRes = upgradeEquipmentStar({
        item,
        weaponLine: 'nhu_y_kim_co_bong',
        materials: mats,
        gold,
      });
      expect(okRes.success).toBe(true);
      item = okRes.item;
      mats = okRes.materials;
      gold = okRes.gold;
    }
    expect(item.stars).toBe(5);
  });

  it('bắt buộc đủ 5 sao mới cho lên cấp; thất bại không tụt cấp, mất 50% nguyên liệu và tích 100 Phúc Duyên', () => {
    const eq = createDefaultEquipment('nhu_y_kim_co_bong');
    const notEnoughStars = upgradeEquipmentLevel({
      item: eq.weapon,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: { linh_thiet: 50, hoa_tinh: 20 },
      gold: '50000',
    });
    expect(notEnoughStars.success).toBe(false);
    expect(notEnoughStars.outcome).toBe('rejected');

    // Đủ 5 sao lên cấp 1 -> 2 (100% thành công)
    eq.weapon.stars = 5;
    const up1to2 = upgradeEquipmentLevel({
      item: eq.weapon,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: { linh_thiet: 20, hoa_tinh: 5 },
      gold: '5000',
    });
    expect(up1to2.success).toBe(true);
    expect(up1to2.item.upgradeLevel).toBe(2);
    expect(up1to2.item.stars).toBe(0);
    expect(up1to2.materials.linh_thiet).toBe(0);
    expect(up1to2.gold).toBe('0');

    // Cấp 2 -> 3 thất bại với rng=0.99: giữ cấp 2, 5 sao, mất 50% nguyên liệu, +25 Phúc Duyên
    const lv2Item = { ...up1to2.item, stars: 5, pityLuck: 75 };
    const fail2to3 = upgradeEquipmentLevel({
      item: lv2Item,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: { huyen_thiet: 40, hoa_tinh: 15, tu_kim_sa: 3 },
      gold: '20000',
      rng: () => 0.99,
    });
    expect(fail2to3.success).toBe(false);
    expect(fail2to3.outcome).toBe('failed_pity');
    expect(fail2to3.item.upgradeLevel).toBe(2);
    expect(fail2to3.item.stars).toBe(5);
    expect(fail2to3.item.pityLuck).toBe(100);
    expect(fail2to3.materials.huyen_thiet).toBe(20); // mất 50% của 40

    // Phúc Duyên = 100 -> dù rng=0.99 vẫn chắc chắn thành công!
    const guaranteed = upgradeEquipmentLevel({
      item: fail2to3.item,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: { huyen_thiet: 40, hoa_tinh: 15, tu_kim_sa: 3 },
      gold: '20000',
      rng: () => 0.99,
    });
    expect(guaranteed.success).toBe(true);
    expect(guaranteed.item.upgradeLevel).toBe(3);
    expect(guaranteed.item.pityLuck).toBe(0);
  });

  it('quy đổi chính xác 10 mảnh hiếm = 1 nguyên liệu hoàn chỉnh & ngoại hình theo cấp', () => {
    const conv = convertFragments({
      fragmentId: 'manh_dinh_hai_than_thiet',
      materials: { manh_dinh_hai_than_thiet: 25 },
    });
    expect(conv.success).toBe(true);
    expect(conv.convertedCount).toBe(2);
    expect(conv.materials.manh_dinh_hai_than_thiet).toBe(5);
    expect(conv.materials.dinh_hai_than_thiet).toBe(2);

    const rejected = convertFragments({
      fragmentId: 'manh_phuong_vu',
      materials: { manh_phuong_vu: 9 },
    });
    expect(rejected.success).toBe(false);
    expect(rejected.materials.manh_phuong_vu).toBe(9);

    expect(getWeaponTierVisual('nhu_y_kim_co_bong', 5).tierName).toBe('Như Ý Kim Cô');
    expect(getWeaponTierVisual('no_lien_chau', 5).tierName).toBe('Thần Nỏ Cao Lỗ');
  });
});
