import Phaser from 'phaser';
import { getMaterialName } from '@plka/shared';
import { spawnFloatingText } from '../combat/FloatingText';

export interface LootDropOptions {
  itemId: string;
  itemType: 'material' | 'fragment' | 'ticket' | 'gold';
  quantity: number;
  x: number;
  y: number;
}

const ITEM_COLORS: Record<string, number> = {
  linh_thiet: 0x94a3b8,
  hoa_tinh: 0xf97316,
  huyen_thiet: 0x475569,
  tu_kim_sa: 0xa855f7,
  long_cung_thiet: 0x2dd4bf,
  phuong_vu: 0xf43f5e,
  dinh_hai_than_thiet: 0xfacc15,
  gold: 0xfde047,
};

export class LootDrop {
  public readonly itemId: string;
  public readonly itemType: 'material' | 'fragment' | 'ticket' | 'gold';
  public readonly quantity: number;
  public collected = false;

  private readonly orb: Phaser.GameObjects.Arc;
  private readonly label: Phaser.GameObjects.Text;

  constructor(private scene: Phaser.Scene, opts: LootDropOptions) {
    this.itemId = opts.itemId;
    this.itemType = opts.itemType;
    this.quantity = opts.quantity;

    const color = ITEM_COLORS[opts.itemId] ?? 0x38bdf8;
    const dropX = opts.x + (Math.random() - 0.5) * 44;
    const dropY = opts.y + (Math.random() - 0.5) * 32;

    this.orb = scene.add
      .circle(dropX, dropY, 10, color, 0.92)
      .setStrokeStyle(2, 0xffffff)
      .setDepth(15);

    const displayName =
      opts.itemType === 'gold' ? `${opts.quantity} Vàng` : `+${opts.quantity} ${getMaterialName(opts.itemId)}`;

    this.label = scene.add
      .text(dropX, dropY - 18, displayName, {
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: 'rgba(11,18,32,0.75)',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(15);

    scene.tweens.add({
      targets: this.orb,
      y: dropY - 5,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  public tryPickup(
    px: number,
    py: number,
    onCollect: (itemId: string, itemType: LootDropOptions['itemType'], quantity: number) => void
  ): boolean {
    if (this.collected || !this.scene.sys.isActive()) return false;
    const d = Phaser.Math.Distance.Between(px, py, this.orb.x, this.orb.y);
    if (d > 68) return false;

    this.collected = true;
    const name =
      this.itemType === 'gold'
        ? `+${this.quantity} Vàng`
        : `+${this.quantity} ${getMaterialName(this.itemId)}`;
    spawnFloatingText(this.scene, px, py - 34, name, 'levelup');
    onCollect(this.itemId, this.itemType, this.quantity);
    this.destroy();
    return true;
  }

  public destroy(): void {
    if (this.orb.scene) this.orb.destroy();
    if (this.label.scene) this.label.destroy();
  }
}
