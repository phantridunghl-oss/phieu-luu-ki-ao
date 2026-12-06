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
  private centerX = 84;
  private centerY = 0;
  private radius = 44;
  public vector: JoystickVector = { x: 0, y: 0, active: false };

  private readonly handleWindowReset = (): void => {
    this.resetJoystick();
  };

  constructor(private scene: Phaser.Scene) {
    this.radius = this.computeRadius(scene.scale.height);
    this.centerX = this.computeRestX();
    this.centerY = this.computeRestY(scene.scale.height);

    this.base = scene.add
      .circle(this.centerX, this.centerY, this.radius, 0x0b1220, 0.45)
      .setStrokeStyle(2, 0xf5c542, 0.65)
      .setScrollFactor(0)
      .setDepth(50);

    this.thumb = scene.add
      .circle(this.centerX, this.centerY, Math.round(this.radius * 0.46), 0x2dd4bf, 0.8)
      .setStrokeStyle(2, 0xfde68a, 0.9)
      .setScrollFactor(0)
      .setDepth(51);

    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.input.on('gameout', this.handleWindowReset, this);
    scene.scale.on('resize', this.onResize, this);

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.handleWindowReset);
      window.addEventListener('pointercancel', this.handleWindowReset);
    }
  }

  private computeRadius(height: number): number {
    return Math.min(48, Math.max(36, Math.round(height * 0.1)));
  }

  private computeRestX(): number {
    return this.radius + 36;
  }

  private computeRestY(height: number): number {
    return Math.max(120, height - (this.radius + 38));
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.radius = this.computeRadius(gameSize.height);
    this.base.setRadius(this.radius);
    this.thumb.setRadius(Math.round(this.radius * 0.46));
    if (!this.vector.active) {
      this.centerX = this.computeRestX();
      this.centerY = this.computeRestY(gameSize.height);
      this.base.setPosition(this.centerX, this.centerY);
      this.thumb.setPosition(this.centerX, this.centerY);
    }
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    // Chỉ kích hoạt khi chạm trực tiếp lên canvas ở nửa trái màn hình
    const target = (pointer.event as Event | undefined)?.target;
    if (target && target !== this.scene.game.canvas) return;
    if (this.pointerId !== null || pointer.x > this.scene.scale.width * 0.48) return;

    this.pointerId = pointer.id;
    this.centerX = Phaser.Math.Clamp(pointer.x, 60, this.scene.scale.width * 0.42);
    this.centerY = Phaser.Math.Clamp(pointer.y, 110, this.scene.scale.height - 60);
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
    this.resetJoystick();
  }

  private resetJoystick(): void {
    this.pointerId = null;
    this.vector.x = 0;
    this.vector.y = 0;
    this.vector.active = false;
    this.centerX = this.computeRestX();
    this.centerY = this.computeRestY(this.scene.scale.height);
    this.base.setPosition(this.centerX, this.centerY);
    this.thumb.setPosition(this.centerX, this.centerY);
  }

  private updateThumb(px: number, py: number): void {
    const dx = px - this.centerX;
    const dy = py - this.centerY;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) {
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
    this.scene.input.off('pointerupoutside', this.onUp, this);
    this.scene.input.off('gameout', this.handleWindowReset, this);
    this.scene.scale.off('resize', this.onResize, this);
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.handleWindowReset);
      window.removeEventListener('pointercancel', this.handleWindowReset);
    }
    this.base.destroy();
    this.thumb.destroy();
  }
}
