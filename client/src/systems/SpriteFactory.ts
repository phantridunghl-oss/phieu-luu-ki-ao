import Phaser from 'phaser';

export function registerProceduralTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('player_cultivator')) {
    const g = scene.add.graphics();
    // Bóng chân
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(32, 54, 34, 14);
    // Áo đạo bào xanh ngọc viền vàng
    g.fillStyle(0x0f766e, 1);
    g.fillRoundedRect(18, 22, 28, 28, 8);
    g.lineStyle(2, 0xf5c542, 1);
    g.strokeRoundedRect(18, 22, 28, 28, 8);
    // Dải lụa vàng
    g.fillStyle(0xf5c542, 1);
    g.fillRect(28, 24, 8, 24);
    // Đầu & Mũ Tử Kim
    g.fillStyle(0xfde68a, 1);
    g.fillCircle(32, 16, 10);
    g.fillStyle(0xd97706, 1);
    g.fillRoundedRect(23, 4, 18, 8, 3);
    g.lineStyle(1.5, 0xfde047, 1);
    g.strokeRoundedRect(23, 4, 18, 8, 3);
    // Mắt
    g.fillStyle(0x0b1220, 1);
    g.fillCircle(28, 16, 1.8);
    g.fillCircle(36, 16, 1.8);
    g.generateTexture('player_cultivator', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('portal_ring')) {
    const g = scene.add.graphics();
    g.lineStyle(3, 0x2dd4bf, 0.9);
    g.strokeCircle(32, 32, 26);
    g.lineStyle(2, 0xf5c542, 0.85);
    g.strokeCircle(32, 32, 18);
    g.fillStyle(0x2dd4bf, 0.2);
    g.fillCircle(32, 32, 24);
    g.generateTexture('portal_ring', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('forge_aura')) {
    const g = scene.add.graphics();
    g.lineStyle(3, 0xf59e0b, 0.9);
    g.strokeCircle(40, 40, 34);
    g.fillStyle(0xfbbf24, 0.16);
    g.fillCircle(40, 40, 32);
    g.generateTexture('forge_aura', 80, 80);
    g.destroy();
  }

  if (!scene.textures.exists('spirit_particle')) {
    const g = scene.add.graphics();
    g.fillStyle(0x5eead4, 1);
    g.fillCircle(6, 6, 5);
    g.generateTexture('spirit_particle', 12, 12);
    g.destroy();
  }
}
