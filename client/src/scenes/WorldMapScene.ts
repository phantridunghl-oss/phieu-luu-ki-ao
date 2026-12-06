import Phaser from 'phaser';
import { Client, type Room } from 'colyseus.js';
import {
  checkMapEntry,
  computeDamage,
  consumeBossEntry,
  formatBigIntCompact,
  getMapById,
  getMonsterDef,
  getMonsterExpReward,
  rollMonsterDrops,
  sanitizeChatText,
  type ChatMessage,
  type DroppedLootItem,
  type MapNpc,
  type MapPortal,
  type PartySnapshot,
  type PlayableMapConfig,
} from '@plka/shared';
import { VirtualJoystick } from '../ui/VirtualJoystick';
import { HudOverlay, type BossHudInfo } from '../ui/HudOverlay';
import { PlayerCharacter } from '../entities/PlayerCharacter';
import { CombatTarget } from '../entities/CombatTarget';
import { MonsterEntity, type MonsterEntityCallbacks } from '../entities/MonsterAI';
import { LootDrop } from '../entities/LootDrop';
import { SkillExecutor } from '../combat/SkillExecutor';
import { spawnFloatingText } from '../combat/FloatingText';
import { playerSession } from '../systems/PlayerSessionState';
import { soundManager } from '../systems/SoundManager';
import { authService } from '../systems/AuthService';
import { cloudSync } from '../systems/CloudSyncManager';
import { socialState, type RoomPlayerSnapshot } from '../systems/SocialState';
import { mobilePerf, type GraphicsQuality } from '../systems/MobilePerfManager';

interface RemoteEntity {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

interface FirePool {
  circle: Phaser.GameObjects.Arc;
  expiresAt: number;
  lastTickAt: number;
  level: number;
}

export interface WorldMapSceneData {
  mapId?: string;
}

export class WorldMapScene extends Phaser.Scene {
  private mapConfig!: PlayableMapConfig;
  private playerChar!: PlayerCharacter;
  private targets: CombatTarget[] = [];
  private monsters: MonsterEntity[] = [];
  private mainBoss: MonsterEntity | null = null;
  private lootDrops: LootDrop[] = [];
  private firePools: FirePool[] = [];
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
  private npcActionBtn: HTMLButtonElement | null = null;
  private activeNpc: MapNpc | null = null;
  private lastRemoteAction = new Map<string, string>();
  private isTransitioning = false;
  private hintText!: Phaser.GameObjects.Text;
  private bossUsedTicketThisRun = false;
  private lastSyncedLevel = 1;
  private ambientEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private lastHudSyncAt = 0;
  private hudSyncTimer: number | null = null;
  private lastPerfTickAt = 0;
  private removeBackgroundHook: (() => void) | null = null;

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
    this.activeNpc = null;
    this.lastRemoteAction.clear();
    socialState.resetForRoom();
    this.targets = [];
    this.monsters = [];
    this.mainBoss = null;
    this.lootDrops = [];
    this.firePools = [];
    this.bossUsedTicketThisRun = false;
  }

  create(): void {
    const { width, height } = this.mapConfig.worldSize;
    this.physics.world.setBounds(36, 36, width - 72, height - 72);
    this.cameras.main.setBounds(0, 0, width, height);

    const bg = this.add.image(width / 2, height / 2, `bg_${this.mapConfig.id}`);
    bg.setDisplaySize(width, height);

    this.input.once('pointerdown', () => soundManager.unlock());
    this.input.keyboard?.once('keydown', () => soundManager.unlock());
    soundManager.playBgm(this.mapConfig.bgmKey);

    this.rebuildAmbientParticles();
    this.removeBackgroundHook = mobilePerf.registerBackgroundHooks({
      onHide: () => {
        if (this.playerChar) {
          playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
          void cloudSync.flushNow('app_background');
        }
      },
    });

    this.obstacleGroup = this.physics.add.staticGroup();
    for (const obs of this.mapConfig.obstacles) {
      const rect = this.add
        .rectangle(obs.x, obs.y, obs.w, obs.h, 0x0f172a, 0.14)
        .setStrokeStyle(1, 0xf5c542, 0.18)
        .setDepth(6);
      this.physics.add.existing(rect, true);
      this.obstacleGroup.add(rect);
    }

    const rp = this.mapConfig.respawnPoint;
    this.add.circle(rp.x, rp.y, 24, 0x2dd4bf, 0.18).setStrokeStyle(2, 0x5eead4, 0.7).setDepth(7);

    for (const npc of this.mapConfig.npcs) {
      if (npc.role === 'forge') {
        const forgeAura = this.add.image(npc.x, npc.y, 'forge_aura').setAlpha(0.75).setDepth(8);
        this.tweens.add({ targets: forgeAura, scale: { from: 0.92, to: 1.12 }, duration: 1400, yoyo: true, repeat: -1 });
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

    // Sinh Khôi Lỗi tại Thiên Cung hoặc Quái/Boss có AI thực tế tại các khu vực
    this.spawnZoneEntities();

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
    this.lastSyncedLevel = this.playerChar.level;
    cloudSync.start(() => this.syncHud());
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
          this.lastSyncedLevel = this.playerChar.level;
          cloudSync.requestSave('realm_breakthrough');
          this.syncHud();
        }
      },
      onWeaponLineChange: (line) => {
        this.playerChar.setWeaponLine(line);
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        cloudSync.requestSave('weapon_switch');
        this.syncHud();
      },
      onTeleportMap: (targetMapId) => this.teleportTo(targetMapId),
      onForgeUpgradeStar: (slot) => {
        const res = playerSession.applyForgeStar(slot);
        playerSession.applyToPlayer(this.playerChar);
        if (res.success) cloudSync.requestSave('forge_upgrade');
        this.syncHud();
        return { message: res.message };
      },
      onForgeUpgradeLevel: (slot) => {
        const res = playerSession.applyForgeLevel(slot);
        playerSession.applyToPlayer(this.playerChar);
        if (res.success) cloudSync.requestSave('forge_upgrade');
        this.syncHud();
        return { message: res.message };
      },
      onConvertFragments: (fragmentId) => {
        const res = playerSession.applyFragmentConvert(fragmentId);
        if (res.success) cloudSync.requestSave('fragment_convert');
        this.syncHud();
        return { message: res.message };
      },
      onLogout: () => {
        void this.handleLogout();
      },
      onQualityChange: (q: GraphicsQuality) => {
        mobilePerf.setQuality(q);
        this.rebuildAmbientParticles();
        this.syncHud(true);
      },
      onTogglePerfOverlay: () => {
        mobilePerf.togglePerfOverlay();
        this.syncHud(true);
      },
      onSendChat: (channel, text) => {
        socialState.setFeedback('');
        if (this.room) {
          this.room.send('chat_send', { channel, text });
          return;
        }
        const clean = sanitizeChatText(text);
        if (!clean) return;
        socialState.pushMessage(
          {
            id: `local_${Date.now()}`,
            channel: channel === 'party' && socialState.party ? 'party' : 'world',
            senderId: 'local',
            senderName: this.playerChar.name,
            senderLevel: this.playerChar.level,
            text: `${clean} (Local)`,
            timestamp: Date.now(),
          },
          false
        );
        this.syncHud(true);
      },
      onCreateParty: () => {
        socialState.setFeedback('');
        if (this.room) {
          this.room.send('party_create', {});
          return;
        }
        socialState.setParty({
          id: 'local_party',
          leaderId: 'local',
          members: [
            {
              sessionId: 'local',
              name: this.playerChar.name,
              level: this.playerChar.level,
              mapId: this.mapConfig.id,
              isLeader: true,
            },
          ],
          createdAt: Date.now(),
        });
        socialState.localSessionId = 'local';
        this.syncHud(true);
      },
      onInviteParty: (query) => {
        socialState.setFeedback('');
        if (!this.room) {
          socialState.setFeedback('Cần kết nối máy chủ online để mời đồng đội khác.');
          this.syncHud();
          return;
        }
        this.room.send('party_invite', query);
      },
      onAcceptInvite: (partyId) => {
        socialState.setPendingInvite(null);
        this.room?.send('party_accept', { partyId });
        this.syncHud();
      },
      onDeclineInvite: () => {
        socialState.setPendingInvite(null);
        this.syncHud();
      },
      onLeaveParty: () => {
        if (this.room) {
          this.room.send('party_leave', {});
        } else {
          socialState.setParty(null);
          this.syncHud();
        }
      },
      onKickParty: (targetSessionId) => {
        this.room?.send('party_kick', { targetSessionId });
      },
      onCloseNpcDialog: () => {
        socialState.setNpcDialog(null);
      },
      onHealAtNpc: () => {
        this.playerChar.heal(this.playerChar.getEffectiveMaxHp());
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.syncHud();
      },
      onMarkChatRead: () => {
        socialState.markChatRead();
      },
      onLevelPreviewChange: (lv) => {
        this.playerChar.setPreviewLevel(lv);
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.lastSyncedLevel = this.playerChar.level;
        cloudSync.requestSave('level_preview');
        this.syncHud();
      },
    });

    this.skillExecutor = new SkillExecutor(this, this.playerChar, this.targets, {
      onStartCooldown: (key, sec) => this.hud.startCooldown(key, sec),
      onTargetHit: (targetId, skillId) => {
        this.room?.send('attack_target', { targetId, skillId });
        this.syncHud();
      },
      onTargetKilled: (target, counteredNoHit) => {
        this.handleTargetKilled(target, counteredNoHit);
      },
      onStateChanged: () => {
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        if (this.playerChar.level !== this.lastSyncedLevel) {
          this.lastSyncedLevel = this.playerChar.level;
          cloudSync.requestSave('level_up');
        }
        this.syncHud();
      },
    });

    this.events.once('shutdown', () => this.cleanupScene());
    this.connectMultiplayer();
  }

  private createMonsterCallbacks(): MonsterEntityCallbacks {
    const { width, height } = this.mapConfig.worldSize;
    return {
      onPlayerDamaged: (died) => {
        if (died) {
          this.playerChar.respawnAt(this.mapConfig.respawnPoint.x, this.mapConfig.respawnPoint.y);
        }
        playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
        this.syncHud();
      },
      onSpawnFirePool: (x, y, monsterLevel) => {
        if (!this.sys.isActive()) return;
        const circle = this.add.circle(x, y, 56, 0xf97316, 0.34).setStrokeStyle(2, 0xef4444).setDepth(13);
        this.firePools.push({
          circle,
          expiresAt: Date.now() + 3500,
          lastTickAt: 0,
          level: monsterLevel,
        });
      },
      onSummonMinion: (monsterId, sx, sy) => {
        if (!this.sys.isActive()) return;
        const activeMinions = this.monsters.filter((m) => !m.isBoss && m.isAlive);
        if (activeMinions.length >= 2) return;
        const mDef = getMonsterDef(monsterId);
        if (!mDef) return;
        const minion = new MonsterEntity(
          this,
          {
            id: `${monsterId}_minion_${Date.now()}`,
            monsterId: mDef.id,
            name: `${mDef.name} (Triệu hồi)`,
            level: mDef.baseLevel,
            x: Phaser.Math.Clamp(sx, 80, width - 80),
            y: Phaser.Math.Clamp(sy, 80, height - 80),
            expReward: BigInt(mDef.baseLevel * 30),
            tint: 0x475569,
            respawnEnabled: false,
            worldW: width,
            worldH: height,
          },
          this.createMonsterCallbacks()
        );
        this.monsters.push(minion);
        this.targets.push(minion);
      },
      onBossPhaseChanged: () => {
        this.syncHud();
      },
    };
  }

  private spawnZoneEntities(): void {
    if (this.mapConfig.id === 'thien_cung') {
      this.targets = [
        new CombatTarget(this, { id: 'dummy_luyen_khi', name: 'Khôi Lỗi Luyện Khí', level: 1, x: 460, y: 220, expReward: 120n, tint: 0x0f766e }),
        new CombatTarget(this, { id: 'dummy_truc_co', name: 'Khôi Lỗi Trúc Cơ', level: 14, x: 640, y: 180, expReward: 650n, tint: 0xb45309 }),
        new CombatTarget(this, { id: 'dummy_ket_dan', name: 'Khôi Lỗi Kết Đan', level: 51, x: 820, y: 220, expReward: 2400n, tint: 0x7e22ce }),
      ];
      return;
    }

    const { width, height } = this.mapConfig.worldSize;
    const cb = this.createMonsterCallbacks();

    // Sinh Boss chính nếu là Đấu trường Boss
    if (this.mapConfig.bossId) {
      const bossDef = getMonsterDef(this.mapConfig.bossId);
      if (bossDef) {
        const boss = new MonsterEntity(
          this,
          {
            id: bossDef.id,
            monsterId: bossDef.id,
            name: bossDef.name,
            level: bossDef.baseLevel,
            x: Math.round(width * 0.5),
            y: Math.round(height * 0.34),
            expReward: getMonsterExpReward(bossDef.baseLevel, 'boss'),
            tint: 0x991b1b,
            isBoss: true,
            worldW: width,
            worldH: height,
          },
          cb
        );
        this.mainBoss = boss;
        this.monsters.push(boss);
        this.targets.push(boss);
      }
      return;
    }

    // Sinh quái / tinh anh tại các khu vực quái
    const MONSTER_TINTS: Record<string, number> = {
      hoa_diem_yeu: 0xc2410c,
      sa_yeu_thuy_quai: 0x0e7490,
      hac_hung_tinh: 0x334155,
      ha_binh_giai_tuong: 0x0369a1,
      kim_si_dai_bang: 0xb45309,
      yeu_lang: 0x3f6212,
      thuy_nguc_thu_ve: 0x0284c7,
      u_anh_thich_khach: 0x4f46e5,
      kiem_hon_ve_si: 0xdc2626,
      dai_thua_kiem_khoi: 0x991b1b,
      thien_loi_linh_thu: 0x9333ea,
      do_kiep_loi_tuong: 0x7e22ce,
      tien_vuong_ho_ve: 0x0d9488,
      kim_tien_chien_tuong: 0x059669,
      tinh_ha_dao_linh: 0x2563eb,
      dai_la_than_tuong: 0xeab308,
      hon_don_ma_linh: 0xbe123c,
      dao_to_phan_than: 0xf59e0b,
    };

    for (const mId of this.mapConfig.monsterIds) {
      const mDef = getMonsterDef(mId);
      if (!mDef) continue;

      const positions =
        mId === 'yeu_lang'
          ? [
              { x: 680, y: 380 },
              { x: 760, y: 430 },
              { x: 840, y: 360 },
              { x: 920, y: 450 },
              { x: 1000, y: 390 },
            ]
          : mDef.tier === 'normal'
          ? [
              { x: 580, y: 500 },
              { x: 820, y: 580 },
              { x: 1040, y: 470 },
              { x: 1220, y: 590 },
            ]
          : [
              { x: 680, y: 300 },
              { x: 940, y: 320 },
              { x: 1180, y: 410 },
            ];

      positions.forEach((pos, idx) => {
        const tint = MONSTER_TINTS[mId] ?? 0x3f6212;
        const mob = new MonsterEntity(
          this,
          {
            id: `${mDef.id}_${idx}`,
            monsterId: mDef.id,
            name: mDef.name,
            level: mDef.baseLevel,
            x: Phaser.Math.Clamp(pos.x, 80, width - 80),
            y: Phaser.Math.Clamp(pos.y, 80, height - 80),
            expReward: getMonsterExpReward(mDef.baseLevel, mDef.tier),
            tint,
            packSlotIndex: idx,
            worldW: width,
            worldH: height,
          },
          cb
        );
        this.monsters.push(mob);
        this.targets.push(mob);
      });
    }
  }

  private handleTargetKilled(target: CombatTarget, counteredNoHit: boolean): void {
    const def = getMonsterDef(target.monsterId);
    if (!def) return;

    if (target.isBoss) {
      playerSession.recordBossDefeat(target.monsterId, this.bossUsedTicketThisRun);
      cloudSync.requestSave('boss_reward');
    }

    const roll = rollMonsterDrops(target.monsterId, { counteredNoHit });
    if (roll.noHitBonusApplied) {
      spawnFloatingText(this, target.x, target.y - 62, '⚡ THƯỞNG +10% KHẮC CHẾ!', 'levelup');
    }

    if (roll.gold > 0n) {
      this.lootDrops.push(
        new LootDrop(this, {
          itemId: 'gold',
          itemType: 'gold',
          quantity: Number(roll.gold),
          x: target.x,
          y: target.y,
        })
      );
    }

    for (const item of roll.items) {
      this.lootDrops.push(
        new LootDrop(this, {
          itemId: item.itemId,
          itemType: item.itemType,
          quantity: item.quantity,
          x: target.x,
          y: target.y,
        })
      );
    }
  }

  private buildHudSnapshot(online: boolean) {
    const sess = playerSession.getOrInit();
    const line = this.playerChar.weaponLine;
    const resourceLabel =
      line === 'nhu_y_kim_co_bong' ? 'Chiến Ý' : line === 'no_lien_chau' ? 'Linh Tiễn' : 'Linh Lực';
    const resourceCurrent =
      line === 'nhu_y_kim_co_bong'
        ? this.playerChar.fury
        : line === 'no_lien_chau'
        ? this.playerChar.spiritArrows
        : Math.floor(this.playerChar.mana);

    let bossHud: BossHudInfo | null = null;
    if (this.mainBoss && this.mainBoss.isAlive) {
      const bDef = getMonsterDef(this.mainBoss.monsterId);
      bossHud = {
        name: this.mainBoss.name,
        level: this.mainBoss.level,
        phase: this.mainBoss.getBossPhase(),
        currentHp: this.mainBoss.currentHp,
        maxHp: this.mainBoss.maxHp,
        counterHint: bDef?.counterHint ?? '',
      };
    }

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
      hpMax: this.playerChar.getEffectiveMaxHp(),
      resourceLabel,
      resourceCurrent,
      resourceMax: line === 'no_lien_chau' ? 8 : 100,
      inBaoThe: this.playerChar.isInBaoThe(),
      satKhiStacks: this.playerChar.satKhiStacks,
      online,
      syncStatus: cloudSync.getStatus(),
      isCloudSession: sess.isCloudSession,
      bossRunsRemaining: Math.max(0, 3 - sess.bossRunsUsedToday),
      gold: formatBigIntCompact(sess.gold),
      materials: { ...sess.materials },
      equipment: sess.equipment,
      bossHud,
      chatMessages: [...socialState.messages],
      party: socialState.party,
      pendingInvite: socialState.pendingInvite,
      roomPlayers: [...socialState.roomPlayers],
      unreadChat: socialState.unreadChat,
      npcDialog: socialState.npcDialog,
      localSessionId: socialState.localSessionId || this.room?.sessionId || 'local',
      socialFeedback: socialState.feedbackMessage,
      graphicsQuality: mobilePerf.getQuality(),
      showPerfOverlay: mobilePerf.isShowPerfOverlay(),
      currentFps: mobilePerf.getCurrentFps(),
      pwaInstallAvailable: mobilePerf.canPromptInstall(),
      isStandalonePwa: mobilePerf.isStandalonePwa(),
    };
  }

  private rebuildAmbientParticles(): void {
    if (this.ambientEmitter) {
      this.ambientEmitter.destroy();
      this.ambientEmitter = null;
    }
    const freq = mobilePerf.getProfile().particleFrequencyMs;
    if (freq <= 0) return;

    const { width, height } = this.mapConfig.worldSize;
    const tint = Number.parseInt(this.mapConfig.ambientTheme.tintHex.replace('#', ''), 16) || 0x5eead4;
    this.ambientEmitter = this.add
      .particles(0, 0, 'spirit_particle', {
        x: { min: 0, max: width },
        y: { min: 0, max: height },
        speedY: { min: -24, max: 18 },
        speedX: { min: -16, max: 16 },
        scale: { start: 0.65, end: 0 },
        alpha: { start: 0.55, end: 0 },
        tint,
        lifespan: 3600,
        frequency: freq,
      })
      .setDepth(5);
  }

  private syncHud(immediate = false): void {
    if (!this.hud) return;
    const now = performance.now();
    const minInterval = mobilePerf.getProfile().hudSyncIntervalMs;
    if (immediate || now - this.lastHudSyncAt >= minInterval) {
      if (this.hudSyncTimer !== null) {
        window.clearTimeout(this.hudSyncTimer);
        this.hudSyncTimer = null;
      }
      this.lastHudSyncAt = now;
      this.hud.updateState(this.buildHudSnapshot(Boolean(this.room)));
      return;
    }

    if (this.hudSyncTimer === null) {
      const waitMs = Math.max(16, minInterval - (now - this.lastHudSyncAt));
      this.hudSyncTimer = window.setTimeout(() => {
        this.hudSyncTimer = null;
        this.lastHudSyncAt = performance.now();
        this.hud?.updateState(this.buildHudSnapshot(Boolean(this.room)));
      }, waitMs);
    }
  }

  public teleportTo(targetMapId: string): void {
    if (this.isTransitioning || targetMapId === this.mapConfig.id) return;
    const entry = checkMapEntry(targetMapId, this.playerChar.level);
    if (!entry.exists || !entry.map) return;

    if (entry.map.isBossArena) {
      const sess = playerSession.getOrInit();
      const check = consumeBossEntry(sess.bossRunsUsedToday, sess.materials.ve_thien_cung ?? 0);
      if (!check.allowed) {
        spawnFloatingText(
          this,
          this.playerChar.x,
          this.playerChar.y - 46,
          check.reason ?? 'Hết lượt đánh Boss hôm nay!',
          'crit'
        );
        return;
      }
      this.bossUsedTicketThisRun = check.usedTicket;
    }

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
    void cloudSync.flushNow('map_change');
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

  private showNpcButton(npc: MapNpc): void {
    if (this.npcActionBtn) return;
    const uiRoot = document.getElementById('ui-overlay');
    if (!uiRoot) return;
    const btn = document.createElement('button');
    btn.className = 'hud-btn pointer-auto';
    btn.style.position = 'absolute';
    btn.style.left = '50%';
    btn.style.bottom = '130px';
    btn.style.transform = 'translateX(-50%)';
    btn.style.padding = '9px 16px';
    btn.style.zIndex = '25';
    btn.style.borderColor = '#2dd4bf';
    btn.style.color = '#5eead4';
    btn.textContent = npc.role === 'forge' ? `⚒ Lò Rèn: ${npc.name}` : `💬 Trò chuyện: ${npc.name}`;
    btn.onclick = () => this.interactWithNpc(npc);
    uiRoot.appendChild(btn);
    this.npcActionBtn = btn;
  }

  private hideNpcButton(): void {
    if (this.npcActionBtn) {
      this.npcActionBtn.remove();
      this.npcActionBtn = null;
    }
  }

  private interactWithNpc(npc: MapNpc): void {
    if (this.room) {
      this.room.send('npc_interact', { npcId: npc.id });
      return;
    }
    const isForge = npc.role === 'forge';
    if (!isForge) {
      this.playerChar.heal(this.playerChar.getEffectiveMaxHp());
    }
    socialState.setNpcDialog({
      npcId: npc.id,
      name: npc.name,
      role: npc.role,
      healed: !isForge,
      greeting: isForge
        ? 'Lò Bát Quái đang rực cháy! Đạo hữu muốn cường hóa sao hay thăng cấp bộ trang bị?'
        : `Chào ${this.playerChar.name}! Linh khí tại ${this.mapConfig.name} đã giúp đạo hữu điều tức hồi phục toàn bộ sinh lực.`,
    });
    this.hud.openNpcModal();
    this.syncHud();
  }

  private refreshRoomSocialViews(): void {
    if (!this.room?.state?.players) return;
    const list: RoomPlayerSnapshot[] = [];
    const myPartyId = socialState.party?.id ?? '';

    this.room.state.players.forEach((p: any, sid: string) => {
      list.push({
        sessionId: sid,
        name: p.name ?? 'Đạo Hữu',
        level: Number(p.level ?? 1),
        partyId: p.partyId ?? '',
      });
      const remote = this.remotes.get(sid);
      if (remote) {
        const sameParty = Boolean(myPartyId && p.partyId === myPartyId);
        remote.label.setText(
          `${sameParty ? '[Đội] ' : ''}${p.name} (Lv.${p.level})`
        );
        remote.label.setColor(sameParty ? '#5eead4' : '#93c5fd');
      }
    });
    socialState.setRoomPlayers(list);
  }

  private async connectMultiplayer(): Promise<void> {
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:2567';
    try {
      const client = new Client(wsUrl);
      const sess = playerSession.getOrInit();
      this.room = await client.joinOrCreate('world_map', {
        mapId: this.mapConfig.id,
        characterId: sess.characterId ?? undefined,
        accessToken: authService.getAccessToken() ?? undefined,
        name: this.playerChar.name,
        level: this.playerChar.level,
        weaponLine: this.playerChar.weaponLine,
        stance: this.playerChar.stance,
      });
      socialState.localSessionId = this.room.sessionId;

      this.room.onMessage(
        'social_init',
        (data: { worldHistory?: ChatMessage[]; party?: PartySnapshot | null }) => {
          socialState.hydrateInit({
            localSessionId: this.room?.sessionId,
            worldHistory: data?.worldHistory,
            party: data?.party ?? null,
          });
          this.refreshRoomSocialViews();
          this.syncHud();
        }
      );

      this.room.onMessage('chat_message', (msg: ChatMessage) => {
        socialState.pushMessage(msg, true);
        this.syncHud();
      });

      this.room.onMessage('chat_error', (data: { error?: string }) => {
        if (data?.error) {
          socialState.setFeedback(data.error);
          this.syncHud();
        }
      });

      this.room.onMessage('party_update', (party: PartySnapshot | null) => {
        socialState.setParty(party);
        this.refreshRoomSocialViews();
        this.syncHud();
      });

      this.room.onMessage('party_invite', (inv: { partyId: string; leaderName: string }) => {
        socialState.setPendingInvite(inv);
        this.syncHud();
      });

      this.room.onMessage('party_error', (data: { error?: string }) => {
        if (data?.error) {
          socialState.setFeedback(data.error);
          this.syncHud();
        }
      });

      this.room.onMessage('anti_cheat_warning', (data: { reason?: string }) => {
        if (data?.reason) {
          spawnFloatingText(this, this.playerChar.x, this.playerChar.y - 58, `⚠ ${data.reason}`, 'crit');
        }
      });

      this.room.onMessage(
        'boss_reward_confirmed',
        (data: {
          bossName: string;
          contributionPct: number;
          expReward: string;
          goldReward: string;
          items: DroppedLootItem[];
          isTopDamage: boolean;
        }) => {
          this.playerChar.gainExp(BigInt(data.expReward || '0'));
          playerSession.addGold(BigInt(data.goldReward || '0'));
          for (const item of data.items ?? []) {
            if (item.itemType === 'gold') {
              playerSession.addGold(BigInt(item.quantity));
            } else {
              playerSession.addMaterial(item.itemId, item.quantity);
            }
          }
          playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
          this.lastSyncedLevel = this.playerChar.level;
          cloudSync.requestSave('boss_reward');
          spawnFloatingText(
            this,
            this.playerChar.x,
            this.playerChar.y - 68,
            `👑 ${data.bossName}: ${data.contributionPct}%${data.isTopDamage ? ' [MVP]' : ''}!`,
            'levelup'
          );
          this.syncHud();
        }
      );

      this.room.onMessage(
        'party_exp_shared',
        (data: { targetName: string; expReward: string; partySize: number }) => {
          const expBig = BigInt(data.expReward || '0');
          if (expBig > 0n) {
            this.playerChar.gainExp(expBig);
            playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
            if (this.playerChar.level !== this.lastSyncedLevel) {
              this.lastSyncedLevel = this.playerChar.level;
              cloudSync.requestSave('level_up');
            }
            spawnFloatingText(
              this,
              this.playerChar.x,
              this.playerChar.y - 54,
              `🤝 Tổ đội (${data.partySize}): +${expBig.toString()} EXP`,
              'exp'
            );
            this.syncHud();
          }
        }
      );

      this.room.onMessage(
        'npc_dialog',
        (data: { npcId: string; name: string; role: string; greeting: string; healed?: boolean }) => {
          if (data.healed) {
            this.playerChar.heal(this.playerChar.getEffectiveMaxHp());
            playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
          }
          socialState.setNpcDialog(data);
          this.hud.openNpcModal();
          this.syncHud();
        }
      );

      this.room.onMessage('target_hit', (data: { attackerId?: string }) => {
        if (data?.attackerId && data.attackerId !== this.room?.sessionId) {
          const remote = this.remotes.get(data.attackerId);
          if (remote) {
            this.tweens.add({ targets: remote.sprite, scale: 1.18, duration: 90, yoyo: true });
          }
        }
      });

      this.syncHud();

      this.room.state.players.onAdd((playerState: any, sessionId: string) => {
        if (sessionId === this.room?.sessionId) {
          this.refreshRoomSocialViews();
          this.syncHud();
          return;
        }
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
        const remote: RemoteEntity = { sprite, label, targetX: playerState.x, targetY: playerState.y };
        this.remotes.set(sessionId, remote);
        this.refreshRoomSocialViews();
        this.syncHud();
        playerState.onChange(() => {
          remote.targetX = playerState.x;
          remote.targetY = playerState.y;
          const prevAct = this.lastRemoteAction.get(sessionId);
          if (playerState.action && playerState.action !== 'idle' && playerState.action !== prevAct) {
            this.tweens.add({ targets: remote.sprite, scale: 1.15, duration: 90, yoyo: true });
          }
          this.lastRemoteAction.set(sessionId, playerState.action ?? 'idle');
          this.refreshRoomSocialViews();
          this.syncHud();
        });
      });

      this.room.state.players.onRemove((_p: any, sessionId: string) => {
        this.lastRemoteAction.delete(sessionId);
        const r = this.remotes.get(sessionId);
        if (r) {
          r.sprite.destroy();
          r.label.destroy();
          this.remotes.delete(sessionId);
        }
        this.refreshRoomSocialViews();
        this.syncHud();
      });
    } catch {
      this.syncHud();
    }
  }

  update(_time: number, rawDelta: number): void {
    if (this.isTransitioning) return;

    mobilePerf.recordFrameDelta(rawDelta);
    const delta = Math.min(rawDelta, 100);

    let vx = this.joystick.vector.x;
    let vy = this.joystick.vector.y;
    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    if (!isTyping && this.cursors && this.wasd) {
      if (this.cursors.left.isDown || this.wasd.A.isDown) vx -= 1;
      if (this.cursors.right.isDown || this.wasd.D.isDown) vx += 1;
      if (this.cursors.up.isDown || this.wasd.W.isDown) vy -= 1;
      if (this.cursors.down.isDown || this.wasd.S.isDown) vy += 1;
    }

    this.playerChar.update(delta, vx, vy);

    // Cập nhật Khôi Lỗi hoặc AI Quái/Boss
    if (this.monsters.length > 0) {
      for (const m of this.monsters) {
        m.updateAi(delta, this.playerChar);
      }
    } else {
      for (const t of this.targets) t.update();
    }

    // Cập nhật Vũng Lửa của Hỏa Diệm Yêu
    const nowMs = Date.now();
    for (let i = this.firePools.length - 1; i >= 0; i--) {
      const fp = this.firePools[i];
      if (nowMs >= fp.expiresAt) {
        if (fp.circle.scene) fp.circle.destroy();
        this.firePools.splice(i, 1);
        continue;
      }
      if (
        nowMs - fp.lastTickAt >= 750 &&
        Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, fp.circle.x, fp.circle.y) <= 58
      ) {
        fp.lastTickAt = nowMs;
        const burn = computeDamage({
          attackerLevel: fp.level,
          targetLevel: this.playerChar.level,
          skillCoeffBps: 5000n,
        });
        const { died } = this.playerChar.takeDamage(BigInt(burn.damagePerHit));
        if (died) {
          this.playerChar.respawnAt(this.mapConfig.respawnPoint.x, this.mapConfig.respawnPoint.y);
        }
        this.syncHud();
      }
    }

    // Tự động nhặt vật phẩm rơi khi đi qua
    let pickedAny = false;
    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      const drop = this.lootDrops[i];
      const picked = drop.tryPickup(this.playerChar.x, this.playerChar.y, (id, type, qty) => {
        if (type === 'gold') {
          playerSession.addGold(BigInt(qty));
        } else {
          playerSession.addMaterial(id, qty);
        }
      });
      if (picked) {
        pickedAny = true;
        this.lootDrops.splice(i, 1);
      }
    }
    if (pickedAny) {
      cloudSync.requestSave('loot_pickup');
      this.syncHud();
    }

    // Kiểm tra Cổng Dịch Chuyển
    let matchedPortal: MapPortal | null = null;
    for (const p of this.mapConfig.portals) {
      if (Phaser.Math.Distance.Between(this.playerChar.x, this.playerChar.y, p.x, p.y) < 52) {
        matchedPortal = p;
        break;
      }
    }

    if (matchedPortal) {
      this.activeNpc = null;
      this.hideNpcButton();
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
        if (this.activeNpc?.id !== nearNpc.id) {
          this.activeNpc = nearNpc;
          this.hideNpcButton();
          this.showNpcButton(nearNpc);
        }
        this.hintText
          .setText(
            nearNpc.role === 'forge'
              ? `${nearNpc.name} (Bấm nút Lò Rèn hoặc nói chuyện)`
              : `${nearNpc.name} (Điểm hồi sinh · Bấm để điều tức)`
          )
          .setPosition(this.playerChar.x, this.playerChar.y + 48)
          .setVisible(true);
      } else {
        this.activeNpc = null;
        this.hideNpcButton();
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
    const prof = mobilePerf.getProfile();
    if (this.room && now - this.lastNetSent > prof.netMoveIntervalMs) {
      this.lastNetSent = now;
      this.room.send('move', {
        x: Math.round(this.playerChar.x),
        y: Math.round(this.playerChar.y),
      });
    }

    if (mobilePerf.isShowPerfOverlay() && now - this.lastPerfTickAt > 600) {
      this.lastPerfTickAt = now;
      this.syncHud();
    }
  }

  private async handleLogout(): Promise<void> {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    playerSession.saveFromPlayer(this.playerChar, this.mapConfig.id);
    await cloudSync.flushNow('logout');
    cloudSync.stop();
    await authService.signOut();
    playerSession.clearSession();
    this.scene.start('TitleScene');
  }

  private cleanupScene(): void {
    cloudSync.stop();
    this.removeBackgroundHook?.();
    this.removeBackgroundHook = null;
    if (this.hudSyncTimer !== null) {
      window.clearTimeout(this.hudSyncTimer);
      this.hudSyncTimer = null;
    }
    this.ambientEmitter?.destroy();
    this.ambientEmitter = null;
    this.hidePortalButton();
    this.hideNpcButton();
    for (const d of this.lootDrops) d.destroy();
    for (const fp of this.firePools) {
      if (fp.circle.scene) fp.circle.destroy();
    }
    this.joystick?.destroy();
    this.hud?.destroy();
    this.room?.leave();
    this.room = null;
    this.remotes.clear();
  }
}
