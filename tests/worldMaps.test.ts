import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkMapEntry,
  getAllPlayableMaps,
  getBossArenas,
  getCoreMaps,
  getMapById,
  getMonsterDef,
  getMonsterExpReward,
  isPointBlocked,
} from '../shared/index';

describe('mapRegistry.ts — 13 Khu vực cốt lõi (gồm 6 vùng cấp cao) + 3 Đấu trường Boss', () => {
  it('có đủ 16 bản đồ chơi được (13 khu cốt lõi + 3 Đấu trường Boss)', () => {
    expect(getCoreMaps()).toHaveLength(13);
    expect(getBossArenas()).toHaveLength(3);
    expect(getAllPlayableMaps()).toHaveLength(16);
  });

  it('tất cả ảnh nền của 10 bản đồ đều tồn tại thật trong client/public/', () => {
    const publicRoot = path.resolve(__dirname, '../client/public');
    for (const m of getAllPlayableMaps()) {
      const fullPath = path.join(publicRoot, m.backgroundAsset);
      expect(fs.existsSync(fullPath), `Thiếu ảnh nền: ${m.backgroundAsset}`).toBe(true);
    }
  });

  it('cổng dịch chuyển hợp lệ và kết nối 2 chiều giữa Thiên Cung, các khu quái cấp cao và 3 Đấu trường Boss', () => {
    const tc = getMapById('thien_cung')!;
    expect(tc.portals).toHaveLength(7);

    for (const m of getAllPlayableMaps()) {
      for (const p of m.portals) {
        const target = getMapById(p.targetMapId);
        expect(target, `Portal ${p.id} trỏ sai tới ${p.targetMapId}`).toBeDefined();
      }
      if (m.id !== 'thien_cung') {
        const hasWayBackToHub = m.portals.some((p) => p.targetMapId === 'thien_cung');
        expect(hasWayBackToHub, `${m.id} thiếu đường về Thiên Cung`).toBe(true);
      }
    }

    // Kiểm tra liên kết 2 chiều 3 đấu trường Boss
    expect(getMapById('hac_phong_son')!.portals.some((p) => p.targetMapId === 'dinh_hac_phong_dai')).toBe(true);
    expect(getMapById('dinh_hac_phong_dai')!.portals.some((p) => p.targetMapId === 'hac_phong_son')).toBe(true);
    expect(getMapById('kim_si_linh')!.portals.some((p) => p.targetMapId === 'van_dinh_kim_si_dai')).toBe(true);
    expect(getMapById('van_dinh_kim_si_dai')!.portals.some((p) => p.targetMapId === 'kim_si_linh')).toBe(true);
    expect(getMapById('dong_hai')!.portals.some((p) => p.targetMapId === 'long_cung_bao_dien')).toBe(true);
    expect(getMapById('long_cung_bao_dien')!.portals.some((p) => p.targetMapId === 'dong_hai')).toBe(true);

    // Chuỗi 6 khu vực quái cấp cao (Lv.251 -> Lv.9999)
    const highZones = [
      'thuy_nguyet_dong',
      'tru_tien_kiem_vuc',
      'cuu_thien_loi_vuc',
      'chan_tien_dao_vien',
      'thai_at_tinh_hai',
      'hon_don_dao_dinh',
    ];
    for (const zid of highZones) {
      const z = getMapById(zid)!;
      expect(z).toBeDefined();
      expect(z.worldSize).toEqual({ width: 1600, height: 900 });
      expect(z.monsterIds.length).toBeGreaterThanOrEqual(2);
      for (const mId of z.monsterIds) {
        const mDef = getMonsterDef(mId);
        expect(mDef, `Thiếu quái ${mId} cho ${zid}`).toBeDefined();
        expect(getMonsterExpReward(mDef!.baseLevel, mDef!.tier)).toBeGreaterThan(0n);
      }
    }
  });

  it('spawnPoint, respawnPoint và toàn bộ portals không bị kẹt trong obstacles hoặc ngoài worldSize', () => {
    for (const m of getAllPlayableMaps()) {
      const { width, height } = m.worldSize;
      expect(m.spawnPoint.x).toBeGreaterThan(36);
      expect(m.spawnPoint.x).toBeLessThan(width - 36);
      expect(m.spawnPoint.y).toBeGreaterThan(36);
      expect(m.spawnPoint.y).toBeLessThan(height - 36);

      expect(isPointBlocked(m, m.spawnPoint.x, m.spawnPoint.y, 18), `${m.id} spawnPoint bị kẹt`).toBe(false);
      expect(isPointBlocked(m, m.respawnPoint.x, m.respawnPoint.y, 18), `${m.id} respawnPoint bị kẹt`).toBe(false);

      for (const p of m.portals) {
        expect(p.x).toBeGreaterThan(36);
        expect(p.x).toBeLessThan(width - 36);
        expect(p.y).toBeGreaterThan(36);
        expect(p.y).toBeLessThan(height - 36);
        expect(isPointBlocked(m, p.x, p.y, 18), `${m.id} portal ${p.id} bị kẹt`).toBe(false);
      }
    }
  });

  it('checkMapEntry phát hiện đúng cấp độ đề nghị', () => {
    const low = checkMapEntry('kim_si_linh', 10);
    expect(low.exists).toBe(true);
    expect(low.underLeveled).toBe(true);
    expect(low.recommendedMin).toBe(121);

    const high = checkMapEntry('kim_si_linh', 150);
    expect(high.underLeveled).toBe(false);
  });
});
