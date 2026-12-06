import Phaser from 'phaser';
import {
  applyExpGain,
  computeBaseStats,
  computeEquipmentBonuses,
  createDefaultEquipment,
  formatBigIntCompact,
  getExpRequiredForNextLevel,
  getWeaponTierVisual,
  triggerBreakthrough,
  type BaseStats,
  type ComputedEquipmentBonuses,
  type EquipmentSetMap,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
} from '@plka/shared';
import { spawnFloatingText } from '../combat/FloatingText';

const SWORD_ORDER: SwordId[] = ['tru_tien', 'luc_tien', 'ham_tien', 'tuyet_tien'];
const SWORD_COLORS: Record<SwordId, number> = {
  tru_tien: 0xef4444,
  luc_tien: 0x22c55e,
  ham_tien: 0x3b82f6,
  tuyet_tien: 0xa855f7,
};

export interface PlayerInitOptions {
  name: string;
  level: number;
  weaponLine: WeaponLineId;
  x: number;
  y: number;
}

export class PlayerCharacter {
  public readonly sprite: Phaser.Physics.Arcade.Sprite;
  public readonly weaponVisual: Phaser.GameObjects.Rectangle;
  public readonly nameLabel: Phaser.GameObjects.Text;
  public readonly auraCircle: Phaser.GameObjects.Arc;
  private readonly orbitingSwords: Phaser.GameObjects.Rectangle[] = [];

  public name: string;
  public level: number;
  public exp: bigint = 0n;
  public expRequired: bigint = 100n;
  public pendingBreakthrough = false;
  public stats: BaseStats;
  public currentHp: bigint;

  public weaponLine: WeaponLineId;
  public stance: StaffStance = 'tieu_tuong';
  public activeSword: SwordId = 'tru_tien';
  public equipment: EquipmentSetMap;

  public facingX = 1;
  public facingY = 0;

  // Tài nguyên & Buff chiến đấu
  public mana = 100;
  public readonly maxMana = 100;
  public fury = 0;
  public baoTheUntil = 0;
  public switchToBigBuffUntil = 0;
  public bigStanceDmgRedUntil = 0;
  public shieldHp = 0n;
  public shieldUntil = 0;
  public shieldCooldownUntil = 0;
  public ccImmuneUntil = 0;
  public stunUntil = 0;
  public invulnUntil = 0;
  public comboStep: 1 | 2 | 3 = 1;

  public spiritArrows = 8;
  public reloadUntil = 0;
  public lockCritUntil = 0;
  public infiniteCrossbowUntil = 0;

  public satKhiStacks = 0;
  public kiemYi = 0;
  public kiemTranUntil = 0;

  private orbitAngle = 0;

  constructor(private scene: Phaser.Scene, opts: PlayerInitOptions) {
    this.name = opts.name;
    this.level = opts.level;
    this.weaponLine = opts.weaponLine;
    this.equipment = createDefaultEquipment(opts.weaponLine);
    this.stats = computeBaseStats(this.level);
    this.expRequired = getExpRequiredForNextLevel(this.level);
    this.currentHp = this.getEffectiveMaxHp();

    this.auraCircle = scene.add
      .circle(opts.x, opts.y, 34, 0xf5c542, 0)
      .setStrokeStyle(2.5, 0xfde047, 0)
      .setDepth(18);

    this.sprite = scene.physics.add.sprite(opts.x, opts.y, 'player_cultivator').setDepth(20);
    (this.sprite.body as Phaser.Physics.Arcade.Body).setCollideWorldBounds(true);

    this.weaponVisual = scene.add
      .rectangle(opts.x + 22, opts.y, 8, 44, this.computeWeaponColor())
      .setStrokeStyle(1.5, 0xfde047)
      .setDepth(21);

    this.nameLabel = scene.add
      .text(opts.x, opts.y - 40, this.name, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: 'rgba(11,18,32,0.68)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(22);

    for (const sid of SWORD_ORDER) {
      const sw = scene.add
        .rectangle(opts.x, opts.y, 5, 22, SWORD_COLORS[sid])
        .setStrokeStyle(1, 0xffffff)
        .setDepth(21)
        .setVisible(false);
      this.orbitingSwords.push(sw);
    }
  }

  public get x(): number {
    return this.sprite.x;
  }

  public get y(): number {
    return this.sprite.y;
  }

  public getEquipmentBonuses(): ComputedEquipmentBonuses {
    return computeEquipmentBonuses(this.equipment);
  }

  public getEffectiveMaxHp(): bigint {
    const bonuses = this.getEquipmentBonuses();
    return BigInt(this.stats.hp) + BigInt(bonuses.bonusHp);
  }

  public isInBaoThe(now = Date.now()): boolean {
    return this.baoTheUntil > now;
  }

  public isReloading(now = Date.now()): boolean {
    return this.reloadUntil > now;
  }

  public isKiemTranActive(now = Date.now()): boolean {
    return this.kiemTranUntil > now;
  }

  public getMoveSpeed(): number {
    const bonuses = this.getEquipmentBonuses();
    const base =
      this.weaponLine === 'nhu_y_kim_co_bong'
        ? this.stance === 'dai_tuong'
          ? 195
          : 260
        : 240;
    return Math.round((base * (100 + bonuses.bootsMoveSpeedPct)) / 100);
  }

  public computeWeaponColor(): number {
    if (this.weaponLine === 'tru_tien_tu_kiem') {
      return SWORD_COLORS[this.activeSword];
    }
    return getWeaponTierVisual(this.weaponLine, this.equipment.weapon.upgradeLevel).bodyColorHex;
  }

  public refreshEquipmentVisuals(): void {
    this.weaponVisual.setFillStyle(this.computeWeaponColor());
    if (this.weaponLine === 'nhu_y_kim_co_bong') {
      const isBig = this.stance === 'dai_tuong';
      this.weaponVisual.setSize(isBig ? 14 : 8, isBig ? 74 : 44);
    } else if (this.weaponLine === 'no_lien_chau') {
      this.weaponVisual.setSize(18, 22);
    } else {
      this.weaponVisual.setSize(7, 42);
    }
  }

  public setWeaponLine(line: WeaponLineId): void {
    this.weaponLine = line;
    this.refreshEquipmentVisuals();
  }

  public cycleSword(): SwordId {
    const idx = SWORD_ORDER.indexOf(this.activeSword);
    this.activeSword = SWORD_ORDER[(idx + 1) % SWORD_ORDER.length];
    this.weaponVisual.setFillStyle(SWORD_COLORS[this.activeSword]);
    return this.activeSword;
  }

  public addFury(amount: number): boolean {
    if (this.weaponLine !== 'nhu_y_kim_co_bong') return false;
    const bonuses = this.getEquipmentBonuses();
    const gained = Math.round((amount * bonuses.furyGainMultiplierPct) / 100);
    this.fury = Math.min(100, this.fury + gained);
    if (this.fury >= 100 && !this.isInBaoThe()) {
      this.fury = 0;
      const durSec = 6 + bonuses.baoTheExtraSec;
      this.baoTheUntil = Date.now() + durSec * 1000;
      spawnFloatingText(this.scene, this.x, this.y - 46, `⚡ BẠO THỂ ${durSec}s!`, 'levelup');
      return true;
    }
    return false;
  }

  public triggerStanceEquipmentEffects(newStance: StaffStance): void {
    const now = Date.now();
    const bonuses = this.getEquipmentBonuses();

    if (newStance === 'dai_tuong' && bonuses.armorBigDamageRedPct > 0) {
      this.bigStanceDmgRedUntil = now + 3000;
    }

    if (bonuses.stanceShieldHpPct > 0 && now >= this.shieldCooldownUntil) {
      this.shieldCooldownUntil = now + 10000;
      this.shieldUntil = now + 3000;
      this.shieldHp = (this.getEffectiveMaxHp() * BigInt(bonuses.stanceShieldHpPct)) / 100n;
      spawnFloatingText(this.scene, this.x, this.y - 54, `🛡 KHIÊN +${formatBigIntCompact(this.shieldHp)}`, 'cc');
    }
  }

  public heal(amount: bigint): void {
    if (amount <= 0n) return;
    const maxHp = this.getEffectiveMaxHp();
    this.currentHp = this.currentHp + amount > maxHp ? maxHp : this.currentHp + amount;
    spawnFloatingText(this.scene, this.x, this.y - 26, `+${formatBigIntCompact(amount)} HP`, 'heal');
  }

  public takeDamage(
    amount: bigint,
    opts?: { stunSec?: number; pushX?: number; pushY?: number; worldW?: number; worldH?: number }
  ): { tookHit: boolean; died: boolean } {
    const now = Date.now();
    if (this.invulnUntil > now || this.currentHp <= 0n) {
      return { tookHit: false, died: false };
    }

    const bonuses = this.getEquipmentBonuses();
    let dmg = amount < 1n ? 1n : amount;

    // Giảm sát thương từ Giáp Tỏa Tử Hoàng Kim (Đại Tướng 3s)
    if (this.bigStanceDmgRedUntil > now && bonuses.armorBigDamageRedPct > 0) {
      dmg = (dmg * BigInt(100 - bonuses.armorBigDamageRedPct)) / 100n;
      if (dmg < 1n) dmg = 1n;
    }

    // Hấp thụ bằng Khiên bộ 4 món nếu còn hiệu lực
    if (this.shieldUntil > now && this.shieldHp > 0n) {
      if (this.shieldHp >= dmg) {
        this.shieldHp -= dmg;
        dmg = 0n;
      } else {
        dmg -= this.shieldHp;
        this.shieldHp = 0n;
      }
    }

    if (dmg > 0n) {
      this.currentHp = this.currentHp > dmg ? this.currentHp - dmg : 0n;
      spawnFloatingText(this.scene, this.x, this.y - 30, `-${formatBigIntCompact(dmg)}`, 'crit');
    } else {
      spawnFloatingText(this.scene, this.x, this.y - 30, 'KHIÊN HẤP THỤ', 'cc');
    }

    if (opts?.stunSec && opts.stunSec > 0) {
      if (this.ccImmuneUntil > now) {
        spawnFloatingText(this.scene, this.x, this.y - 52, 'MIỄN KHỐNG CHẾ!', 'levelup');
      } else {
        this.stunUntil = Math.max(this.stunUntil, now + opts.stunSec * 1000);
        spawnFloatingText(this.scene, this.x, this.y - 52, 'BỊ CHOÁNG!', 'cc');
      }
    }

    if ((opts?.pushX || opts?.pushY) && this.ccImmuneUntil <= now) {
      const maxW = (opts.worldW ?? 1280) - 48;
      const maxH = (opts.worldH ?? 720) - 48;
      const nx = Phaser.Math.Clamp(this.x + (opts.pushX ?? 0), 48, maxW);
      const ny = Phaser.Math.Clamp(this.y + (opts.pushY ?? 0), 48, maxH);
      this.sprite.setPosition(nx, ny);
    }

    if (this.scene.sys.isActive()) {
      this.scene.tweens.add({ targets: this.sprite, alpha: 0.4, duration: 80, yoyo: true });
    }

    return { tookHit: true, died: this.currentHp === 0n };
  }

  public respawnAt(x: number, y: number): void {
    this.sprite.setPosition(x, y);
    this.currentHp = this.getEffectiveMaxHp();
    this.stunUntil = 0;
    this.invulnUntil = Date.now() + 2000;
    spawnFloatingText(this.scene, x, y - 44, 'HỒI SINH (Bất tử 2s)', 'heal');
  }

  public gainExp(amount: bigint): { leveledUp: boolean; pendingBreakthrough: boolean } {
    const res = applyExpGain(this.level, this.exp, amount);
    const leveledUp = res.levelsGained > 0;
    this.level = res.level;
    this.exp = res.exp;
    this.expRequired = res.expRequired;
    this.pendingBreakthrough = res.pendingBreakthrough;
    this.stats = res.stats;

    spawnFloatingText(this.scene, this.x, this.y - 18, `+${amount.toString()} EXP`, 'exp');

    if (leveledUp) {
      this.currentHp = this.getEffectiveMaxHp();
      this.playLevelUpRing();
      spawnFloatingText(this.scene, this.x, this.y - 52, `THĂNG CẤP ${this.level}!`, 'levelup');
    }
    if (this.pendingBreakthrough) {
      spawnFloatingText(this.scene, this.x, this.y - 68, 'ĐỦ LINH KHÍ — SẴN SÀNG ĐỘT PHÁ!', 'levelup');
    }
    return { leveledUp, pendingBreakthrough: this.pendingBreakthrough };
  }

  public attemptBreakthrough(): boolean {
    const res = triggerBreakthrough(this.level, this.exp);
    if (!res.success) {
      if (res.reason) {
        spawnFloatingText(this.scene, this.x, this.y - 42, res.reason, 'cc');
      }
      return false;
    }
    this.level = res.level;
    this.exp = res.exp;
    this.expRequired = res.expRequired;
    this.pendingBreakthrough = false;
    this.stats = res.stats;
    this.currentHp = this.getEffectiveMaxHp();
    this.playLevelUpRing();
    spawnFloatingText(
      this.scene,
      this.x,
      this.y - 58,
      `⚡ ĐỘT PHÁ: ${res.newRealm.realmName} · ${res.newRealm.subRealmName}!`,
      'levelup'
    );
    return true;
  }

  public setPreviewLevel(lv: number): void {
    this.level = lv;
    this.exp = 0n;
    this.expRequired = getExpRequiredForNextLevel(lv);
    this.pendingBreakthrough = false;
    this.stats = computeBaseStats(lv);
    this.currentHp = this.getEffectiveMaxHp();
  }

  private playLevelUpRing(): void {
    if (!this.scene.sys.isActive()) return;
    const ring = this.scene.add.circle(this.x, this.y, 24, 0xfde047, 0.25).setStrokeStyle(3, 0xf59e0b).setDepth(25);
    this.scene.tweens.add({
      targets: ring,
      scale: 3.2,
      alpha: 0,
      duration: 650,
      onComplete: () => ring.destroy(),
    });
  }

  public update(deltaMs: number, vx: number, vy: number): void {
    const now = Date.now();
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;

    if (this.stunUntil > now) {
      body.setVelocity(0, 0);
    } else {
      const len = Math.hypot(vx, vy);
      if (len > 0.05) {
        const nx = vx / Math.max(1, len);
        const ny = vy / Math.max(1, len);
        this.facingX = nx;
        this.facingY = ny;
        const spd = this.getMoveSpeed();
        body.setVelocity(nx * spd, ny * spd);
      } else {
        body.setVelocity(0, 0);
      }
    }

    this.mana = Math.min(this.maxMana, this.mana + (6 * deltaMs) / 1000);
    if (this.reloadUntil > 0 && now >= this.reloadUntil) {
      this.reloadUntil = 0;
      this.spiritArrows = 8;
      spawnFloatingText(this.scene, this.x, this.y - 36, 'NẠP ĐỦ 8 LINH TIỄN', 'cc');
    }

    this.weaponVisual.setPosition(this.x + this.facingX * 22, this.y + this.facingY * 14);
    this.nameLabel.setPosition(this.x, this.y - 40);
    this.auraCircle.setPosition(this.x, this.y);

    const wpnVisual = getWeaponTierVisual(this.weaponLine, this.equipment.weapon.upgradeLevel);
    if (this.ccImmuneUntil > now || this.isInBaoThe(now)) {
      this.auraCircle.setStrokeStyle(3, this.ccImmuneUntil > now ? 0xef4444 : 0xfde047, 0.9);
      this.auraCircle.setFillStyle(0xf59e0b, 0.14);
    } else if (this.shieldUntil > now && this.shieldHp > 0n) {
      this.auraCircle.setStrokeStyle(2.5, 0x38bdf8, 0.9);
      this.auraCircle.setFillStyle(0x38bdf8, 0.12);
    } else if (this.invulnUntil > now) {
      this.auraCircle.setStrokeStyle(2, 0x4ade80, 0.8);
      this.auraCircle.setFillStyle(0x4ade80, 0.1);
    } else if (wpnVisual.hasAura) {
      this.auraCircle.setStrokeStyle(1.5, wpnVisual.slashColorHex, 0.45);
      this.auraCircle.setFillStyle(wpnVisual.slashColorHex, 0.04);
    } else {
      this.auraCircle.setStrokeStyle(0, 0xfde047, 0);
      this.auraCircle.setFillStyle(0xf5c542, 0);
    }

    const showOrbit = this.weaponLine === 'tru_tien_tu_kiem' && this.isKiemTranActive(now);
    this.orbitAngle += (deltaMs / 1000) * 3.2;
    this.orbitingSwords.forEach((sw, idx) => {
      sw.setVisible(showOrbit);
      if (showOrbit) {
        const ang = this.orbitAngle + (idx * Math.PI) / 2;
        sw.setPosition(this.x + Math.cos(ang) * 44, this.y + Math.sin(ang) * 44);
        sw.setRotation(ang + Math.PI / 2);
      }
    });
  }
}
