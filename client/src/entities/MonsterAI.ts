import Phaser from 'phaser';
import { computeDamage } from '@plka/shared';
import { CombatTarget, type CombatTargetOptions } from './CombatTarget';
import type { PlayerCharacter } from './PlayerCharacter';
import { spawnFloatingText } from '../combat/FloatingText';

type AiState = 'PATROL' | 'CHASE' | 'ATTACK' | 'RETURN';

export interface MonsterEntityCallbacks {
  onPlayerDamaged: (died: boolean) => void;
  onSpawnFirePool: (x: number, y: number, monsterLevel: number) => void;
  onSummonMinion: (monsterId: string, x: number, y: number) => void;
  onBossPhaseChanged?: (phase: number, bossName: string) => void;
}

export class MonsterEntity extends CombatTarget {
  private aiState: AiState = 'PATROL';
  private patrolTarget: { x: number; y: number };
  private attackCooldownUntil = 0;
  private specialCooldownUntil = 0;
  private isTelegraphing = false;
  private bossPhase = 1;
  private packSlotIndex: number;
  private worldW: number;
  private worldH: number;

  constructor(
    scene: Phaser.Scene,
    opts: CombatTargetOptions & { packSlotIndex?: number; worldW: number; worldH: number },
    private callbacks: MonsterEntityCallbacks
  ) {
    super(scene, opts);
    this.packSlotIndex = opts.packSlotIndex ?? 0;
    this.worldW = opts.worldW;
    this.worldH = opts.worldH;
    this.patrolTarget = { x: opts.x, y: opts.y };
  }

  public getBossPhase(): number {
    return this.bossPhase;
  }

  public override respawn(): void {
    super.respawn();
    this.aiState = 'PATROL';
    this.bossPhase = 1;
    this.isTelegraphing = false;
    this.attackCooldownUntil = 0;
    this.specialCooldownUntil = 0;
  }

  protected override die(): void {
    if (this.monsterId === 'hoa_diem_yeu') {
      this.callbacks.onSpawnFirePool(this.x, this.y, this.level);
    }
    super.die();
  }

  private dealMonsterDamage(
    player: PlayerCharacter,
    skillCoeffBps: bigint,
    opts?: { stunSec?: number; pushForce?: number }
  ): void {
    const res = computeDamage({
      attackerLevel: this.level,
      targetLevel: player.level,
      skillCoeffBps,
    });
    let pushX = 0;
    let pushY = 0;
    if (opts?.pushForce) {
      const ang = Math.atan2(player.y - this.y, player.x - this.x);
      pushX = Math.cos(ang) * opts.pushForce;
      pushY = Math.sin(ang) * opts.pushForce;
    }
    const { tookHit, died } = player.takeDamage(BigInt(res.damagePerHit), {
      stunSec: opts?.stunSec,
      pushX,
      pushY,
      worldW: this.worldW,
      worldH: this.worldH,
    });
    if (tookHit) {
      this.hasHitPlayer = true;
      this.callbacks.onPlayerDamaged(died);
    }
  }

  private runMeleeTelegraph(
    player: PlayerCharacter,
    windupMs: number,
    radius: number,
    coeffBps: bigint,
    color = 0xef4444,
    stunSec = 0
  ): void {
    if (this.isTelegraphing || !this.isAlive) return;
    this.isTelegraphing = true;
    const warn = this.scene.add
      .circle(this.x, this.y, radius, color, 0.16)
      .setStrokeStyle(2, color)
      .setDepth(14);

    this.scene.time.delayedCall(windupMs, () => {
      if (warn.scene) warn.destroy();
      this.isTelegraphing = false;
      if (!this.scene.sys.isActive() || !this.isAlive || this.isStunned()) return;
      const dist = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
      if (dist <= radius + 12) {
        this.dealMonsterDamage(player, coeffBps, { stunSec });
      }
    });
  }

  private triggerSpecialMechanics(player: PlayerCharacter, now: number, dist: number): void {
    if (now < this.specialCooldownUntil || this.isTelegraphing) return;

    // Quái Sa Yêu Thủy Quái: ẩn cát & nhô lên đánh lén
    if (this.monsterId === 'sa_yeu_thuy_quai') {
      this.specialCooldownUntil = now + 7500;
      this.isBurrowed = true;
      this.syncVisuals();
      this.scene.time.delayedCall(2400, () => {
        if (!this.scene.sys.isActive() || !this.isAlive) return;
        this.isBurrowed = false;
        const tx = Phaser.Math.Clamp(player.x + (Math.random() - 0.5) * 40, 48, this.worldW - 48);
        const ty = Phaser.Math.Clamp(player.y + (Math.random() - 0.5) * 40, 48, this.worldH - 48);
        this.setPosition(tx, ty);
        this.runMeleeTelegraph(player, 450, 75, 11500n, 0x2dd4bf);
      });
      return;
    }

    // Tinh anh Kim Sí Đại Bàng: bay cao rồi lao bổ nhào
    if (this.monsterId === 'kim_si_dai_bang' && dist < 340) {
      this.specialCooldownUntil = now + 7000;
      this.isAirborne = true;
      this.syncVisuals();
      const targetX = player.x;
      const targetY = player.y;
      const marker = this.scene.add
        .circle(targetX, targetY, 54, 0xf59e0b, 0.2)
        .setStrokeStyle(2, 0xef4444)
        .setDepth(14);

      this.scene.time.delayedCall(1200, () => {
        if (marker.scene) marker.destroy();
        if (!this.scene.sys.isActive() || !this.isAlive) return;
        this.isAirborne = false;
        this.setPosition(targetX, targetY);
        this.syncVisuals();
        if (Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) <= 68) {
          this.dealMonsterDamage(player, 13000n);
        }
      });
      return;
    }

    // ==================== 3 BOSS KHU VỰC (ĐA GIAI ĐOẠN) ====================
    if (this.monsterId === 'hac_phong_dai_vuong') {
      const hpPct = this.getHpPct();
      if (this.bossPhase === 1 && hpPct <= 55) {
        this.bossPhase = 2;
        this.callbacks.onBossPhaseChanged?.(2, this.name);
        spawnFloatingText(this.scene, this.x, this.y - 54, 'GIAI ĐOẠN 2: CUỒNG NỘ!', 'levelup');
      }

      if (this.bossPhase === 2) {
        this.specialCooldownUntil = now + 8000;
        spawnFloatingText(this.scene, this.x, this.y - 44, '⚠ CHOÁNG DIỆN RỘNG!', 'crit');
        this.runMeleeTelegraph(player, 1150, 210, 15000n, 0xf59e0b, 2);
      } else {
        this.specialCooldownUntil = now + 11000;
        spawnFloatingText(this.scene, this.x, this.y - 44, 'TRIỆU HỒI HẮC HÙNG!', 'cc');
        this.callbacks.onSummonMinion('hac_hung_tinh', this.x - 110, this.y + 40);
      }
      return;
    }

    if (this.monsterId === 'kim_si_dai_bang_vuong') {
      const hpPct = this.getHpPct();
      if (this.bossPhase === 1 && hpPct <= 60) {
        this.bossPhase = 2;
        this.callbacks.onBossPhaseChanged?.(2, this.name);
        spawnFloatingText(this.scene, this.x, this.y - 54, 'GIAI ĐOẠN 2: BÃO TỐ KIM SÍ!', 'levelup');
      }

      this.specialCooldownUntil = now + 6500;
      if (this.bossPhase === 2) {
        spawnFloatingText(this.scene, this.x, this.y - 44, '🌪 GIÓ CUỐN ĐẨY LÙI!', 'cc');
        const ring = this.scene.add.circle(this.x, this.y, 220, 0xfde047, 0.14).setStrokeStyle(3, 0xf59e0b).setDepth(14);
        this.scene.tweens.add({ targets: ring, scale: 1.3, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
        this.dealMonsterDamage(player, 12000n, { pushForce: 150 });
      } else {
        // Bay lượn vòng tròn
        const ang = Math.random() * Math.PI * 2;
        this.setPosition(
          Phaser.Math.Clamp(this.homeX + Math.cos(ang) * 180, 90, this.worldW - 90),
          Phaser.Math.Clamp(this.homeY + Math.sin(ang) * 120, 90, this.worldH - 90)
        );
      }
      return;
    }

    if (this.monsterId === 'dong_hai_long_vuong') {
      const hpPct = this.getHpPct();
      if (this.bossPhase === 1 && hpPct <= 50) {
        this.bossPhase = 2;
        this.callbacks.onBossPhaseChanged?.(2, this.name);
        spawnFloatingText(this.scene, this.x, this.y - 54, 'GIAI ĐOẠN 2: LONG CUNG CUỒNG TRIỀU!', 'levelup');
      }

      if (this.bossPhase === 2) {
        this.specialCooldownUntil = now + 7500;
        spawnFloatingText(this.scene, this.x, this.y - 44, '🌊 SÓNG THẦN ĐẠI DƯƠNG!', 'cc');
        this.runMeleeTelegraph(player, 1000, 230, 14500n, 0x06b6d4);
      } else {
        this.specialCooldownUntil = now + 11500;
        spawnFloatingText(this.scene, this.x, this.y - 44, 'TRIỆU HỒI GIẢI TƯỚNG!', 'cc');
        this.callbacks.onSummonMinion('ha_binh_giai_tuong', this.x + 110, this.y + 40);
      }
    }
  }

  public updateAi(deltaMs: number, player: PlayerCharacter): void {
    super.update();
    if (!this.isAlive) return;

    const now = Date.now();
    if (this.isStunned(now)) return;

    const distToPlayer = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    const distToHome = Phaser.Math.Distance.Between(this.x, this.y, this.homeX, this.homeY);
    const detectRange = this.isBoss ? 540 : 300;
    const leashRange = this.isBoss ? 680 : 460;
    const attackRange = this.isBoss ? 96 : 64;

    if (distToHome > leashRange) {
      this.aiState = 'RETURN';
    } else if (distToPlayer <= attackRange) {
      this.aiState = 'ATTACK';
    } else if (distToPlayer <= detectRange) {
      this.aiState = 'CHASE';
    } else if (this.aiState !== 'RETURN') {
      this.aiState = 'PATROL';
    }

    // Luôn xoay hướng mặt về phía người chơi khi chiến đấu (quan trọng cho Mai Cua Giải Tướng)
    if (this.aiState === 'CHASE' || this.aiState === 'ATTACK') {
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const len = Math.hypot(dx, dy) || 1;
      this.facingX = dx / len;
      this.facingY = dy / len;
      this.triggerSpecialMechanics(player, now, distToPlayer);
    }

    if (this.aiState === 'ATTACK') {
      if (now >= this.attackCooldownUntil && !this.isTelegraphing && !this.isAirborne) {
        const cdMs = this.monsterId === 'hac_hung_tinh' ? 2400 : 1700;
        const windup = this.monsterId === 'hac_hung_tinh' ? 900 : 620;
        const coeff = this.monsterId === 'hac_hung_tinh' ? 14000n : 10000n;
        this.attackCooldownUntil = now + cdMs;
        this.runMeleeTelegraph(player, windup, attackRange + 14, coeff);
      }
      return;
    }

    if (this.isRooted(now) || this.isTelegraphing) return;

    let moveSpeed = this.isBoss ? 115 : this.monsterId === 'yeu_lang' ? 148 : 112;
    if (this.isSlowed(now)) moveSpeed *= 0.6;

    let tx = this.x;
    let ty = this.y;

    if (this.aiState === 'RETURN') {
      tx = this.homeX;
      ty = this.homeY;
      if (distToHome < 24) {
        this.aiState = 'PATROL';
        this.currentHp = this.maxHp;
      }
    } else if (this.aiState === 'CHASE') {
      // Yêu Lang đi theo đàn 5 con bao vây theo góc khác nhau
      if (this.monsterId === 'yeu_lang') {
        const ang = (this.packSlotIndex * Math.PI * 2) / 5;
        tx = player.x + Math.cos(ang) * 44;
        ty = player.y + Math.sin(ang) * 44;
      } else {
        tx = player.x;
        ty = player.y;
      }
    } else {
      // PATROL
      if (Phaser.Math.Distance.Between(this.x, this.y, this.patrolTarget.x, this.patrolTarget.y) < 16) {
        const ang = Math.random() * Math.PI * 2;
        const r = 45 + Math.random() * 70;
        this.patrolTarget = {
          x: Phaser.Math.Clamp(this.homeX + Math.cos(ang) * r, 56, this.worldW - 56),
          y: Phaser.Math.Clamp(this.homeY + Math.sin(ang) * r, 56, this.worldH - 56),
        };
      }
      tx = this.patrolTarget.x;
      ty = this.patrolTarget.y;
      moveSpeed *= 0.52;
    }

    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 2) {
      const step = (moveSpeed * deltaMs) / 1000;
      const nx = Phaser.Math.Clamp(this.x + (dx / dist) * step, 42, this.worldW - 42);
      const ny = Phaser.Math.Clamp(this.y + (dy / dist) * step, 42, this.worldH - 42);
      this.setPosition(nx, ny);
    }
  }
}
