import Phaser from 'phaser';
import { Client, type Room } from 'colyseus.js';
import { mapsConfig, type WeaponLineId } from '@plka/shared';
import { VirtualJoystick } from '../ui/VirtualJoystick';
import { HudOverlay } from '../ui/HudOverlay';
import { PlayerCharacter } from '../entities/PlayerCharacter';
import { CombatTarget } from '../entities/CombatTarget';
import { SkillExecutor } from '../combat/SkillExecutor';
import type { SessionBootConfig } from './TitleScene';

interface RemoteEntity {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

export class ThienCungScene extends Phaser.Scene {
  private playerChar!: PlayerCharacter;
  private targets: CombatTarget[] = [];
  private skillExecutor!: SkillExecutor;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private joystick!: VirtualJoystick;
  private hud!: HudOverlay;

  private initName = 'Tôn Hành Giả';
  private initWeaponLine: WeaponLineId = 'nhu_y_kim_co_bong';
  private initLevel = 1;

  private readonly worldWidth = 1280;
  private readonly worldHeight = 720;
  private room: Room | null = null;
  private remotes = new Map<string, RemoteEntity>();
  private lastNetSent = 0;

  private portalHintText!: Phaser.GameObjects.Text;
  private portalsData: Array<{ id: string; label: string; x: number; y: number; minLevel: number }> = [];

  constructor() {
    super('ThienCungScene');
  }

  init(data?: SessionBootConfig): void {
    if (data) {
      this.initName = data.playerName;
      this.initWeaponLine = data.weaponLine;
      this.initLevel = data.level;
    }
  }

  create(): void {
    this.physics.world.setBounds(48, 48, this.worldWidth - 96, this.worldHeight - 96);
    this.cameras.main.setBounds(0, 0, this.worldWidth, this.worldHeight);

    const bg = this.add.image(this.worldWidth / 2, this.worldHeight / 2, 'map_thien_cung');
    bg.setDisplaySize(this.worldWidth, this.worldHeight);

    // Điểm Lò Rèn trung tâm Thiên Cung
    const forgeAura = this.add.image(640, 320, 'forge_aura').setAlpha(0.75);
    this.tweens.add({
      targets: forgeAura,
      scale: { from: 0.92, to: 1.12 },
      alpha: { from: 0.5, to: 0.9 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
    });
    this.add
      .text(640, 270, '⚒ Lò Rèn Thần Khí', {
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fde047',
        backgroundColor: 'rgba(11,18,32,0.75)',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5);

    // 6 Cổng Dịch Chuyển
    const thienCung = mapsConfig.coreMaps.find((m) => m.id === 'thien_cung');
    this.portalsData = (thienCung?.portals ?? []).map((p) => ({
      id: p.id,
      label: p.label,
      x: p.x,
      y: p.y,
      minLevel: p.minLevel ?? 1,
    }));

    for (const portal of this.portalsData) {
      const ring = this.add.image(portal.x, portal.y, 'portal_ring');
      this.tweens.add({ targets: ring, angle: 360, duration: 6000, repeat: -1 });
      this.add
        .text(portal.x, portal.y + 38, `${portal.label} (Lv.${portal.minLevel}+)`, {
          fontSize: '11px',
          color: '#5eead4',
          backgroundColor: 'rgba(11,18,32,0.75)',
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5);
    }

    // Nhân vật chính
    const spawnX = thienCung?.spawnPoint.x ?? 640;
    const spawnY = thienCung?.spawnPoint.y ?? 420;
    this.playerChar = new PlayerCharacter(this, {
      name: this.initName,
      level: this.initLevel,
      weaponLine: this.initWeaponLine,
      x: spawnX,
      y: spawnY,
    });

    // Bãi Luyện Công Thiên Cung: 3 Khôi Lỗi để thử nghiệm 3 tuyến kỹ năng, áp chế & EXP
    this.targets = [
      new CombatTarget(this, {
        id: 'dummy_luyen_khi',
        name: 'Khôi Lỗi Luyện Khí',
        level: 1,
        x: 460,
        y: 220,
        expReward: 120n,
        tint: 0x0f766e,
      }),
      new CombatTarget(this, {
        id: 'dummy_truc_co',
        name: 'Khôi Lỗi Trúc Cơ',
        level: 14,
        x: 640,
        y: 180,
        expReward: 650n,
        tint: 0xb45309,
      }),
      new CombatTarget(this, {
        id: 'dummy_ket_dan',
        name: 'Khôi Lỗi Kết Đan',
        level: 51,
        x: 820,
        y: 220,
        expReward: 2400n,
        tint: 0x7e22ce,
      }),
    ];

    this.portalHintText = this.add
      .text(spawnX, spawnY + 46, '', {
        fontSize: '12px',
        color: '#2dd4bf',
        backgroundColor: 'rgba(11,18,32,0.85)',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(30)
      .setVisible(false);

    this.cameras.main.startFollow(this.playerChar.sprite, true, 0.12, 0.12);

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = this.input.keyboard.addKeys('W,A,S,D') as Record<
        'W' | 'A' | 'S' | 'D',
        Phaser.Input.Keyboard.Key
      >;
    }
    this.joystick = new VirtualJoystick(this);

    const uiRoot = document.getElementById('ui-overlay')!;
    this.hud = new HudOverlay(uiRoot, this.buildHudSnapshot(false), {
      onBasicAttack: () => this.skillExecutor.executeBasicAttack(),
      onToggleStance: () => this.skillExecutor.executeStanceOrReload(),
      onCastSkill: (slot) => {
        const key = `s${slot}`;
        if (!this.hud.isOnCooldown(key)) {
          this.skillExecutor.executeSkillSlot(slot);
        }
      },
      onBreakthrough: () => {
        if (this.playerChar.attemptBreakthrough()) {
          this.room?.send('request_breakthrough', {});
          this.syncHud();
        }
      },
      onWeaponLineChange: (line) => {
        this.playerChar.setWeaponLine(line);
        this.syncHud();
      },
      onLevelPreviewChange: (lv) => {
        this.playerChar.setPreviewLevel(lv);
        this.syncHud();
      },
    });

    this.skillExecutor = new SkillExecutor(this, this.playerChar, this.targets, {
      onStartCooldown: (key, sec) => this.hud.startCooldown(key, sec),
      onTargetHit: (targetId, skillId) => {
        this.room?.send('attack_dummy', { targetId, skillId });
      },
      onStateChanged: () => this.syncHud(),
    });

    this.connectMultiplayer();
  }

  private buildHudSnapshot(online: boolean) {
    const line = this.playerChar.weaponLine;
    const resourceLabel =
      line === 'nhu_y_kim_co_bong'
        ? 'Chiến Ý'
        : line === 'no_lien_chau'
        ? 'Linh Tiễn'
        : 'Linh Lực';
    const resourceCurrent =
      line === 'nhu_y_kim_co_bong'
        ? this.playerChar.fury
        : line === 'no_lien_chau'
        ? this.playerChar.spiritArrows
        : Math.floor(this.playerChar.mana);
    const resourceMax = line === 'no_lien_chau' ? 8 : 100;

    return {
      name: this.playerChar.name,
      level: this.playerChar.level,
      exp: this.playerChar.exp,
      expRequired: this.playerChar.expRequired,
      pendingBreakthrough: this.playerChar.pendingBreakthrough,
      weaponLine: this.playerChar.weaponLine,
      stance: this.playerChar.stance,
      activeSword: this.playerChar.activeSword,
      hpCurrent: this.playerChar.currentHp,
      resourceLabel,
      resourceCurrent,
      resourceMax,
      inBaoThe: this.playerChar.isInBaoThe(),
      satKhiStacks: this.playerChar.satKhiStacks,
      online,
      bossRunsRemaining: 3,
      gold: '1.000',
    };
  }

  private syncHud(): void {
    this.hud?.updateState(this.buildHudSnapshot(Boolean(this.room)));
  }

  private async connectMultiplayer(): Promise<void> {
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:2567';
    try {
      const client = new Client(wsUrl);
      this.room = await client.joinOrCreate('thien_cung', {
        name: this.playerChar.name,
        level: this.playerChar.level,
        weaponLine: this.playerChar.weaponLine,
        stance: this.playerChar.stance,
      });
      this.syncHud();

      this.room.state.players.onAdd((playerState: any, sessionId: string) => {
        if (sessionId === this.room?.sessionId) return;
        const sprite = this.add
          .sprite(playerState.x, playerState.y, 'player_cultivator')
          .setAlpha(0.88)
          .setDepth(18);
        const label = this.add
          .text(playerState.x, playerState.y - 40, `${playerState.name} (Lv.${playerState.level})`, {
            fontSize: '11px',
            color: '#93c5fd',
            backgroundColor: 'rgba(11,18,32,0.65)',
            padding: { x: 5, y: 2 },
          })
          .setOrigin(0.5)
          .setDepth(19);
        const remote: RemoteEntity = {
          sprite,
          label,
          targetX: playerState.x,
          targetY: playerState.y,
        };
        this.remotes.set(sessionId, remote);
        playerState.onChange(() => {
          remote.targetX = playerState.x;
          remote.targetY = playerState.y;
        });
      });

      this.room.state.players.onRemove((_p: any, sessionId: string) => {
        const r = this.remotes.get(sessionId);
        if (r) {
          r.sprite.destroy();
          r.label.destroy();
          this.remotes.delete(sessionId);
        }
      });
    } catch {
      this.syncHud();
    }
  }

  update(_time: number, delta: number): void {
    let vx = this.joystick.vector.x;
    let vy = this.joystick.vector.y;

    if (this.cursors && this.wasd) {
      if (this.cursors.left.isDown || this.wasd.A.isDown) vx -= 1;
      if (this.cursors.right.isDown || this.wasd.D.isDown) vx += 1;
      if (this.cursors.up.isDown || this.wasd.W.isDown) vy -= 1;
      if (this.cursors.down.isDown || this.wasd.S.isDown) vy += 1;
    }

    this.playerChar.update(delta, vx, vy);
    for (const t of this.targets) t.update();

    let nearHint = '';
    if (Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, 640, 320) < 76) {
      nearHint = 'Lò Rèn Thần Khí (Mở khóa ở Giai đoạn 6)';
    } else {
      for (const p of this.portalsData) {
        if (Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, p.x, p.y) < 58) {
          nearHint = `Cổng: ${p.label} · Đề nghị Lv.${p.minLevel}+ (Mở ở Giai đoạn 4)`;
          break;
        }
      }
    }

    if (nearHint) {
      this.portalHintText
        .setText(nearHint)
        .setPosition(this.playerChar.x, this.playerChar.y + 48)
        .setVisible(true);
    } else {
      this.portalHintText.setVisible(false);
    }

    const lerpFactor = Math.min(1, (delta / 1000) * 12);
    for (const remote of this.remotes.values()) {
      remote.sprite.x = Phaser.Math.Linear(remote.sprite.x, remote.targetX, lerpFactor);
      remote.sprite.y = Phaser.Math.Linear(remote.sprite.y, remote.targetY, lerpFactor);
      remote.label.setPosition(remote.sprite.x, remote.sprite.y - 40);
    }

    const now = performance.now();
    if (this.room && now - this.lastNetSent > 66) {
      this.lastNetSent = now;
      this.room.send('move', {
        x: Math.round(this.playerChar.x),
        y: Math.round(this.playerChar.y),
      });
    }
  }

  shutdown(): void {
    this.joystick?.destroy();
    this.hud?.destroy();
    this.room?.leave();
  }
}
