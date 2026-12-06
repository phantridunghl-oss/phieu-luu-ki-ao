import Phaser from 'phaser';
import { getAllPlayableMaps } from '@plka/shared';
import { registerProceduralTextures } from '../systems/SpriteFactory';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    const { width, height } = this.scale;
    const barBg = this.add.rectangle(width / 2, height / 2, 260, 14, 0x1e293b).setStrokeStyle(1, 0xf5c542);
    const barFill = this.add.rectangle(width / 2 - 128, height / 2, 4, 10, 0x2dd4bf).setOrigin(0, 0.5);
    const label = this.add
      .text(width / 2, height / 2 - 26, 'Đang nạp linh khí 7 cõi Tây Du... 0%', {
        fontSize: '14px',
        color: '#fde68a',
      })
      .setOrigin(0.5);

    this.load.on('progress', (val: number) => {
      barFill.width = Math.max(4, 256 * val);
      label.setText(`Đang nạp linh khí 7 cõi Tây Du... ${Math.round(val * 100)}%`);
    });

    this.load.on('complete', () => {
      barBg.destroy();
      barFill.destroy();
      label.destroy();
    });

    // Nạp đủ 10 ảnh bản đồ (7 khu vực cốt lõi + 3 Đấu trường Boss)
    for (const m of getAllPlayableMaps()) {
      this.load.image(`bg_${m.id}`, `/${m.backgroundAsset}`);
    }

    // Nạp UI & tài sản vũ khí
    this.load.image('ui_materials', '/assets/extracted/ui/kim_co_materials_and_ticket.png');
    this.load.image('ui_skills', '/assets/extracted/ui/kim_co_stances_and_skills.png');
    this.load.image('wpn_kim_co', '/assets/extracted/weapons/kim_co_bong_model.png');
  }

  create(): void {
    registerProceduralTextures(this);
    this.scene.start('TitleScene');
  }
}
