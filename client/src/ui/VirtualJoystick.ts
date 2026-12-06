import Phaser from 'phaser';

export interface JoystickVector {
  x: number;
  y: number;
  active: boolean;
}

export class VirtualJoystick {
  private base: Phaser.GameObjects.Arc;
  private thumb: Phaser.GameObjects.Arc;
  private pointerId: number | null = null;
  private centerX = 88;
  private centerY = 0;
  private readonly radius = 48;
  public vector: JoystickVector = { x: 0, y: 0, active: false };

  constructor(private scene: Phaser.Scene) {
    this.centerY = scene.scale.height - 88;

    this.base = scene.add
      .circle(this.centerX, this.centerY, this.radius, 0x0b1220, 0.45)
      .setStrokeStyle(2, 0xf5c542, 0.65)
      .setScrollFactor(0)
      .setDepth(50);

    this.thumb = scene.add
      .circle(this.centerX, this.centerY, 21, 0x2dd4bf, 0.8)
      .setStrokeStyle(2, 0xfde68a, 0.9)
      .setScrollFactor(0)
      .setDepth(51);

    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.scale.on('resize', this.onResize, this);
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.centerX = 88;
    this.centerY = gameSize.height - 88;
    if (!this.vector.active) {
      this.base.setPosition(this.centerX, this.centerY);
      this.thumb.setPosition(this.centerX, this.centerY);
    }
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    // Chỉ kích hoạt ở nửa trái màn hình để không xung đột cụm nút kỹ năng bên phải
    if (this.pointerId !== null || pointer.x > this.scene.scale.width * 0.48) return;
    this.pointerId = pointer.id;
    this.centerX = Phaser.Math.Clamp(pointer.x, 64, this.scene.scale.width * 0.42);
    this.centerY = Phaser.Math.Clamp(pointer.y, 110, this.scene.scale.height - 64);
    this.base.setPosition(this.centerX, this.centerY);
    this.thumb.setPosition(this.centerX, this.centerY);
    this.vector.active = true;
    this.updateThumb(pointer.x, pointer.y);
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.pointerId) return;
    this.updateThumb(pointer.x, pointer.y);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.pointerId) return;
    this.pointerId = null;
    this.vector = { x: 0, y: 0, active: false };
    this.centerX = 88;
    this.centerY = this.scene.scale.height - 88;
    this.base.setPosition(this.centerX, this.centerY);
    this.thumb.setPosition(this.centerX, this.centerY);
  }

  private updateThumb(px: number, py: number): void {
    const dx = px - this.centerX;
    const dy = py - this.centerY;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      this.vector.x = 0;
      this.vector.y = 0;
      this.thumb.setPosition(this.centerX, this.centerY);
      return;
    }
    const clamped = Math.min(dist, this.radius);
    const nx = dx / dist;
    const ny = dy / dist;
    this.thumb.setPosition(this.centerX + nx * clamped, this.centerY + ny * clamped);
    this.vector.x = nx * (clamped / this.radius);
    this.vector.y = ny * (clamped / this.radius);
  }

  public destroy(): void {
    this.scene.input.off('pointerdown', this.onDown, this);
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.onUp, this);
    this.scene.scale.off('resize', this.onResize, this);
    this.base.destroy();
    this.thumb.destroy();
  }
}
