import Phaser from 'phaser';
import { Client, type Room } from 'colyseus.js';
import {
  computeBaseStats,
  mapsConfig,
  type StaffStance,
  type WeaponLineId,
} from '@plka/shared';
import { VirtualJoystick } from '../ui/VirtualJoystick';
import { HudOverlay } from '../ui/HudOverlay';
import type { SessionBootConfig } from './TitleScene';

interface RemoteEntity {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

export class ThienCungScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private weaponVisual!: Phaser.GameObjects.Rectangle;
  private playerLabel!: Phaser.GameObjects.Text;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private joystick!: VirtualJoystick;
  private hud!: HudOverlay;

  private playerName = 'Tôn Hành Giả';
  private weaponLine: WeaponLineId = 'nhu_y_kim_co_bong';
  private stance: StaffStance = 'tieu_tuong';
  private level = 1;
  private spiritArrows = 8;
  private fury = 0;
  private mana = 100;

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
      this.playerName = data.playerName;
      this.weaponLine = data.weaponLine;
      this.level = data.level;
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

    // 6 Cổng Dịch Chuyển đọc từ shared/configs/maps.json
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
      this.tweens.add({
        targets: ring,
        angle: 360,
        duration: 6000,
        repeat: -1,
      });
      this.add
        .text(portal.x, portal.y + 38, `${portal.label} (Lv.${portal.minLevel}+)`, {
          fontSize: '11px',
          color: '#5eead4',
          backgroundColor: 'rgba(11,18,32,0.75)',
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5);
    }

    // Nhân vật chính ở giữa bản đồ
    const spawnX = thienCung?.spawnPoint.x ?? 640;
    const spawnY = thienCung?.spawnPoint.y ?? 420;
    this.player = this.physics.add.sprite(spawnX, spawnY, 'player_cultivator').setDepth(20);
    (this.player.body as Phaser.Physics.Arcade.Body).setCollideWorldBounds(true);

    // Vũ khí hiển thị cạnh nhân vật (thay đổi theo Pháp Tướng / tuyến vũ khí)
    this.weaponVisual = this.add
      .rectangle(spawnX + 22, spawnY, 8, 44, this.getWeaponColor())
      .setStrokeStyle(1.5, 0xfde047)
      .setDepth(21);

    this.playerLabel = this.add
      .text(spawnX, spawnY - 40, this.playerName, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: 'rgba(11,18,32,0.65)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(22);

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

    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);

    // Input bàn phím + Joystick ảo
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = this.input.keyboard.addKeys('W,A,S,D') as Record<
        'W' | 'A' | 'S' | 'D',
        Phaser.Input.Keyboard.Key
      >;
    }
    this.joystick = new VirtualJoystick(this);

    const uiRoot = document.getElementById('ui-overlay')!;
    const stats = computeBaseStats(this.level);
    this.hud = new HudOverlay(
      uiRoot,
      {
        name: this.playerName,
        level: this.level,
        weaponLine: this.weaponLine,
        stance: this.stance,
        hpCurrent: BigInt(stats.hp),
        resourceLabel: this.getResourceLabel(),
        resourceCurrent: this.getResourceCurrent(),
        resourceMax: this.getResourceMax(),
        expPct: 35,
        online: false,
        bossRunsRemaining: 3,
        gold: '1.000',
      },
      {
        onBasicAttack: () => this.performBasicAttack(),
        onToggleStance: () => this.performToggleStance(),
        onCastSkill: (slot) => this.performSkill(slot),
        onLevelPreviewChange: (lv) => {
          this.level = lv;
        },
      }
    );

    this.connectMultiplayer();
  }

  private getWeaponColor(): number {
    if (this.weaponLine === 'nhu_y_kim_co_bong') return 0x991b1b;
    if (this.weaponLine === 'no_lien_chau') return 0x0d9488;
    return 0x7c3aed;
  }

  private getResourceLabel(): string {
    if (this.weaponLine === 'nhu_y_kim_co_bong') return 'Chiến Ý';
    if (this.weaponLine === 'no_lien_chau') return 'Linh Tiễn';
    return 'Linh Lực';
  }

  private getResourceCurrent(): number {
    if (this.weaponLine === 'nhu_y_kim_co_bong') return this.fury;
    if (this.weaponLine === 'no_lien_chau') return this.spiritArrows;
    return this.mana;
  }

  private getResourceMax(): number {
    if (this.weaponLine === 'nhu_y_kim_co_bong') return 100;
    if (this.weaponLine === 'no_lien_chau') return 8;
    return 100;
  }

  private async connectMultiplayer(): Promise<void> {
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:2567';
    try {
      const client = new Client(wsUrl);
      this.room = await client.joinOrCreate('thien_cung', {
        name: this.playerName,
        level: this.level,
        weaponLine: this.weaponLine,
        stance: this.stance,
      });
      this.hud.updateState({ online: true });

      this.room.state.players.onAdd((playerState: any, sessionId: string) => {
        if (sessionId === this.room?.sessionId) return;
        const sprite = this.add.sprite(playerState.x, playerState.y, 'player_cultivator').setAlpha(0.88).setDepth(18);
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
      this.hud.updateState({ online: false });
    }
  }

  private performBasicAttack(): void {
    const isBig = this.weaponLine === 'nhu_y_kim_co_bong' && this.stance === 'dai_tuong';
    const radius = isBig ? 92 : 52;
    const color = isBig ? 0xf59e0b : 0x2dd4bf;

    const slash = this.add.circle(this.player.x, this.player.y, radius, color, 0.25).setStrokeStyle(3, color);
    this.tweens.add({
      targets: slash,
      scale: { from: 0.6, to: 1.25 },
      alpha: { from: 0.9, to: 0 },
      duration: 240,
      onComplete: () => slash.destroy(),
    });

    this.tweens.add({
      targets: this.weaponVisual,
      angle: 110,
      duration: 120,
      yoyo: true,
      onComplete: () => this.weaponVisual.setAngle(0),
    });

    if (this.weaponLine === 'nhu_y_kim_co_bong') {
      this.fury = Math.min(100, this.fury + 10);
      this.hud.updateState({ resourceCurrent: this.fury });
    } else if (this.weaponLine === 'no_lien_chau') {
      this.spiritArrows = Math.min(8, this.spiritArrows + 1);
      this.hud.updateState({ resourceCurrent: this.spiritArrows });
    }
    this.room?.send('action', { action: 'basic_attack' });
  }

  private performToggleStance(): void {
    if (this.hud.isOnCooldown('stance')) return;
    if (this.weaponLine === 'nhu_y_kim_co_bong') {
      this.stance = this.stance === 'tieu_tuong' ? 'dai_tuong' : 'tieu_tuong';
      const isBig = this.stance === 'dai_tuong';
      this.weaponVisual.setSize(isBig ? 14 : 8, isBig ? 74 : 44);
      const wave = this.add.circle(this.player.x, this.player.y, 24, 0x000000, 0).setStrokeStyle(3, 0xfde047);
      this.tweens.add({
        targets: wave,
        radius: isBig ? 90 : 48,
        alpha: 0,
        duration: 320,
        onComplete: () => wave.destroy(),
      });
      this.hud.startCooldown('stance', 3);
      this.hud.updateState({ stance: this.stance });
      this.room?.send('action', { action: 'toggle_stance', stance: this.stance });
    } else if (this.weaponLine === 'no_lien_chau') {
      this.spiritArrows = 8;
      this.hud.startCooldown('stance', 2);
      this.hud.updateState({ resourceCurrent: 8 });
    }
  }

  private performSkill(slot: number): void {
    const key = `s${slot}`;
    if (this.hud.isOnCooldown(key)) return;
    const cds = [14, 12, 35, 90];
    this.hud.startCooldown(key, cds[slot - 1] ?? 10);

    const ring = this.add.circle(this.player.x, this.player.y, 40, 0x38bdf8, 0.22).setStrokeStyle(3, 0xf5c542);
    this.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: 450,
      onComplete: () => ring.destroy(),
    });
    this.room?.send('action', { action: `skill_${slot}` });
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

    const len = Math.hypot(vx, vy);
    const baseSpeed =
      this.weaponLine === 'nhu_y_kim_co_bong' && this.stance === 'dai_tuong' ? 195 : 250;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (len > 0.05) {
      const nx = vx / Math.max(1, len);
      const ny = vy / Math.max(1, len);
      body.setVelocity(nx * baseSpeed, ny * baseSpeed);
    } else {
      body.setVelocity(0, 0);
    }

    this.weaponVisual.setPosition(this.player.x + 22, this.player.y);
    this.playerLabel.setPosition(this.player.x, this.player.y - 40);

    // Kiểm tra lại gần Cổng Dịch Chuyển hoặc Lò Rèn
    let nearHint = '';
    if (Phaser.Math.Distance.Between(this.player.x, this.player.y, 640, 320) < 76) {
      nearHint = 'Lò Rèn Thần Khí (Mở khóa ở Giai đoạn 6)';
    } else {
      for (const p of this.portalsData) {
        if (Phaser.Math.Distance.Between(this.player.x, this.player.y, p.x, p.y) < 58) {
          nearHint = `Cổng: ${p.label} · Đề nghị Lv.${p.minLevel}+ (Mở ở Giai đoạn 4)`;
          break;
        }
      }
    }
    if (nearHint) {
      this.portalHintText.setText(nearHint).setPosition(this.player.x, this.player.y + 48).setVisible(true);
    } else {
      this.portalHintText.setVisible(false);
    }

    // Nội suy người chơi khác & gửi vị trí lên Colyseus
    const lerpFactor = Math.min(1, (delta / 1000) * 12);
    for (const remote of this.remotes.values()) {
      remote.sprite.x = Phaser.Math.Linear(remote.sprite.x, remote.targetX, lerpFactor);
      remote.sprite.y = Phaser.Math.Linear(remote.sprite.y, remote.targetY, lerpFactor);
      remote.label.setPosition(remote.sprite.x, remote.sprite.y - 40);
    }

    const now = performance.now();
    if (this.room && now - this.lastNetSent > 66) {
      this.lastNetSent = now;
      this.room.send('move', { x: Math.round(this.player.x), y: Math.round(this.player.y) });
    }
  }

  shutdown(): void {
    this.joystick?.destroy();
    this.hud?.destroy();
    this.room?.leave();
  }
}
