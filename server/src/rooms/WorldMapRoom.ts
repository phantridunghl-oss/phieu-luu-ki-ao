import { Room, type Client } from 'colyseus';
import { MapSchema, Schema, type } from '@colyseus/schema';
import { verifyBearerToken } from '../auth/authMiddleware';
import { socialHub } from '../services/SocialHub';
import {
  applyExpGain,
  ATTACK_MIN_INTERVAL_MS,
  clampLevel,
  computeBaseStatsBigInt,
  computeDamage,
  computePartyExpShare,
  distributeBossRewards,
  getMapById,
  getMonsterExpReward,
  monstersBossesConfig,
  rollMonsterDrops,
  triggerBreakthrough,
  validateAntiCheatMove,
  validateRateLimit,
  type BossContributionEntry,
  type PlayableMapConfig,
} from '@plka/shared';

export class WorldPlayerState extends Schema {
  @type('string') id = '';
  @type('string') characterId = '';
  @type('boolean') authenticated = false;
  @type('string') partyId = '';
  @type('string') name = 'Đạo Hữu';
  @type('number') level = 1;
  @type('string') exp = '0';
  @type('boolean') pendingBreakthrough = false;
  @type('number') x = 640;
  @type('number') y = 420;
  @type('string') weaponLine = 'nhu_y_kim_co_bong';
  @type('string') stance = 'tieu_tuong';
  @type('string') action = 'idle';
}

export class WorldTargetState extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('number') level = 1;
  @type('number') x = 640;
  @type('number') y = 200;
  @type('string') maxHp = '120';
  @type('string') currentHp = '120';
  @type('boolean') isAlive = true;
}

export class WorldMapState extends Schema {
  @type('string') mapId = 'thien_cung';
  @type({ map: WorldPlayerState }) players = new MapSchema<WorldPlayerState>();
  @type({ map: WorldTargetState }) targets = new MapSchema<WorldTargetState>();
}

export class WorldMapRoom extends Room<WorldMapState> {
  private mapConfig!: PlayableMapConfig;
  private expRewards = new Map<string, bigint>();
  private clientAccounts = new Map<string, { userId?: string; characterId?: string }>();
  private lastAttackAt = new Map<string, number>();
  private antiCheatViolations = new Map<string, number>();
  private damageContributions = new Map<string, Map<string, bigint>>();

  onCreate(options?: { mapId?: string }): void {
    const requestedId = options?.mapId ?? 'thien_cung';
    this.mapConfig = getMapById(requestedId) ?? getMapById('thien_cung')!;

    const state = new WorldMapState();
    state.mapId = this.mapConfig.id;
    this.setState(state);

    this.seedTargets();

    this.onMessage('move', (client, payload: { x?: number; y?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const { width, height } = this.mapConfig.worldSize;
      const check = validateAntiCheatMove(
        player.x,
        player.y,
        Number(payload?.x),
        Number(payload?.y),
        width,
        height
      );
      if (!check.ok) {
        const count = (this.antiCheatViolations.get(client.sessionId) ?? 0) + 1;
        this.antiCheatViolations.set(client.sessionId, count);
        client.send('anti_cheat_warning', { reason: check.reason, violations: count });
        return;
      }
      player.x = check.x;
      player.y = check.y;
    });

    this.onMessage('action', (client, payload: { action?: string; stance?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (typeof payload?.action === 'string') {
        player.action = payload.action.slice(0, 32);
      }
      if (payload?.stance === 'tieu_tuong' || payload?.stance === 'dai_tuong') {
        player.stance = payload.stance;
      }
    });

    this.onMessage(
      'attack_target',
      (client, payload: { targetId?: string; skillId?: string }) => {
        const player = this.state.players.get(client.sessionId);
        const target = payload?.targetId ? this.state.targets.get(payload.targetId) : undefined;
        if (!player || !target || !target.isAlive) return;

        const nowMs = Date.now();
        const prevAtk = this.lastAttackAt.get(client.sessionId) ?? 0;
        if (!validateRateLimit(prevAtk, nowMs, ATTACK_MIN_INTERVAL_MS)) {
          const count = (this.antiCheatViolations.get(client.sessionId) ?? 0) + 1;
          this.antiCheatViolations.set(client.sessionId, count);
          client.send('anti_cheat_warning', {
            reason: 'Tốc độ tung chiêu vượt giới hạn cho phép.',
            violations: count,
          });
          return;
        }
        this.lastAttackAt.set(client.sessionId, nowMs);

        if (Math.hypot(player.x - target.x, player.y - target.y) > 450) return;

        const ignoreOne = payload?.skillId === 'tuyet_tien_diet_the';
        const dmgRes = computeDamage({
          attackerLevel: player.level,
          targetLevel: target.level,
          skillCoeffBps: 10000n,
          ignoreOneSuppression: ignoreOne,
        });

        const dmg = BigInt(dmgRes.damagePerHit);
        const curHp = BigInt(target.currentHp);
        const nextHp = curHp > dmg ? curHp - dmg : 0n;
        target.currentHp = nextHp.toString();

        let contribMap = this.damageContributions.get(target.id);
        if (!contribMap) {
          contribMap = new Map<string, bigint>();
          this.damageContributions.set(target.id, contribMap);
        }
        contribMap.set(client.sessionId, (contribMap.get(client.sessionId) ?? 0n) + dmg);

        let killed = false;
        if (nextHp === 0n) {
          killed = true;
          target.isAlive = false;
          const reward = this.expRewards.get(target.id) ?? 100n;
          const isBoss = Boolean(this.mapConfig.bossId && this.mapConfig.bossId === target.id);

          if (isBoss) {
            const contributions: BossContributionEntry[] = [];
            for (const [sid, totalDmg] of contribMap.entries()) {
              const p = this.state.players.get(sid);
              if (!p) continue;
              contributions.push({
                sessionId: sid,
                name: p.name,
                level: p.level,
                damage: totalDmg,
                partyId: p.partyId || undefined,
              });
            }
            if (contributions.length === 0) {
              contributions.push({
                sessionId: client.sessionId,
                name: player.name,
                level: player.level,
                damage: dmg,
                partyId: player.partyId || undefined,
              });
            }

            const shares = distributeBossRewards({
              bossId: target.id,
              baseExp: reward,
              contributions,
            });
            let mvpName = player.name;
            for (const share of shares) {
              const sharePlayer = this.state.players.get(share.sessionId);
              if (sharePlayer) {
                const prog = applyExpGain(
                  sharePlayer.level,
                  BigInt(sharePlayer.exp),
                  BigInt(share.expReward)
                );
                sharePlayer.level = prog.level;
                sharePlayer.exp = prog.exp.toString();
                sharePlayer.pendingBreakthrough = prog.pendingBreakthrough;
                socialHub.updateClientInfo(share.sessionId, { level: prog.level });
              }
              if (share.isTopDamage) mvpName = share.name;
              const targetClient = this.clients.find((c) => c.sessionId === share.sessionId);
              targetClient?.send('boss_reward_confirmed', {
                bossId: target.id,
                bossName: target.name,
                ...share,
              });
            }
            socialHub.broadcastSystemMessage(
              `[Chiến Báo Boss] ${target.name} đã bị hạ gục tại ${this.mapConfig.name}! MVP: ${mvpName} (${shares.length} người tham chiến).`,
              'world'
            );
          } else {
            const partyId = socialHub.getPartyIdForSession(client.sessionId);
            const partyMembersInMap: WorldPlayerState[] = [];
            if (partyId) {
              for (const p of this.state.players.values()) {
                if (p.partyId === partyId || socialHub.getPartyIdForSession(p.id) === partyId) {
                  partyMembersInMap.push(p);
                }
              }
            }
            if (partyMembersInMap.length === 0) {
              partyMembersInMap.push(player);
            }

            const sharedExp = computePartyExpShare(reward, partyMembersInMap.length);
            for (const member of partyMembersInMap) {
              const prog = applyExpGain(member.level, BigInt(member.exp), sharedExp);
              member.level = prog.level;
              member.exp = prog.exp.toString();
              member.pendingBreakthrough = prog.pendingBreakthrough;
              socialHub.updateClientInfo(member.id, { level: prog.level });

              if (partyMembersInMap.length > 1) {
                const memberClient = this.clients.find((c) => c.sessionId === member.id);
                memberClient?.send('party_exp_shared', {
                  targetId: target.id,
                  targetName: target.name,
                  expReward: sharedExp.toString(),
                  partySize: partyMembersInMap.length,
                });
              }
            }

            const baseMonsterId = target.id.replace(/_\d+$/, '');
            const loot = rollMonsterDrops(baseMonsterId, { counteredNoHit: false });
            if (loot.items.length > 0 || loot.gold > 0n) {
              client.send('loot_dropped', {
                targetId: target.id,
                items: loot.items,
                gold: loot.gold.toString(),
              });
            }
          }

          this.damageContributions.delete(target.id);
          this.clock.setTimeout(() => {
            target.currentHp = target.maxHp;
            target.isAlive = true;
          }, 4000);
        }

        this.broadcast('target_hit', {
          attackerId: client.sessionId,
          targetId: target.id,
          damage: dmg.toString(),
          killed,
        });
      }
    );

    this.onMessage('request_breakthrough', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const res = triggerBreakthrough(player.level, BigInt(player.exp));
      if (res.success) {
        player.level = res.level;
        player.exp = res.exp.toString();
        player.pendingBreakthrough = false;
        socialHub.updateClientInfo(client.sessionId, { level: res.level });
        client.send('breakthrough_result', {
          success: true,
          level: res.level,
          realmName: res.newRealm.realmName,
          subRealmName: res.newRealm.subRealmName,
        });
      }
    });

    this.onMessage('chat_send', (client, payload: { channel?: string; text?: string }) => {
      const channel = payload?.channel === 'party' ? 'party' : 'world';
      const res = socialHub.postChat(client.sessionId, channel, String(payload?.text ?? ''));
      if (!res.ok) {
        client.send('chat_error', { error: res.error });
      }
    });

    this.onMessage('party_create', (client) => {
      const res = socialHub.createParty(client.sessionId);
      if (res.ok) {
        this.syncPartyIdsInRoom();
      } else {
        client.send('party_error', { error: res.error });
      }
    });

    this.onMessage(
      'party_invite',
      (client, payload: { targetSessionId?: string; targetName?: string }) => {
        const res = socialHub.inviteToParty(client.sessionId, {
          targetSessionId: payload?.targetSessionId,
          targetName: payload?.targetName,
        });
        if (!res.ok) {
          client.send('party_error', { error: res.error });
        }
      }
    );

    this.onMessage('party_accept', (client, payload: { partyId?: string }) => {
      const res = socialHub.acceptPartyInvite(client.sessionId, String(payload?.partyId ?? ''));
      if (res.ok) {
        this.syncPartyIdsInRoom();
      } else {
        client.send('party_error', { error: res.error });
      }
    });

    this.onMessage('party_leave', (client) => {
      socialHub.leaveParty(client.sessionId);
      this.syncPartyIdsInRoom();
    });

    this.onMessage('party_kick', (client, payload: { targetSessionId?: string }) => {
      const res = socialHub.kickFromParty(
        client.sessionId,
        String(payload?.targetSessionId ?? '')
      );
      if (res.ok) {
        this.syncPartyIdsInRoom();
      } else {
        client.send('party_error', { error: res.error });
      }
    });

    this.onMessage('npc_interact', (client, payload: { npcId?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !payload?.npcId) return;
      const npc = this.mapConfig.npcs.find((n) => n.id === payload.npcId);
      if (!npc) return;
      if (Math.hypot(player.x - npc.x, player.y - npc.y) > 160) return;

      const isForge = npc.role === 'forge';
      client.send('npc_dialog', {
        npcId: npc.id,
        name: npc.name,
        role: npc.role,
        healed: !isForge,
        greeting: isForge
          ? 'Lò Bát Quái đang rực cháy! Đạo hữu muốn cường hóa sao hay thăng cấp bộ trang bị?'
          : `Chào ${player.name}! Linh khí tại ${this.mapConfig.name} đã giúp đạo hữu điều tức hồi phục toàn bộ sinh lực.`,
      });
    });
  }

  private seedTargets(): void {
    if (this.mapConfig.id === 'thien_cung') {
      const dummies = [
        { id: 'dummy_luyen_khi', name: 'Khôi Lỗi Luyện Khí', level: 1, x: 460, y: 220, exp: 120n },
        { id: 'dummy_truc_co', name: 'Khôi Lỗi Trúc Cơ', level: 14, x: 640, y: 180, exp: 650n },
        { id: 'dummy_ket_dan', name: 'Khôi Lỗi Kết Đan', level: 51, x: 820, y: 220, exp: 2400n },
      ];
      for (const d of dummies) {
        this.addTarget(d.id, d.name, d.level, d.x, d.y, d.exp);
      }
      return;
    }

    const { width, height } = this.mapConfig.worldSize;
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
        this.addTarget(
          `${mDef.id}_${pIdx}`,
          mDef.name,
          mDef.baseLevel,
          pos.x + mIdx * 70,
          pos.y,
          getMonsterExpReward(
            mDef.baseLevel,
            mDef.tier as 'normal' | 'elite' | 'boss'
          )
        );
      });
    });

    if (this.mapConfig.bossId) {
      const bossDef = monstersBossesConfig.monstersAndBosses.find(
        (m) => m.id === this.mapConfig.bossId
      );
      if (bossDef) {
        this.addTarget(
          bossDef.id,
          bossDef.name,
          bossDef.baseLevel,
          Math.round(width * 0.5),
          Math.round(height * 0.38),
          getMonsterExpReward(bossDef.baseLevel, 'boss')
        );
      }
    }
  }

  private addTarget(
    id: string,
    name: string,
    level: number,
    x: number,
    y: number,
    exp: bigint
  ): void {
    const t = new WorldTargetState();
    const stats = computeBaseStatsBigInt(level);
    t.id = id;
    t.name = name;
    t.level = level;
    t.x = x;
    t.y = y;
    t.maxHp = stats.hp.toString();
    t.currentHp = stats.hp.toString();
    t.isAlive = true;
    this.state.targets.set(id, t);
    this.expRewards.set(id, exp);
  }

  private syncPartyIdsInRoom(): void {
    for (const [sid, player] of this.state.players.entries()) {
      player.partyId = socialHub.getPartyIdForSession(sid) ?? '';
    }
  }

  async onJoin(
    client: Client,
    options?: {
      name?: string;
      level?: number;
      weaponLine?: string;
      stance?: string;
      characterId?: string;
      accessToken?: string;
    }
  ): Promise<void> {
    const p = new WorldPlayerState();
    p.id = client.sessionId;
    p.characterId = options?.characterId ? String(options.characterId).slice(0, 64) : '';
    const authUser = options?.accessToken ? await verifyBearerToken(options.accessToken) : null;
    p.authenticated = Boolean(authUser);
    p.name = (options?.name ?? 'Đạo Hữu').toString().slice(0, 20);
    p.level = clampLevel(Number(options?.level ?? 1));
    p.weaponLine = options?.weaponLine ?? 'nhu_y_kim_co_bong';
    p.stance = options?.stance === 'dai_tuong' ? 'dai_tuong' : 'tieu_tuong';
    p.x = this.mapConfig.spawnPoint.x;
    p.y = this.mapConfig.spawnPoint.y;

    socialHub.registerClient({
      sessionId: client.sessionId,
      characterId: p.characterId || undefined,
      name: p.name,
      level: p.level,
      mapId: this.mapConfig.id,
      send: (type, payload) => client.send(type, payload),
    });
    p.partyId = socialHub.getPartyIdForSession(client.sessionId) ?? '';

    this.state.players.set(client.sessionId, p);
    this.clientAccounts.set(client.sessionId, {
      userId: authUser?.userId,
      characterId: p.characterId || undefined,
    });

    client.send('social_init', {
      worldHistory: socialHub.getWorldHistory(),
      party: socialHub.getPartyForSession(client.sessionId),
    });

    console.log(
      `[WorldMapRoom:${this.mapConfig.id}] join ${p.name} (char=${p.characterId || 'local'}, verified=${p.authenticated})`
    );
  }

  onLeave(client: Client): void {
    const info = this.clientAccounts.get(client.sessionId);
    if (info?.characterId) {
      console.log(`[WorldMapRoom:${this.mapConfig.id}] leave char=${info.characterId}`);
    }
    socialHub.unregisterClient(client.sessionId);
    this.syncPartyIdsInRoom();
    this.lastAttackAt.delete(client.sessionId);
    this.antiCheatViolations.delete(client.sessionId);
    for (const contribMap of this.damageContributions.values()) {
      contribMap.delete(client.sessionId);
    }
    this.clientAccounts.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }
}
