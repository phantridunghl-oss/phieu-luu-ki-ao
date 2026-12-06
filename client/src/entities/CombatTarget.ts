import Phaser from 'phaser';
import { computeBaseStats, formatBigIntCompact, getRealmByLevel } from '@plka/shared';
import { spawnFloatingText } from '../combat/FloatingText';

export interface CombatTargetOptions {
  id: string;
  monsterId?: string;
  name: string;
  level: number;
  x: number;
  y: number;
  expReward: bigint;
  tint?: number;
  isBoss?: boolean;
  respawnEnabled?: boolean;
}

export class CombatTarget {
  public readonly id: string;
  public readonly monsterId: string;
  public readonly name: string;
  public readonly level: number;
  public readonly expReward: bigint;
  public readonly homeX: number;
  public readonly homeY: number;
  public readonly isBoss: boolean;
  public readonly respawnEnabled: boolean;

  public maxHp: bigint;
  public currentHp: bigint;
  public isAlive = true;

  public stunUntil = 0;
  public rootUntil = 0;
  public slowUntil = 0;
  public armorShredUntil = 0;
  public markedUntil = 0;

  // Trạng thái cơ chế quái & thống kê thưởng khắc chế không trúng đòn
  public isBurrowed = false;
  public isAirborne = false;
  public facingX = 0;
  public facingY = 1;
  public wasCountered = false;
  public hasHitPlayer = false;

  public readonly bodyRect: Phaser.GameObjects.Rectangle;
  protected readonly headCircle: Phaser.GameObjects.Arc;
  protected readonly hpBg: Phaser.GameObjects.Rectangle;
  protected readonly hpFill: Phaser.GameObjects.Rectangle;
  protected readonly infoLabel: Phaser.GameObjects.Text;
  protected readonly statusLabel: Phaser.GameObjects.Text;

  constructor(protected scene: Phaser.Scene, opts: CombatTargetOptions) {
    this.id = opts.id;
    this.monsterId = opts.monsterId ?? opts.id;
    this.name = opts.name;
    this.level = opts.level;
    this.expReward = opts.expReward;
    this.homeX = opts.x;
    this.homeY = opts.y;
    this.isBoss = Boolean(opts.isBoss);
    this.respawnEnabled = opts.respawnEnabled ?? true;

    const stats = computeBaseStats(opts.level);
    const baseHp = BigInt(stats.hp);
    // Boss có lượng HP x4 so với quái thường cùng cấp để thể hiện đa giai đoạn
    this.maxHp = this.isBoss ? baseHp * 4n : baseHp;
    this.currentHp = this.maxHp;

    const realm = getRealmByLevel(opts.level);
    const tint = opts.tint ?? 0x78350f;
    const w = this.isBoss ? 58 : 38;
    const h = this.isBoss ? 68 : 48;

    this.bodyRect = scene.add
      .rectangle(opts.x, opts.y, w, h, tint)
      .setStrokeStyle(this.isBoss ? 3 : 2, this.isBoss ? 0xfde047 : 0xf5c542)
      .setDepth(16);
    this.headCircle = scene.add
      .circle(opts.x, opts.y - h * 0.54, this.isBoss ? 19 : 13, this.isBoss ? 0xef4444 : 0xd97706)
      .setStrokeStyle(2, 0xfde68a)
      .setDepth(17);

    const barW = this.isBoss ? 104 : 66;
    this.hpBg = scene.add.rectangle(opts.x, opts.y - h * 0.95, barW, 7, 0x0f172a).setDepth(18);
    this.hpFill = scene.add
      .rectangle(opts.x - (barW - 2) / 2, opts.y - h * 0.95, barW - 2, 5, 0xef4444)
      .setOrigin(0, 0.5)
      .setDepth(19);

    this.infoLabel = scene.add
      .text(opts.x, opts.y - h * 1.2, `${opts.name} · Lv.${opts.level} (${realm.realmName})`, {
        fontSize: this.isBoss ? '11px' : '10px',
        fontStyle: 'bold',
        color: this.isBoss ? '#fde047' : '#fde68a',
        backgroundColor: 'rgba(11,18,32,0.75)',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(19);

    this.statusLabel = scene.add
      .text(opts.x, opts.y + h * 0.72, '', {
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#38bdf8',
      })
      .setOrigin(0.5)
      .setDepth(19);
  }

  public get x(): number {
    return this.bodyRect.x;
  }

  public get y(): number {
    return this.bodyRect.y;
  }

  public getHpPct(): number {
    if (this.maxHp <= 0n) return 0;
    return Number((this.currentHp * 100n) / this.maxHp);
  }

  public isStunned(now = Date.now()): boolean {
    return this.stunUntil > now;
  }

  public isRooted(now = Date.now()): boolean {
    return this.rootUntil > now;
  }

  public isSlowed(now = Date.now()): boolean {
    return this.slowUntil > now;
  }

  public isArmorShredded(now = Date.now()): boolean {
    return this.armorShredUntil > now;
  }

  public isMarked(now = Date.now()): boolean {
    return this.markedUntil > now;
  }

  public applyControl(
    type: 'stun' | 'root' | 'slow' | 'armor_shred' | 'mark',
    durationSec: number
  ): void {
    if (!this.isAlive) return;
    const until = Date.now() + durationSec * 1000;
    if (type === 'stun') this.stunUntil = Math.max(this.stunUntil, until);
    if (type === 'root') this.rootUntil = Math.max(this.rootUntil, until);
    if (type === 'slow') this.slowUntil = Math.max(this.slowUntil, until);
    if (type === 'armor_shred') this.armorShredUntil = Math.max(this.armorShredUntil, until);
    if (type === 'mark') this.markedUntil = Math.max(this.markedUntil, until);

    const tags: Record<typeof type, string> = {
      stun: 'CHOÁNG!',
      root: 'TRÓI CHÂN!',
      slow: 'LÀM CHẬM!',
      armor_shred: 'PHÁ GIÁP -30%',
      mark: 'KHÓA MỤC TIÊU',
    };
    spawnFloatingText(this.scene, this.x, this.y - 32, tags[type], 'cc');
    this.syncVisuals();
  }

  public knockUp(): void {
    if (!this.isAlive || !this.scene.sys.isActive()) return;
    this.scene.tweens.add({
      targets: [this.bodyRect, this.headCircle],
      y: '-=18',
      duration: 140,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
  }

  public pullToward(tx: number, ty: number, strength = 0.55): void {
    if (!this.isAlive || !this.scene.sys.isActive()) return;
    const nx = Phaser.Math.Linear(this.x, tx, strength);
    const ny = Phaser.Math.Linear(this.y, ty, strength);
    this.setPosition(nx, ny);
  }

  public takeDamage(amount: bigint, isCrit = false): { killed: boolean; actualDamage: bigint } {
    if (!this.isAlive) return { killed: false, actualDamage: 0n };
    const dmg = amount < 1n ? 1n : amount;
    this.currentHp = this.currentHp > dmg ? this.currentHp - dmg : 0n;

    spawnFloatingText(
      this.scene,
      this.x,
      this.y - 24,
      `${isCrit ? '⚡' : '-'}${formatBigIntCompact(dmg)}`,
      isCrit ? 'crit' : 'normal'
    );

    if (this.scene.sys.isActive()) {
      this.scene.tweens.add({
        targets: this.bodyRect,
        alpha: 0.45,
        duration: 70,
        yoyo: true,
      });
    }

    if (this.currentHp === 0n) {
      this.die();
      return { killed: true, actualDamage: dmg };
    }
    this.syncVisuals();
    return { killed: false, actualDamage: dmg };
  }

  protected die(): void {
    this.isAlive = false;
    this.setVisible(false);
    if (this.respawnEnabled) {
      const delayMs = this.isBoss ? 12000 : 5000;
      this.scene.time.delayedCall(delayMs, () => {
        if (!this.scene.sys.isActive()) return;
        this.respawn();
      });
    }
  }

  public respawn(): void {
    this.isAlive = true;
    this.currentHp = this.maxHp;
    this.stunUntil = 0;
    this.rootUntil = 0;
    this.slowUntil = 0;
    this.armorShredUntil = 0;
    this.markedUntil = 0;
    this.isBurrowed = false;
    this.isAirborne = false;
    this.wasCountered = false;
    this.hasHitPlayer = false;
    this.setPosition(this.homeX, this.homeY);
    this.setVisible(true);
    this.bodyRect.setAlpha(1);
    this.headCircle.setAlpha(1);
    this.syncVisuals();
  }

  public setPosition(x: number, y: number): void {
    const h = this.isBoss ? 68 : 48;
    const barW = this.isBoss ? 104 : 66;
    this.bodyRect.setPosition(x, y);
    this.headCircle.setPosition(x, y - h * 0.54 - (this.isAirborne ? 26 : 0));
    this.hpBg.setPosition(x, y - h * 0.95);
    this.hpFill.setPosition(x - (barW - 2) / 2, y - h * 0.95);
    this.infoLabel.setPosition(x, y - h * 1.2);
    this.statusLabel.setPosition(x, y + h * 0.72);
  }

  protected setVisible(v: boolean): void {
    this.bodyRect.setVisible(v);
    this.headCircle.setVisible(v);
    this.hpBg.setVisible(v);
    this.hpFill.setVisible(v);
    this.infoLabel.setVisible(v);
    this.statusLabel.setVisible(v);
  }

  public syncVisuals(): void {
    const barInnerW = this.isBoss ? 102 : 64;
    const pct = this.maxHp > 0n ? Number((this.currentHp * 100n) / this.maxHp) : 0;
    this.hpFill.width = Math.max(0, (barInnerW * pct) / 100);

    const alpha = this.isBurrowed ? 0.32 : this.isAirborne ? 0.58 : 1;
    this.bodyRect.setAlpha(alpha);
    this.headCircle.setAlpha(this.isBurrowed ? 0.25 : 1);

    const now = Date.now();
    const statuses: string[] = [];
    if (this.isBurrowed) statuses.push('Ẩn Cát');
    if (this.isAirborne) statuses.push('Trên Không');
    if (this.stunUntil > now) statuses.push('Choáng');
    if (this.rootUntil > now) statuses.push('Trói');
    if (this.slowUntil > now) statuses.push('Chậm');
    if (this.armorShredUntil > now) statuses.push('Phá Giáp');
    if (this.markedUntil > now) statuses.push('Khóa Mục');
    this.statusLabel.setText(statuses.join(' · '));
  }

  public update(): void {
    if (this.isAlive) {
      this.syncVisuals();
    }
  }

  public destroy(): void {
    this.bodyRect.destroy();
    this.headCircle.destroy();
    this.hpBg.destroy();
    this.hpFill.destroy();
    this.infoLabel.destroy();
    this.statusLabel.destroy();
  }
}
