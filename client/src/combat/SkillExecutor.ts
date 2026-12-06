import Phaser from 'phaser';
import {
  computeDamage,
  computeKimCoBonusBps,
  computeLifesteal,
  computeNoLienChauVanTienBps,
  computeTuKiemBonusBps,
  evaluateDefenseModifier,
  getWeaponTierVisual,
} from '@plka/shared';
import type { PlayerCharacter } from '../entities/PlayerCharacter';
import type { CombatTarget } from '../entities/CombatTarget';
import { spawnFloatingText } from './FloatingText';

export interface SkillExecutionCallbacks {
  onStartCooldown: (key: string, sec: number) => void;
  onTargetHit?: (targetId: string, skillId: string, damage: bigint, killed: boolean) => void;
  onTargetKilled?: (target: CombatTarget, counteredNoHit: boolean) => void;
  onStateChanged: () => void;
}

export class SkillExecutor {
  constructor(
    private scene: Phaser.Scene,
    private player: PlayerCharacter,
    private targets: CombatTarget[],
    private callbacks: SkillExecutionCallbacks
  ) {}

  private getCooldownFactor(): number {
    const baoTheMult = this.player.isInBaoThe() ? 0.8 : 1.0;
    const helmetRed = this.player.getEquipmentBonuses().helmetCooldownRedPct;
    return baoTheMult * (1 - helmetRed / 100);
  }

  private findTargetsInRadius(cx: number, cy: number, radius: number): CombatTarget[] {
    return this.targets.filter(
      (t) => t.isAlive && Phaser.Math.Distance.Between(cx, cy, t.x, t.y) <= radius
    );
  }

  private findNearestTarget(maxRange: number): CombatTarget | null {
    let best: CombatTarget | null = null;
    let bestDist = maxRange;
    for (const t of this.targets) {
      if (!t.isAlive) continue;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, t.x, t.y);
      if (d <= bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  private isHittingFromBehind(target: CombatTarget): boolean {
    const vx = this.player.x - target.x;
    const vy = this.player.y - target.y;
    const dot = vx * target.facingX + vy * target.facingY;
    return dot < -0.15;
  }

  private applySkillHit(
    target: CombatTarget,
    skillId: string,
    skillCoeffBps: bigint,
    bonusBps: bigint,
    isCrit = false,
    ignoreOneSuppression = false
  ): bigint {
    if (!target.isAlive) return 0n;

    const defMod = evaluateDefenseModifier({
      monsterId: target.monsterId,
      isStunned: target.isStunned(),
      isBurrowed: target.isBurrowed,
      isAirborne: target.isAirborne,
      hitFromBehind: this.isHittingFromBehind(target),
      skillId,
      stance: this.player.stance,
    });

    if (defMod.breakBurrow) {
      target.isBurrowed = false;
      target.syncVisuals();
    }
    if (defMod.countered) {
      target.wasCountered = true;
    }
    if (defMod.calloutText) {
      spawnFloatingText(
        this.scene,
        target.x,
        target.y - 46,
        defMod.calloutText,
        defMod.countered ? 'levelup' : 'cc'
      );
    }

    const effectiveBonusBps = (bonusBps * defMod.multiplierBps) / 10000n;

    const dmgRes = computeDamage({
      attackerLevel: this.player.level,
      targetLevel: target.level,
      skillCoeffBps,
      bonusMultiplierBps: effectiveBonusBps < 1000n ? 1000n : effectiveBonusBps,
      ignoreOneSuppression,
    });

    const dmg = BigInt(dmgRes.damagePerHit);
    const { killed, actualDamage } = target.takeDamage(dmg, isCrit);

    if (this.player.weaponLine === 'tru_tien_tu_kiem' && this.player.activeSword === 'luc_tien') {
      const healAmt = computeLifesteal(actualDamage, 5);
      this.player.heal(healAmt);
    }
    if (this.player.weaponLine === 'tru_tien_tu_kiem' && this.player.activeSword === 'ham_tien') {
      target.applyControl('slow', 2);
    }

    if (killed) {
      if (this.player.weaponLine === 'tru_tien_tu_kiem' && this.player.activeSword === 'tru_tien') {
        this.player.satKhiStacks = Math.min(10, this.player.satKhiStacks + 1);
      }
      this.player.gainExp(target.expReward);
      const counteredNoHit = target.wasCountered && !target.hasHitPlayer;
      this.callbacks.onTargetKilled?.(target, counteredNoHit);
    }

    this.callbacks.onTargetHit?.(target.id, skillId, actualDamage, killed);
    return actualDamage;
  }

  public executeBasicAttack(): void {
    const line = this.player.weaponLine;
    if (line === 'nhu_y_kim_co_bong') {
      this.kimCoBasic();
    } else if (line === 'no_lien_chau') {
      this.noLienChauBasic();
    } else {
      this.tuKiemBasic();
    }
    this.callbacks.onStateChanged();
  }

  public executeStanceOrReload(): void {
    const line = this.player.weaponLine;
    if (line === 'nhu_y_kim_co_bong') {
      this.player.stance = this.player.stance === 'tieu_tuong' ? 'dai_tuong' : 'tieu_tuong';
      this.player.refreshEquipmentVisuals();
      this.player.triggerStanceEquipmentEffects(this.player.stance);
      const isBig = this.player.stance === 'dai_tuong';
      if (isBig) {
        this.player.switchToBigBuffUntil = Date.now() + 5000;
      }
      const wave = this.scene.add
        .circle(this.player.x, this.player.y, 24, 0x000000, 0)
        .setStrokeStyle(3, 0xfde047)
        .setDepth(24);
      this.scene.tweens.add({
        targets: wave,
        radius: isBig ? 90 : 48,
        alpha: 0,
        duration: 300,
        onComplete: () => wave.destroy(),
      });
      this.callbacks.onStartCooldown('stance', 3 * this.getCooldownFactor());
    } else if (line === 'no_lien_chau') {
      if (!this.player.isReloading()) {
        this.player.spiritArrows = 0;
        this.player.reloadUntil = Date.now() + 2000;
        spawnFloatingText(this.scene, this.player.x, this.player.y - 36, 'Đang nạp Linh Tiễn (2s)...', 'cc');
        this.callbacks.onStartCooldown('stance', 2);
      }
    } else {
      const next = this.player.cycleSword();
      const names: Record<string, string> = {
        tru_tien: 'Tru Tiên (Hỏa)',
        luc_tien: 'Lục Tiên (Mộc)',
        ham_tien: 'Hãm Tiên (Thủy)',
        tuyet_tien: 'Tuyệt Tiên (Kim)',
      };
      spawnFloatingText(this.scene, this.player.x, this.player.y - 42, names[next], 'cc');
    }
    this.callbacks.onStateChanged();
  }

  public executeSkillSlot(slot: number): void {
    const line = this.player.weaponLine;
    if (line === 'nhu_y_kim_co_bong') {
      if (slot === 1) this.kimCoDinhHai();
      if (slot === 2) this.kimCoCanDauVan();
      if (slot === 3) this.kimCo72Bien();
      if (slot === 4) this.kimCoDaiNao();
    } else if (line === 'no_lien_chau') {
      if (slot === 1) this.noTamTinh();
      if (slot === 2) this.noThienCoKhoaMuc();
      if (slot === 3) this.noDiaVongTien();
      if (slot === 4) this.noVanTienOrGiangThe();
    } else {
      if (slot === 1) this.tuKiemActive1();
      if (slot === 2) this.tuKiemActive2();
      if (slot === 3) this.tuKiemUltimate();
      if (slot === 4) this.tuKiemActivateFormation();
    }
    this.callbacks.onStateChanged();
  }

  // ==================== NHƯ Ý KIM CÔ BỔNG ====================
  private kimCoBasic(): void {
    const isBig = this.player.stance === 'dai_tuong';
    const range = isBig ? 140 : 88;
    const hitStep = this.player.comboStep;
    const now = Date.now();
    const hasBigBuff = isBig && this.player.switchToBigBuffUntil > now;

    const bonusBps = computeKimCoBonusBps({
      stance: this.player.stance,
      hasSwitchToBigBuff: hasBigBuff,
      inBaoThe: this.player.isInBaoThe(now),
      comboHit: hitStep,
    });

    const tierSlash = getWeaponTierVisual(
      this.player.weaponLine,
      this.player.equipment.weapon.upgradeLevel
    ).slashColorHex;
    const color =
      this.player.equipment.weapon.upgradeLevel >= 2
        ? tierSlash
        : hitStep === 3
        ? 0xf59e0b
        : isBig
        ? 0xfbbf24
        : 0x2dd4bf;
    const slash = this.scene.add
      .circle(
        this.player.x + this.player.facingX * 26,
        this.player.y + this.player.facingY * 26,
        range * 0.65,
        color,
        0.22
      )
      .setStrokeStyle(3, color)
      .setDepth(24);
    this.scene.tweens.add({
      targets: slash,
      scale: { from: 0.7, to: 1.2 },
      alpha: 0,
      duration: 220,
      onComplete: () => slash.destroy(),
    });

    this.scene.tweens.add({
      targets: this.player.weaponVisual,
      angle: hitStep === 2 ? -110 : 110,
      duration: 120,
      yoyo: true,
      onComplete: () => this.player.weaponVisual.setAngle(0),
    });

    const hits = this.findTargetsInRadius(this.player.x, this.player.y, range);
    if (hits.length > 0) {
      if (hasBigBuff) this.player.switchToBigBuffUntil = 0;
      this.player.addFury(10);
      for (const t of hits) {
        this.applySkillHit(t, 'hoanh_tao_thien_quan', 10000n, bonusBps, hitStep === 3);
        if (hitStep === 3) t.knockUp();
      }
    }
    this.player.comboStep = hitStep === 3 ? 1 : ((hitStep + 1) as 1 | 2 | 3);
  }

  private kimCoDinhHai(): void {
    if (this.player.mana < 25) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 36, 'Không đủ Linh Lực!', 'cc');
      return;
    }
    this.player.mana -= 25;
    this.callbacks.onStartCooldown('s1', 14 * this.getCooldownFactor());

    const tx = this.player.x + this.player.facingX * 70;
    const ty = this.player.y + this.player.facingY * 70;
    const pillar = this.scene.add.rectangle(tx, ty - 40, 18, 90, 0xd97706).setStrokeStyle(2, 0xfde047).setDepth(25);
    const shock = this.scene.add.circle(tx, ty, 120, 0x2dd4bf, 0.2).setStrokeStyle(3, 0xf59e0b).setDepth(24);

    this.scene.tweens.add({
      targets: pillar,
      y: ty,
      duration: 180,
      onComplete: () => {
        this.scene.time.delayedCall(550, () => {
          if (pillar.scene) pillar.destroy();
        });
      },
    });
    this.scene.tweens.add({
      targets: shock,
      scale: 1.25,
      alpha: 0,
      duration: 450,
      onComplete: () => shock.destroy(),
    });

    const hits = this.findTargetsInRadius(tx, ty, 135);
    for (const t of hits) {
      t.applyControl('stun', 1.5);
      this.applySkillHit(t, 'dinh_hai_than_cham', 24000n, 10000n, true);
    }
  }

  private kimCoCanDauVan(): void {
    if (this.player.mana < 20) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 36, 'Không đủ Linh Lực!', 'cc');
      return;
    }
    this.player.mana -= 20;
    this.callbacks.onStartCooldown('s2', 12 * this.getCooldownFactor());

    const isBig = this.player.stance === 'dai_tuong';
    const radius = isBig ? 190 : 105;
    const dashX = Phaser.Math.Clamp(this.player.x + this.player.facingX * 110, 64, 1520);
    const dashY = Phaser.Math.Clamp(this.player.y + this.player.facingY * 110, 64, 890);

    const cloud = this.scene.add.ellipse(this.player.x, this.player.y + 16, 56, 26, 0x2dd4bf, 0.8).setDepth(19);
    this.scene.tweens.add({
      targets: cloud,
      x: dashX,
      y: dashY + 16,
      alpha: 0,
      duration: 280,
      onComplete: () => cloud.destroy(),
    });

    this.player.sprite.setPosition(dashX, dashY);
    const boom = this.scene.add.circle(dashX, dashY, radius, 0xf59e0b, 0.25).setStrokeStyle(3, 0xfde047).setDepth(24);
    this.scene.tweens.add({
      targets: boom,
      scale: 1.15,
      alpha: 0,
      duration: 380,
      onComplete: () => boom.destroy(),
    });

    for (const t of this.findTargetsInRadius(dashX, dashY, radius)) {
      this.applySkillHit(t, 'can_dau_van_phi_kich', 22000n, isBig ? 12000n : 10000n, isBig);
      t.knockUp();
    }
  }

  private kimCo72Bien(): void {
    if (this.player.mana < 45) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 36, 'Không đủ Linh Lực!', 'cc');
      return;
    }
    this.player.mana -= 45;
    this.callbacks.onStartCooldown('s3', 35 * this.getCooldownFactor());

    const clones: Phaser.GameObjects.Sprite[] = [];
    const offsets = [
      { dx: -52, dy: -36 },
      { dx: 52, dy: -36 },
      { dx: 0, dy: 56 },
    ];
    for (const o of offsets) {
      const c = this.scene.add
        .sprite(this.player.x + o.dx, this.player.y + o.dy, 'player_cultivator')
        .setTint(0xfde047)
        .setAlpha(0.65)
        .setDepth(19);
      clones.push(c);
    }

    let ticks = 0;
    const timer = this.scene.time.addEvent({
      delay: 1500,
      repeat: 4,
      callback: () => {
        if (!this.scene.sys.isActive()) return;
        ticks++;
        clones.forEach((c, idx) => {
          const tgt = this.findNearestTarget(260);
          if (tgt) {
            c.setPosition(tgt.x + (idx - 1) * 34, tgt.y + 20);
            this.applySkillHit(tgt, 'that_thap_nhi_bien', 4000n, 10000n, false);
          }
        });
        if (ticks >= 5) {
          clones.forEach((c) => c.scene && c.destroy());
        }
      },
    });
    this.scene.time.delayedCall(8000, () => {
      timer.remove(false);
      clones.forEach((c) => c.scene && c.destroy());
    });
  }

  private kimCoDaiNao(): void {
    if (this.player.mana < 80) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 36, 'Không đủ Linh Lực!', 'cc');
      return;
    }
    this.player.mana -= 80;
    this.player.ccImmuneUntil = Date.now() + 3200;
    this.callbacks.onStartCooldown('s4', 90 * this.getCooldownFactor());
    spawnFloatingText(this.scene, this.player.x, this.player.y - 54, 'MIỄN KHỐNG CHẾ!', 'levelup');

    for (let beat = 0; beat < 3; beat++) {
      this.scene.time.delayedCall(beat * 650, () => {
        if (!this.scene.sys.isActive()) return;
        const ring = this.scene.add
          .circle(this.player.x, this.player.y, 170, 0xef4444, 0.22)
          .setStrokeStyle(4, 0xfde047)
          .setDepth(25);
        this.scene.tweens.add({
          targets: ring,
          scale: 1.2,
          alpha: 0,
          duration: 400,
          onComplete: () => ring.destroy(),
        });
        for (const t of this.findTargetsInRadius(this.player.x, this.player.y, 185)) {
          this.applySkillHit(t, 'dai_nao_thien_cung', 15000n, 12500n, true);
        }
      });
    }
  }

  // ==================== NỎ LIÊN CHÂU ====================
  private spawnArrowProjectile(
    target: CombatTarget | null,
    angleOffsetRad: number,
    color: number,
    onHit: (t: CombatTarget) => void
  ): void {
    const baseAngle = target
      ? Math.atan2(target.y - this.player.y, target.x - this.player.x)
      : Math.atan2(this.player.facingY, this.player.facingX);
    const angle = baseAngle + angleOffsetRad;
    const bolt = this.scene.add
      .rectangle(this.player.x, this.player.y, 18, 4, color)
      .setRotation(angle)
      .setDepth(25);

    const endX = this.player.x + Math.cos(angle) * 320;
    const endY = this.player.y + Math.sin(angle) * 320;
    let resolved = false;

    this.scene.tweens.add({
      targets: bolt,
      x: target && angleOffsetRad === 0 ? target.x : endX,
      y: target && angleOffsetRad === 0 ? target.y : endY,
      duration: 210,
      onUpdate: () => {
        if (resolved) return;
        for (const t of this.targets) {
          if (t.isAlive && Phaser.Math.Distance.Between(bolt.x, bolt.y, t.x, t.y) < 34) {
            resolved = true;
            onHit(t);
            bolt.destroy();
            break;
          }
        }
      },
      onComplete: () => {
        if (!resolved && target && target.isAlive && angleOffsetRad === 0) {
          onHit(target);
        }
        if (bolt.scene) bolt.destroy();
      },
    });
  }

  private noLienChauBasic(): void {
    if (this.player.isReloading()) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 34, 'Đang nạp Linh Tiễn...', 'cc');
      return;
    }
    const target = this.findNearestTarget(360);
    const isGuaranteedCrit = this.player.lockCritUntil > Date.now();
    if (isGuaranteedCrit) this.player.lockCritUntil = 0;

    if (this.player.spiritArrows >= 8) {
      this.player.mana = Math.min(this.player.maxMana, this.player.mana + 20);
      this.spawnArrowProjectile(target, 0.08, 0xfde047, (t) => {
        this.applySkillHit(t, 'cao_lo_truyen_thua', 9000n, 10000n, true);
      });
    }

    for (let i = 0; i < 3; i++) {
      this.scene.time.delayedCall(i * 95, () => {
        if (!this.scene.sys.isActive()) return;
        this.spawnArrowProjectile(target, (i - 1) * 0.04, 0x2dd4bf, (t) => {
          const crit = isGuaranteedCrit && i === 0;
          this.applySkillHit(t, 'lien_chau_tat_xa', 6000n, crit ? 15000n : 10000n, crit);
          if (this.player.spiritArrows < 8) {
            this.player.spiritArrows += 1;
            this.callbacks.onStateChanged();
          }
        });
      });
    }
  }

  private noTamTinh(): void {
    if (this.player.isReloading() || this.player.spiritArrows < 3) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 34, 'Cần 3 Linh Tiễn!', 'cc');
      return;
    }
    this.player.spiritArrows -= 3;
    if (this.player.spiritArrows === 0) this.player.reloadUntil = Date.now() + 2000;
    this.callbacks.onStartCooldown('s1', 6);

    const target = this.findNearestTarget(360);
    for (const ang of [-0.22, 0, 0.22]) {
      this.spawnArrowProjectile(target, ang, 0x5eead4, (t) => {
        this.applySkillHit(t, 'tam_tinh_phan_anh', 9500n, 11500n, false);
      });
    }
  }

  private noThienCoKhoaMuc(): void {
    const target = this.findNearestTarget(380);
    if (!target) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 34, 'Không có mục tiêu trong tầm!', 'cc');
      return;
    }
    this.callbacks.onStartCooldown('s2', 12);
    const reticle = this.scene.add.circle(target.x, target.y, 44, 0x000000, 0).setStrokeStyle(2.5, 0xfde047).setDepth(26);
    this.scene.tweens.add({
      targets: reticle,
      radius: 18,
      duration: 1500,
      onComplete: () => {
        if (reticle.scene) reticle.destroy();
        if (!target.isAlive) return;
        target.applyControl('mark', 4);
        target.applyControl('slow', 3);
        this.player.lockCritUntil = Date.now() + 6000;
      },
    });
  }

  private noDiaVongTien(): void {
    if (this.player.isReloading() || this.player.spiritArrows < 2) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 34, 'Cần 2 Linh Tiễn!', 'cc');
      return;
    }
    this.player.spiritArrows -= 2;
    if (this.player.spiritArrows === 0) this.player.reloadUntil = Date.now() + 2000;
    this.callbacks.onStartCooldown('s3', 15);

    const target = this.findNearestTarget(360);
    const zx = target ? target.x : this.player.x + this.player.facingX * 140;
    const zy = target ? target.y : this.player.y + this.player.facingY * 140;
    const net = this.scene.add.circle(zx, zy, 95, 0x2dd4bf, 0.18).setStrokeStyle(2, 0x5eead4).setDepth(15);

    for (const t of this.findTargetsInRadius(zx, zy, 100)) {
      t.applyControl('root', 4);
    }

    let beat = 0;
    const timer = this.scene.time.addEvent({
      delay: 1000,
      repeat: 3,
      callback: () => {
        if (!this.scene.sys.isActive()) return;
        beat++;
        for (const t of this.findTargetsInRadius(zx, zy, 100)) {
          this.applySkillHit(t, 'dia_vong_tien', 6000n, 10000n, false);
        }
        if (beat >= 4 && net.scene) net.destroy();
      },
    });
    this.scene.time.delayedCall(4100, () => {
      timer.remove(false);
      if (net.scene) net.destroy();
    });
  }

  private noVanTienOrGiangThe(): void {
    if (this.player.spiritArrows <= 0) {
      this.callbacks.onStartCooldown('s4', 90);
      this.player.infiniteCrossbowUntil = Date.now() + 8000;
      this.player.reloadUntil = 0;
      this.player.spiritArrows = 8;
      spawnFloatingText(this.scene, this.player.x, this.player.y - 48, 'THẦN NỎ GIÁNG THẾ (8s)!', 'levelup');
      return;
    }
    const spent = Math.min(8, this.player.spiritArrows);
    this.player.spiritArrows = 0;
    this.player.reloadUntil = Date.now() + 2000;
    this.callbacks.onStartCooldown('s4', 40);

    const target = this.findNearestTarget(360);
    const zx = target ? target.x : this.player.x + this.player.facingX * 150;
    const zy = target ? target.y : this.player.y + this.player.facingY * 150;
    const waveBps = computeNoLienChauVanTienBps(64, spent);

    for (let i = 0; i < 5; i++) {
      this.scene.time.delayedCall(i * 220, () => {
        if (!this.scene.sys.isActive()) return;
        const rain = this.scene.add.circle(zx, zy, 120, 0x0d9488, 0.2).setStrokeStyle(2, 0xfde047).setDepth(24);
        this.scene.tweens.add({ targets: rain, alpha: 0, scale: 1.15, duration: 240, onComplete: () => rain.destroy() });
        for (const t of this.findTargetsInRadius(zx, zy, 125)) {
          this.applySkillHit(t, 'van_tien_quy_tong', waveBps, 10000n, i === 4);
        }
      });
    }
  }

  // ==================== TRU TIÊN TỨ KIẾM ====================
  private tuKiemBasic(): void {
    const color = this.player.computeWeaponColor();
    const slash = this.scene.add
      .circle(this.player.x + this.player.facingX * 30, this.player.y + this.player.facingY * 30, 56, color, 0.24)
      .setStrokeStyle(2.5, color)
      .setDepth(24);
    this.scene.tweens.add({ targets: slash, scale: 1.25, alpha: 0, duration: 200, onComplete: () => slash.destroy() });

    for (const t of this.findTargetsInRadius(this.player.x, this.player.y, 105)) {
      const bonus = computeTuKiemBonusBps({
        swordId: this.player.activeSword,
        satKhiStacks: this.player.satKhiStacks,
        targetHpPct: t.getHpPct(),
        isCrit: false,
        targetArmorShred: t.isArmorShredded(),
      });
      this.applySkillHit(t, 'tu_kiem_basic', 10000n, bonus, false);
    }
  }

  private tuKiemActive1(): void {
    const sword = this.player.activeSword;
    this.callbacks.onStartCooldown('s1', 7);
    const color = this.player.computeWeaponColor();
    const fx = this.scene.add.circle(this.player.x, this.player.y, 120, color, 0.22).setStrokeStyle(3, color).setDepth(24);
    this.scene.tweens.add({ targets: fx, scale: 1.2, alpha: 0, duration: 300, onComplete: () => fx.destroy() });

    for (const t of this.findTargetsInRadius(this.player.x, this.player.y, 130)) {
      const bonus = computeTuKiemBonusBps({
        swordId: sword,
        satKhiStacks: this.player.satKhiStacks,
        targetHpPct: t.getHpPct(),
        isCrit: false,
        targetArmorShred: t.isArmorShredded(),
      });
      this.applySkillHit(t, `${sword}_active1`, 19000n, bonus, false);
      if (sword === 'ham_tien') t.applyControl('slow', 4);
    }
  }

  private tuKiemActive2(): void {
    const sword = this.player.activeSword;
    this.callbacks.onStartCooldown('s2', 12);
    const target = this.findNearestTarget(240);
    if (!target) {
      spawnFloatingText(this.scene, this.player.x, this.player.y - 34, 'Không có mục tiêu!', 'cc');
      return;
    }
    if (sword === 'luc_tien') target.applyControl('root', 1.5);
    if (sword === 'ham_tien') target.applyControl('stun', 2);
    if (sword === 'tuyet_tien') target.applyControl('armor_shred', 6);

    const bonus = computeTuKiemBonusBps({
      swordId: sword,
      satKhiStacks: this.player.satKhiStacks,
      targetHpPct: target.getHpPct(),
      isCrit: sword === 'tuyet_tien',
      targetArmorShred: target.isArmorShredded(),
    });
    this.applySkillHit(target, `${sword}_active2`, 22000n, bonus, sword === 'tuyet_tien');
  }

  private tuKiemUltimate(): void {
    const sword = this.player.activeSword;
    this.callbacks.onStartCooldown('s3', 40);

    if (sword === 'ham_tien') {
      for (const t of this.findTargetsInRadius(this.player.x, this.player.y, 260)) {
        t.pullToward(this.player.x, this.player.y, 0.65);
        t.applyControl('stun', 1.5);
        this.applySkillHit(t, 'ham_tien_dai_tran', 28000n, 10000n, true);
      }
      return;
    }

    if (sword === 'tuyet_tien') {
      const target = this.findNearestTarget(280);
      if (target) {
        const bonus = computeTuKiemBonusBps({
          swordId: 'tuyet_tien',
          satKhiStacks: 0,
          targetHpPct: target.getHpPct(),
          isCrit: true,
          targetArmorShred: target.isArmorShredded(),
        });
        spawnFloatingText(this.scene, target.x, target.y - 48, 'TUYỆT TIÊN DIỆT THẾ!', 'levelup');
        this.applySkillHit(target, 'tuyet_tien_diet_the', 42000n, bonus, true, true);
      }
      return;
    }

    for (const t of this.findTargetsInRadius(this.player.x, this.player.y, 170)) {
      const bonus = computeTuKiemBonusBps({
        swordId: sword,
        satKhiStacks: this.player.satKhiStacks,
        targetHpPct: t.getHpPct(),
        isCrit: true,
        targetArmorShred: t.isArmorShredded(),
      });
      this.applySkillHit(t, `${sword}_ultimate`, 34000n, bonus, true);
      if (sword === 'luc_tien') {
        this.player.heal(BigInt(this.player.stats.atk) * 2n);
      }
    }
  }

  private tuKiemActivateFormation(): void {
    this.callbacks.onStartCooldown('s4', 45);
    this.player.kiemTranUntil = Date.now() + 10000;
    spawnFloatingText(this.scene, this.player.x, this.player.y - 54, 'TRU TIÊN KIẾM TRẬN!', 'levelup');

    const order: Array<{ id: string; coeff: bigint }> = [
      { id: 'tru_tien', coeff: 14000n },
      { id: 'luc_tien', coeff: 12000n },
      { id: 'ham_tien', coeff: 12000n },
      { id: 'tuyet_tien', coeff: 16000n },
    ];
    for (let wave = 0; wave < 4; wave++) {
      this.scene.time.delayedCall(wave * 1500, () => {
        if (!this.scene.sys.isActive()) return;
        const t = this.findNearestTarget(240);
        if (t) {
          this.applySkillHit(t, `kiem_tran_${order[wave].id}`, order[wave].coeff, 12000n, wave === 3);
        }
      });
    }
  }
}
