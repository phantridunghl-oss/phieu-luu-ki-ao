import { describe, expect, it } from 'vitest';
import {
  computeBaseStats,
  computeEquipmentBonuses,
  createDefaultEquipment,
} from '../shared/index';
import {
  InMemoryCharacterRepository,
  MAX_CHARACTERS_PER_ACCOUNT,
} from '../server/src/services/CharacterRepository';

describe('CharacterRepository & Account Persistence (Stage 7)', () => {
  it('cho phép tạo tối đa 3 nhân vật mỗi tài khoản và chặn trùng tên không phân biệt hoa thường', async () => {
    const repo = new InMemoryCharacterRepository();
    const userA = 'user-a-uuid';

    const c1 = await repo.createCharacter({
      userId: userA,
      email: 'a@example.com',
      name: 'Tôn Ngộ Không',
      weaponLine: 'nhu_y_kim_co_bong',
    });
    expect(c1.level).toBe(1);
    expect(c1.currentMapId).toBe('thien_cung');
    expect(repo.transactionLogs).toHaveLength(1);
    expect(repo.transactionLogs[0].reason).toBe('character_create');

    await repo.createCharacter({
      userId: userA,
      email: 'a@example.com',
      name: 'Cao Lỗ Thần Nỏ',
      weaponLine: 'no_lien_chau',
    });
    await repo.createCharacter({
      userId: userA,
      email: 'a@example.com',
      name: 'Thông Thiên Kiếm',
      weaponLine: 'tru_tien_tu_kiem',
    });

    const listA = await repo.listByUser(userA);
    expect(listA).toHaveLength(MAX_CHARACTERS_PER_ACCOUNT);

    await expect(
      repo.createCharacter({
        userId: userA,
        email: 'a@example.com',
        name: 'Nhân Vật Thứ Tư',
        weaponLine: 'nhu_y_kim_co_bong',
      })
    ).rejects.toThrow(/tối đa 3/i);

    await expect(
      repo.createCharacter({
        userId: 'user-b-uuid',
        email: 'b@example.com',
        name: '  tôn ngộ không ',
        weaponLine: 'nhu_y_kim_co_bong',
      })
    ).rejects.toThrow(/đã có đạo hữu/i);
  });

  it('bảo vệ quyền sở hữu tài khoản: từ chối đọc/ghi chéo giữa 2 tài khoản', async () => {
    const repo = new InMemoryCharacterRepository();
    const charA = await repo.createCharacter({
      userId: 'owner-1',
      email: 'owner1@example.com',
      name: 'Huyền Trang',
      weaponLine: 'nhu_y_kim_co_bong',
    });

    const deniedRead = await repo.getByIdForUser(charA.id, 'intruder-2');
    expect(deniedRead).toBeNull();

    await expect(
      repo.saveForUser({
        characterId: charA.id,
        userId: 'intruder-2',
        reason: 'hack_attempt',
        level: 9999,
        exp: '9999999',
        currentHp: '9999999',
        weaponLine: 'nhu_y_kim_co_bong',
        stance: 'dai_tuong',
        activeSword: 'tru_tien',
        currentMapId: 'kim_si_linh',
        posX: 500,
        posY: 500,
        gold: '999999999',
        materials: {},
        equipment: charA.equipment,
        bossRunsUsedToday: 0,
        bossDefeats: {},
        visitedMaps: ['thien_cung'],
      })
    ).rejects.toThrow(/không có quyền/i);
  });

  it('tính lại chỉ số chuẩn từ server (Excel BigInt + trang bị), chống sửa chỉ số client & khôi phục đa thiết bị', async () => {
    const repo = new InMemoryCharacterRepository();
    const created = await repo.createCharacter({
      userId: 'user-cloud-1',
      email: 'cloud@example.com',
      name: 'Thanh Vân Tử',
      weaponLine: 'tru_tien_tu_kiem',
    });

    const upgradedEq = createDefaultEquipment('tru_tien_tu_kiem');
    upgradedEq.weapon.upgradeLevel = 3;
    upgradedEq.weapon.stars = 4;
    upgradedEq.armor.upgradeLevel = 2;
    upgradedEq.armor.stars = 5;

    const lv14Stats = computeBaseStats(14);
    const eqBonus = computeEquipmentBonuses(upgradedEq);
    const expectedMaxHp = (BigInt(lv14Stats.hp) + BigInt(eqBonus.bonusHp)).toString();

    expect(lv14Stats.atk).toBe('224');
    expect(lv14Stats.hp).toBe('2688');

    const saved = await repo.saveForUser({
      characterId: created.id,
      userId: 'user-cloud-1',
      reason: 'forge_upgrade',
      level: 14,
      exp: '1250',
      // Client cố tình truyền HP vượt ngưỡng -> server tự kẹp về maxHp
      currentHp: '9999999999999',
      weaponLine: 'tru_tien_tu_kiem',
      stance: 'tieu_tuong',
      activeSword: 'tuyet_tien',
      currentMapId: 'hoa_diem_son',
      posX: 812,
      posY: 465,
      gold: '45000',
      materials: { linh_thiet: 12, hoa_tinh: 6 },
      equipment: upgradedEq,
      bossRunsUsedToday: 2,
      bossDefeats: { hac_hung_dai_vuong: 1 },
      visitedMaps: ['thien_cung', 'hoa_qua_son', 'hoa_diem_son'],
    });

    expect(saved.baseAtk).toBe('224');
    expect(saved.maxHp).toBe(expectedMaxHp);
    expect(saved.currentHp).toBe(expectedMaxHp);
    expect(saved.realmIndex).toBe(2);
    expect(saved.subRealmIndex).toBe(1);

    // Giả lập đăng nhập lại trên thiết bị thứ hai -> dữ liệu khớp hoàn toàn
    const restored = await repo.getByIdForUser(created.id, 'user-cloud-1');
    expect(restored).not.toBeNull();
    expect(restored!.name).toBe('Thanh Vân Tử');
    expect(restored!.level).toBe(14);
    expect(restored!.activeSword).toBe('tuyet_tien');
    expect(restored!.currentMapId).toBe('hoa_diem_son');
    expect(restored!.posX).toBe(812);
    expect(restored!.posY).toBe(465);
    expect(restored!.gold).toBe('45000');
    expect(restored!.materials).toEqual({ linh_thiet: 12, hoa_tinh: 6 });
    expect(restored!.equipment.weapon.stars).toBe(4);
    expect(restored!.equipment.armor.upgradeLevel).toBe(2);
    expect(restored!.bossRunsUsedToday).toBe(2);
    expect(restored!.bossDefeats).toEqual({ hac_hung_dai_vuong: 1 });

    expect(repo.transactionLogs.map((t) => t.reason)).toEqual([
      'character_create',
      'forge_upgrade',
    ]);
  });
});
