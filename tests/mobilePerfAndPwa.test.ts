import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeAverageFps,
  detectRecommendedQuality,
  getQualityProfile,
} from '../client/src/systems/MobilePerfManager';

describe('Mobile Performance & PWA Readiness (Stage 9)', () => {
  it('detectRecommendedQuality phân loại đúng máy tính và thiết bị di động theo phần cứng', () => {
    expect(detectRecommendedQuality({ isTouch: false, cores: 2, memoryGb: 2 })).toBe('high');
    expect(detectRecommendedQuality({ isTouch: true, cores: 4, memoryGb: 4 })).toBe('medium');
    expect(detectRecommendedQuality({ isTouch: true, cores: 2, memoryGb: 2 })).toBe('low');
    expect(detectRecommendedQuality({ isTouch: true, cores: 8, memoryGb: 8 })).toBe('high');
  });

  it('getQualityProfile giảm dần tải hiển thị và tăng khoảng đồng bộ từ high -> medium -> low', () => {
    const high = getQualityProfile('high');
    const med = getQualityProfile('medium');
    const low = getQualityProfile('low');

    expect(high.maxFloatingTexts).toBeGreaterThan(med.maxFloatingTexts);
    expect(med.maxFloatingTexts).toBeGreaterThan(low.maxFloatingTexts);

    expect(high.hudSyncIntervalMs).toBeLessThan(med.hudSyncIntervalMs);
    expect(med.hudSyncIntervalMs).toBeLessThan(low.hudSyncIntervalMs);

    expect(high.netMoveIntervalMs).toBeLessThan(med.netMoveIntervalMs);
    expect(med.netMoveIntervalMs).toBeLessThan(low.netMoveIntervalMs);

    expect(high.particleFrequencyMs).toBeGreaterThan(0);
    expect(med.particleFrequencyMs).toBeGreaterThan(high.particleFrequencyMs);
    expect(low.particleFrequencyMs).toBe(0);
  });

  it('computeAverageFps tính chính xác FPS từ delta frame và kẹp giới hạn hợp lệ', () => {
    expect(computeAverageFps([])).toBe(0);
    expect(computeAverageFps([16.6667, 16.6667, 16.6667])).toBe(60);
    expect(computeAverageFps([33.3333, 33.3333, 33.3333])).toBe(30);
    expect(computeAverageFps([1, 1])).toBe(120);
  });

  it('có đủ biểu tượng PWA SVG & PNG hợp lệ (chuẩn magic bytes PNG 192x192 & 512x512)', () => {
    const iconDir = path.resolve(__dirname, '../client/public/icons');
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    for (const svgName of ['icon-192.svg', 'icon-512.svg']) {
      const p = path.join(iconDir, svgName);
      expect(fs.existsSync(p)).toBe(true);
    }

    for (const pngName of ['icon-192.png', 'icon-512.png']) {
      const p = path.join(iconDir, pngName);
      expect(fs.existsSync(p)).toBe(true);
      const buf = fs.readFileSync(p);
      expect(buf.subarray(0, 8).equals(pngMagic)).toBe(true);
      expect(buf.length).toBeGreaterThan(500);
    }
  });
});
