import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyExpGain,
  computeBaseStats,
  computeEquipmentBonuses,
  convertFragments,
  distributeBossRewards,
  getExpRequiredForNextLevel,
  getStarUpgradeCost,
  triggerBreakthrough,
  upgradeEquipmentStar,
} from '../shared/index';
import { InMemoryCharacterRepository } from '../server/src/services/CharacterRepository';
import { SocialHub } from '../server/src/services/SocialHub';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Full-System End-to-End Integration & Security Hygiene (Stage 10)', () => {
  it('chạy xuyên suốt luồng Tạo nhân vật -> Thăng cấp & Đột phá Lv.14 -> Tổ đội & Boss -> Lò Rèn -> Cloud Restore', async () => {
    const repo = new InMemoryCharacterRepository();
    const hub = new SocialHub();

    // 1. Tạo nhân vật Lv.1 ở Thiên Cung
    const char = await repo.createCharacter({
      userId: 'e2e-user-1',
      email: 'e2e@example.com',
      name: 'Đại Thánh',
      weaponLine: 'nhu_y_kim_co_bong',
    });
    expect(char.level).toBe(1);
    expect(char.currentMapId).toBe('thien_cung');

    // 2. Đăng ký 2 người chơi vào SocialHub, lập tổ đội và chat
    const p2Inbox: unknown[] = [];
    hub.registerClient({
      sessionId: 'sid-1',
      characterId: char.id,
      name: char.name,
      level: 13,
      mapId: 'hac_phong_dai',
      send: () => {},
    });
    hub.registerClient({
      sessionId: 'sid-2',
      name: 'Nhị Lang',
      level: 13,
      mapId: 'hac_phong_dai',
      send: (t, p) => p2Inbox.push({ t, p }),
    });

    const party = hub.createParty('sid-1');
    expect(party.ok).toBe(true);
    expect(hub.inviteToParty('sid-1', { targetSessionId: 'sid-2' }).ok).toBe(true);
    expect(hub.acceptPartyInvite('sid-2', party.party!.id).ok).toBe(true);
    expect(hub.postChat('sid-1', 'party', 'Cùng đánh Hắc Phong Đại Vương!', 5000).ok).toBe(true);
    expect(p2Inbox.length).toBeGreaterThanOrEqual(2);

    // 3. Tích EXP ở mốc Lv.13 và Đột phá lên Trúc Cơ I (Lv.14)
    const expNeeded13 = getExpRequiredForNextLevel(13);
    const gained = applyExpGain(13, 0n, expNeeded13 + 500n);
    expect(gained.level).toBe(13);
    expect(gained.pendingBreakthrough).toBe(true);

    const bt = triggerBreakthrough(gained.level, gained.exp);
    expect(bt.success).toBe(true);
    expect(bt.level).toBe(14);
    expect(bt.newRealm.realmName).toBe('Trúc Cơ');

    // 4. Đánh Boss chung & nhận vật phẩm rơi + EXP đóng góp
    const bossShares = distributeBossRewards({
      bossId: 'hac_phong_dai_vuong',
      baseExp: 2000n,
      rng: () => 0.05,
      contributions: [
        { sessionId: 'sid-1', name: char.name, level: bt.level, damage: 7500n },
        { sessionId: 'sid-2', name: 'Nhị Lang', level: 13, damage: 2500n },
      ],
    });
    const mvpShare = bossShares.find((s) => s.sessionId === 'sid-1')!;
    expect(mvpShare.isTopDamage).toBe(true);
    expect(mvpShare.items.length).toBeGreaterThan(0);

    // 5. Quy đổi mảnh + Cường hóa sao vũ khí tại Lò Rèn
    const mats: Record<string, number> = {
      ...char.materials,
      manh_dinh_hai_than_thiet: 10,
      linh_thiet: 50,
    };
    const conv = convertFragments({
      fragmentId: 'manh_dinh_hai_than_thiet',
      materials: mats,
    });
    expect(conv.success).toBe(true);
    expect(conv.convertedCount).toBe(1);

    const eq = structuredClone(char.equipment);
    const starCost = getStarUpgradeCost(eq.weapon, 'nhu_y_kim_co_bong')!;
    for (const req of starCost.materials) {
      conv.materials[req.materialId] = (conv.materials[req.materialId] ?? 0) + req.quantity;
    }
    const starRes = upgradeEquipmentStar({
      item: eq.weapon,
      weaponLine: 'nhu_y_kim_co_bong',
      materials: conv.materials,
      gold: BigInt(char.gold) + BigInt(mvpShare.goldReward) + BigInt(starCost.gold),
    });
    expect(starRes.success).toBe(true);
    eq.weapon = starRes.item;

    // 6. Lưu đám mây & kiểm tra thẩm quyền Server + khôi phục đa thiết bị
    const saved = await repo.saveForUser({
      characterId: char.id,
      userId: 'e2e-user-1',
      reason: 'e2e_stage10',
      level: bt.level,
      exp: bt.exp.toString(),
      currentHp: '99999999', // client giả mạo HP quá cao -> server kẹp về maxHp chuẩn
      weaponLine: 'nhu_y_kim_co_bong',
      stance: 'dai_tuong',
      activeSword: 'tru_tien',
      currentMapId: 'hac_phong_dai',
      posX: 600,
      posY: 400,
      gold: starRes.gold,
      materials: starRes.materials,
      equipment: eq,
      bossRunsUsedToday: 1,
      bossDefeats: { hac_phong_dai_vuong: 1 },
      visitedMaps: ['thien_cung', 'hac_phong_dai'],
    });

    const lv14Base = computeBaseStats(14);
    const eqBonus = computeEquipmentBonuses(eq);
    const expectedHp = (BigInt(lv14Base.hp) + BigInt(eqBonus.bonusHp)).toString();

    expect(saved.baseAtk).toBe('224');
    expect(saved.maxHp).toBe(expectedHp);
    expect(saved.currentHp).toBe(expectedHp);
    expect(saved.equipment.weapon.stars).toBe(1);

    const restored = await repo.getByIdForUser(char.id, 'e2e-user-1');
    expect(restored).toEqual(saved);
  });

  it('đảm bảo vệ sinh bảo mật: .gitignore chặn .env, .env.example sạch và client không chứa SERVICE_ROLE_KEY', () => {
    const rootDir = path.resolve(__dirname, '..');
    const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.env$/m);

    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');
    expect(envExample).toContain('YOUR_PROJECT_ID');
    expect(envExample).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);

    const clientSrcFiles = collectTsFiles(path.join(rootDir, 'client/src'));
    expect(clientSrcFiles.length).toBeGreaterThan(5);
    for (const file of clientSrcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    }
  });
});
