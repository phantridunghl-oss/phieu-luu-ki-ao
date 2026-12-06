import Phaser from 'phaser';
import { computeBaseStats, formatBigIntCompact, getRealmByLevel } from '@plka/shared';
import { spawnFloatingText } from '../combat/FloatingText';

export interface CombatTargetOptions {
  id: string;
  name: string;
  level: number;
  x: number;
  y: number;
  expReward: bigint;
  tint?: number;
}

export class CombatTarget {
  public readonly id: string;
  public readonly name: string;
  public readonly level: number;
  public readonly expReward: bigint;
  public readonly homeX: number;
  public readonly homeY: number;

  public maxHp: bigint;
  public currentHp: bigint;
  public isAlive = true;

  public stunUntil = 0;
  public rootUntil = 0;
  public slowUntil = 0;
  public armorShredUntil = 0;
  public markedUntil = 0;

  public readonly bodyRect: Phaser.GameObjects.Rectangle;
  private readonly headCircle: Phaser.GameObjects.Arc;
  private readonly hpBg: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly infoLabel: Phaser.GameObjects.Text;
  private readonly statusLabel: Phaser.GameObjects.Text;

  constructor(private scene: Phaser.Scene, opts: CombatTargetOptions) {
    this.id = opts.id;
    this.name = opts.name;
    this.level = opts.level;
    this.expReward = opts.expReward;
    this.homeX = opts.x;
    this.homeY = opts.y;

    const stats = computeBaseStats(opts.level);
    this.maxHp = BigInt(stats.hp);
    this.currentHp = this.maxHp;

    const realm = getRealmByLevel(opts.level);
    const tint = opts.tint ?? 0x78350f;

    this.bodyRect = scene.add
      .rectangle(opts.x, opts.y, 38, 48, tint)
      .setStrokeStyle(2, 0xf5c542)
      .setDepth(16);
    this.headCircle = scene.add
      .circle(opts.x, opts.y - 26, 13, 0xd97706)
      .setStrokeStyle(2, 0xfde68a)
      .setDepth(17);

    this.hpBg = scene.add.rectangle(opts.x, opts.y - 48, 66, 7, 0x0f172a).setDepth(18);
    this.hpFill = scene.add.rectangle(opts.x - 32, opts.y - 48, 64, 5, 0xef4444).setOrigin(0, 0.5).setDepth(19);

    this.infoLabel = scene.add
      .text(opts.x, opts.y - 61, `${opts.name} · Lv.${opts.level} (${realm.realmName})`, {
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: 'rgba(11,18,32,0.72)',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(19);

    this.statusLabel = scene.add
      .text(opts.x, opts.y + 34, '', {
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

  private die(): void {
    this.isAlive = false;
    this.setPosition(this.homeX, this.homeY);
    this.setVisible(false);
    this.scene.time.delayedCall(4000, () => {
      if (!this.scene.sys.isActive()) return;
      this.respawn();
    });
  }

  public respawn(): void {
    this.isAlive = true;
    this.currentHp = this.maxHp;
    this.stunUntil = 0;
    this.rootUntil = 0;
    this.slowUntil = 0;
    this.armorShredUntil = 0;
    this.markedUntil = 0;
    this.setPosition(this.homeX, this.homeY);
    this.setVisible(true);
    this.syncVisuals();
  }

  public setPosition(x: number, y: number): void {
    this.bodyRect.setPosition(x, y);
    this.headCircle.setPosition(x, y - 26);
    this.hpBg.setPosition(x, y - 48);
    this.hpFill.setPosition(x - 32, y - 48);
    this.infoLabel.setPosition(x, y - 61);
    this.statusLabel.setPosition(x, y + 34);
  }

  private setVisible(v: boolean): void {
    this.bodyRect.setVisible(v);
    this.headCircle.setVisible(v);
    this.hpBg.setVisible(v);
    this.hpFill.setVisible(v);
    this.infoLabel.setVisible(v);
    this.statusLabel.setVisible(v);
  }

  public syncVisuals(): void {
    const pct = this.maxHp > 0n ? Number((this.currentHp * 100n) / this.maxHp) : 0;
    this.hpFill.width = Math.max(0, (64 * pct) / 100);

    const now = Date.now();
    const statuses: string[] = [];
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
}
