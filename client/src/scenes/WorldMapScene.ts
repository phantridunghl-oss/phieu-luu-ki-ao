import Phaser from 'phaser';
import { Client, type Room } from 'colyseus.js';
import {
  checkMapEntry,
  getMapById,
  monstersBossesConfig,
  type MapPortal,
  type PlayableMapConfig,
} from '@plka/shared';
import { VirtualJoystick } from '../ui/VirtualJoystick';
import { HudOverlay } from '../ui/HudOverlay';
import { PlayerCharacter } from '../entities/PlayerCharacter';
import { CombatTarget } from '../entities/CombatTarget';
import { SkillExecutor } from '../combat/SkillExecutor';
import { spawnFloatingText } from '../combat/FloatingText';
import { playerSession } from '../systems/PlayerSessionState';
import { soundManager } from '../systems/SoundManager';

interface RemoteEntity {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

export interface WorldMapSceneData {
  mapId?: string;
}

export class WorldMapScene extends Phaser.Scene {
  private mapConfig!: PlayableMapConfig;
  private playerChar!: PlayerCharacter;
  private targets: CombatTarget[] = [];
  private skillExecutor!: SkillExecutor;
  private obstacleGroup!: Phaser.Physics.Arcade.StaticGroup;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private joystick!: VirtualJoystick;
  private hud!: HudOverlay;

  private room: Room | null = null;
  private remotes = new Map<string, RemoteEntity>();
  private lastNetSent = 0;

  private portalActionBtn: HTMLButtonElement | null = null;
  private activePortal: MapPortal | null = null;
  private portalDwellMs = 0;
  private isTransitioning = false;
  private hintText!: Phaser.GameObjects.Text;

  constructor() {
    super('WorldMapScene');
  }

  init(data?: WorldMapSceneData): void {
    const requestedId = data?.mapId || playerSession.getOrInit().currentMapId || 'thien_cung';
    const found = getMapById(requestedId) ?? getMapById('thien_cung')!;
    this.mapConfig = found;
    this.isTransitioning = false;
    this.activePortal = null;
    this.portalDwellMs = 0;
  }

  create(): void {
    const { width, height } = this.mapConfig.worldSize;
    this.physics.world.setBounds(36, 36, width - 72, height - 72);
    this.cameras.main.setBounds(0, 0, width, height);

    const bg = this.add.image(width / 2, height / 2, `bg_${this.mapConfig.id}`);
    bg.setDisplaySize(width, height);

    // Kích hoạt âm thanh ngũ cung riêng của khu vực
    this.input.once('pointerdown', () => soundManager.unlock());
    this.input.keyboard?.once('keydown', () => soundManager.unlock());
    soundManager.playBgm(this.mapConfig.bgmKey);

    // Hạt môi trường theo chủ đề bản đồ
    const tint = Number.parseInt(this.mapConfig.ambientTheme.tintHex.replace('#', ''), 16) || 0x5eead4;
    this.add
      .particles(0, 0, 'spirit_particle', {
        x: { min: 0, max: width },
        y: { min: 0, max: height },
        speedY: { min: -24, max: 18 },
        speedX: { min: -16, max: 16 },
        scale: { start: 0.65, end: 0 },
        alpha: { start: 0.55, end: 0 },
        tint,
        lifespan: 3600,
        frequency: 180,
      })
      .setDepth(5);

    // Vật cản địa hình vật lý (StaticGroup)
    this.obstacleGroup = this.physics.add.staticGroup();
    for (const obs of this.mapConfig.obstacles) {
      const rect = this.add
        .rectangle(obs.x, obs.y, obs.w, obs.h, 0x0f172a, 0.14)
        .setStrokeStyle(1, 0xf5c542, 0.18)
        .setDepth(6);
      this.physics.add.existing(rect, true);
      this.obstacleGroup.add(rect);
    }

    // Điểm Hồi Sinh
    const rp = this.mapConfig.respawnPoint;
    this.add.circle(rp.x, rp.y, 24, 0x2dd4bf, 0.18).setStrokeStyle(2, 0x5eead4, 0.7).setDepth(7);

    // NPC / Lò Rèn / Bia Hồi Sinh
    for (const npc of this.mapConfig.npcs) {
      if (npc.role === 'forge') {
        const forgeAura = this.add.image(npc.x, npc.y, 'forge_aura').setAlpha(0.75).setDepth(8);
        this.tweens.add({
          targets: forgeAura,
          scale: { from: 0.92, to: 1.12 },
          duration: 1400,
          yoyo: true,
          repeat: -1,
        });
      }
      this.add
        .text(npc.x, npc.y - 36, npc.role === 'forge' ? `⚒ ${npc.name}` : `⛩ ${npc.name}`, {
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fde047',
          backgroundColor: 'rgba(11,18,32,0.78)',
          padding: { x: 7, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(12);
    }

    // Cổng Dịch Chuyển
    for (const portal of this.mapConfig.portals) {
      const ring = this.add.image(portal.x, portal.y, 'portal_ring').setDepth(9);
      this.tweens.add({ targets: ring, angle: 360, duration: 5200, repeat: -1 });
      this.add
        .text(portal.x, portal.y + 36, `${portal.label}${portal.minLevel ? ` (Lv.${portal.minLevel}+)` : ''}`, {
          fontSize: '11px',
          color: '#5eead4',
          backgroundColor: 'rgba(11,18,32,0.78)',
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(12);
    }

    // Nhân vật & khôi phục dữ liệu từ PlayerSessionState
    const sess = playerSession.getOrInit();
    this.playerChar = new PlayerCharacter(this, {
      name: sess.name,
      level: sess.level,
      weaponLine: sess.weaponLine,
      x: this.mapConfig.spawnPoint.x,
      y: this.mapConfig.spawnPoint.y,
    });
    playerSession.applyToPlayer(this.playerChar);
    playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);

    this.physics.add.collider(this.playerChar.sprite, this.obstacleGroup);

    // Sinh Khôi Lỗi (tại Thiên Cung) hoặc Quái/Boss đại diện khu vực
    this.targets = this.spawnZoneTargets();

    this.hintText = this.add
      .text(this.playerChar.x, this.playerChar.y + 46, '', {
        fontSize: '12px',
        color: '#2dd4bf',
        backgroundColor: 'rgba(11,18,32,0.85)',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(30)
      .setVisible(false);

    this.cameras.main.startFollow(this.playerChar.sprite, true, 0.12, 0.12);
    this.cameras.main.fadeIn(260, 11, 18, 32);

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
          playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
          this.syncHud();
        }
      },
      onWeaponLineChange: (line) => {
        this.playerChar.setWeaponLine(line);
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.syncHud();
      },
      onTeleportMap: (targetMapId) => this.teleportTo(targetMapId),
      onLevelPreviewChange: (lv) => {
        this.playerChar.setPreviewLevel(lv);
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.syncHud();
      },
    });

    this.skillExecutor = new SkillExecutor(this, this.playerChar, this.targets, {
      onStartCooldown: (key, sec) => this.hud.startCooldown(key, sec),
      onTargetHit: (targetId, skillId) => {
        this.room?.send('attack_target', { targetId, skillId });
      },
      onStateChanged: () => {
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.syncHud();
      },
    });

    this.events.once('shutdown', () => this.cleanupScene());
    this.connectMultiplayer();
  }

  private spawnZoneTargets(): CombatTarget[] {
    if (this.mapConfig.id === 'thien_cung') {
      return [
        new CombatTarget(this, { id: 'dummy_luyen_khi', name: 'Khôi Lỗi Luyện Khí', level: 1, x: 460, y: 220, expReward: 120n, tint: 0x0f766e }),
        new CombatTarget(this, { id: 'dummy_truc_co', name: 'Khôi Lỗi Trúc Cơ', level: 14, x: 640, y: 180, expReward: 650n, tint: 0xb45309 }),
        new CombatTarget(this, { id: 'dummy_ket_dan', name: 'Khôi Lỗi Kết Đan', level: 51, x: 820, y: 220, expReward: 2400n, tint: 0x7e22ce }),
      ];
    }

    const spawned: CombatTarget[] = [];
    const { width, height } = this.mapConfig.worldSize;

    // Sinh đại diện quái khu vực từ monsters_bosses.json
    const monsterDefs = monstersBossesConfig.monstersAndBosses.filter((m) =>
      this.mapConfig.monsterIds.includes(m.id)
    );
    const mobPositions = [
      { x: Math.round(width * 0.45), y: Math.round(height * 0.42) },
      { x: Math.round(width * 0.62), y: Math.round(height * 0.56) },
      { x: Math.round(width * 0.72), y: Math.round(height * 0.34) },
    ];
    monsterDefs.forEach((mDef, mIdx) => {
      mobPositions.forEach((pos, pIdx) => {
        if (mIdx > 0 && pIdx > 0) return;
        const lv = mDef.baseLevel;
        spawned.push(
          new CombatTarget(this, {
            id: `${mDef.id}_${pIdx}`,
            name: mDef.name,
            level: lv,
            x: pos.x + mIdx * 70,
            y: pos.y,
            expReward: BigInt(lv * 45),
            tint: mDef.tier === 'elite' ? 0xb45309 : 0x1e3a8a,
          })
        );
      });
    });

    if (this.mapConfig.bossId) {
      const bossDef = monstersBossesConfig.monstersAndBosses.find(
        (m) => m.id === this.mapConfig.bossId
      );
      if (bossDef) {
        spawned.push(
          new CombatTarget(this, {
            id: bossDef.id,
            name: `👑 ${bossDef.name}`,
            level: bossDef.baseLevel,
            x: Math.round(width * 0.5),
            y: Math.round(height * 0.38),
            expReward: BigInt(bossDef.baseLevel * 180),
            tint: 0x991b1b,
          })
        );
      }
    }

    return spawned;
  }

  private buildHudSnapshot(online: boolean) {
    const line = this.playerChar.weaponLine;
    const resourceLabel =
      line === 'nhu_y_kim_co_bong' ? 'Chiến Ý' : line === 'no_lien_chau' ? 'Linh Tiễn' : 'Linh Lực';
    const resourceCurrent =
      line === 'nhu_y_kim_co_bong'
        ? this.playerChar.fury
        : line === 'no_lien_chau'
        ? this.playerChar.spiritArrows
        : Math.floor(this.playerChar.mana);

    return {
      name: this.playerChar.name,
      level: this.playerChar.level,
      exp: this.playerChar.exp,
      expRequired: this.playerChar.expRequired,
      pendingBreakthrough: this.playerChar.pendingBreakthrough,
      weaponLine: this.playerChar.weaponLine,
      stance: this.playerChar.stance,
      activeSword: this.playerChar.activeSword,
      currentMapId: this.mapConfig.id,
      currentMapName: this.mapConfig.name,
      mapKindLabel: this.mapConfig.isSafeZone
        ? 'Khu An Toàn'
        : this.mapConfig.isBossArena
        ? 'Đấu Trường Boss'
        : 'Khu Quái',
      recommendedLevelMin: this.mapConfig.recommendedLevelMin,
      hpCurrent: this.playerChar.currentHp,
      resourceLabel,
      resourceCurrent,
      resourceMax: line === 'no_lien_chau' ? 8 : 100,
      inBaoThe: this.playerChar.isInBaoThe(),
      satKhiStacks: this.playerChar.satKhiStacks,
      online,
      bossRunsRemaining: 3,
      gold: playerSession.getOrInit().gold.toString(),
    };
  }

  private syncHud(): void {
    this.hud?.updateState(this.buildHudSnapshot(Boolean(this.room)));
  }

  public teleportTo(targetMapId: string): void {
    if (this.isTransitioning || targetMapId === this.mapConfig.id) return;
    const entry = checkMapEntry(targetMapId, this.playerChar.level);
    if (!entry.exists || !entry.map) return;

    if (entry.underLeveled) {
      spawnFloatingText(
        this,
        this.playerChar.x,
        this.playerChar.y - 44,
        `Cảnh báo: Khu vực đề nghị Lv.${entry.recommendedMin}+`,
        'cc'
      );
    }

    this.isTransitioning = true;
    soundManager.playPortalChime();
    playerSession.saveFromPlayer(this.playerChar, targetMapId);
    this.cameras.main.fadeOut(220, 11, 18, 32);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.restart({ mapId: targetMapId });
    });
  }

  private showPortalButton(portal: MapPortal): void {
    if (this.portalActionBtn) return;
    const uiRoot = document.getElementById('ui-overlay');
    if (!uiRoot) return;
    const btn = document.createElement('button');
    btn.className = 'btn-primary pointer-auto';
    btn.style.position = 'absolute';
    btn.style.left = '50%';
    btn.style.bottom = '84px';
    btn.style.transform = 'translateX(-50%)';
    btn.style.width = 'auto';
    btn.style.padding = '10px 18px';
    btn.style.zIndex = '25';
    btn.textContent = `🌀 Dịch chuyển → ${portal.label}`;
    btn.onclick = () => this.teleportTo(portal.targetMapId);
    uiRoot.appendChild(btn);
    this.portalActionBtn = btn;
  }

  private hidePortalButton(): void {
    if (this.portalActionBtn) {
      this.portalActionBtn.remove();
      this.portalActionBtn = null;
    }
  }

  private async connectMultiplayer(): Promise<void> {
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:2567';
    try {
      const client = new Client(wsUrl);
      this.room = await client.joinOrCreate('world_map', {
        mapId: this.mapConfig.id,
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
        const remote: RemoteEntity = { sprite, label, targetX: playerState.x, targetY: playerState.y };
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
    if (this.isTransitioning) return;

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

    // Kiểm tra đứng trong Cổng Dịch Chuyển
    let matchedPortal: MapPortal | null = null;
    for (const p of this.mapConfig.portals) {
      if (Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, p.x, p.y) < 52) {
        matchedPortal = p;
        break;
      }
    }

    if (matchedPortal) {
      if (this.activePortal?.id !== matchedPortal.id) {
        this.activePortal = matchedPortal;
        this.portalDwellMs = 0;
        this.hidePortalButton();
        this.showPortalButton(matchedPortal);
      } else {
        this.portalDwellMs += delta;
        if (this.portalDwellMs >= 1100) {
          this.teleportTo(matchedPortal.targetMapId);
          return;
        }
      }
      const pct = Math.min(100, Math.round((this.portalDwellMs / 1100) * 100));
      this.hintText
        .setText(`Cổng ${matchedPortal.label} · Đang dịch chuyển ${pct}%`)
        .setPosition(this.playerChar.x, this.playerChar.y + 48)
        .setVisible(true);
    } else {
      this.activePortal = null;
      this.portalDwellMs = 0;
      this.hidePortalButton();

      const nearNpc = this.mapConfig.npcs.find(
        (n) => Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, n.x, n.y) < 72
      );
      if (nearNpc) {
        this.hintText
          .setText(
            nearNpc.role === 'forge'
              ? `${nearNpc.name} (Mở rèn cấp 5 ở Giai đoạn 6)`
              : `${nearNpc.name} (Điểm hồi sinh khu vực)`
          )
          .setPosition(this.playerChar.x, this.playerChar.y + 48)
          .setVisible(true);
      } else {
        this.hintText.setVisible(false);
      }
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

  private cleanupScene(): void {
    this.hidePortalButton();
    this.joystick?.destroy();
    this.hud?.destroy();
    this.room?.leave();
    this.room = null;
    this.remotes.clear();
  }
}
