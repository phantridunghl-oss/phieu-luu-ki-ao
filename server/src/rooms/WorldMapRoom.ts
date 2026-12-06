import { Room, type Client } from 'colyseus';
import { MapSchema, Schema, type } from '@colyseus/schema';
import { verifyBearerToken } from '../auth/authMiddleware';
import {
  applyExpGain,
  clampLevel,
  computeBaseStatsBigInt,
  computeDamage,
  getMapById,
  monstersBossesConfig,
  rollMonsterDrops,
  triggerBreakthrough,
  type PlayableMapConfig,
} from '@plka/shared';

export class WorldPlayerState extends Schema {
  @type('string') id = '';
  @type('string') characterId = '';
  @type('boolean') authenticated = false;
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
      const nx = typeof payload?.x === 'number' && Number.isFinite(payload.x) ? payload.x : player.x;
      const ny = typeof payload?.y === 'number' && Number.isFinite(payload.y) ? payload.y : player.y;
      if (Math.hypot(nx - player.x, ny - player.y) > 220) return;

      const { width, height } = this.mapConfig.worldSize;
      player.x = Math.max(36, Math.min(width - 36, nx));
      player.y = Math.max(36, Math.min(height - 36, ny));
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

        let killed = false;
        if (nextHp === 0n) {
          killed = true;
          target.isAlive = false;
          const reward = this.expRewards.get(target.id) ?? 100n;
          const prog = applyExpGain(player.level, BigInt(player.exp), reward);
          player.level = prog.level;
          player.exp = prog.exp.toString();
          player.pendingBreakthrough = prog.pendingBreakthrough;

          const baseMonsterId = target.id.replace(/_\d+$/, '');
          const loot = rollMonsterDrops(baseMonsterId, { counteredNoHit: false });
          if (loot.items.length > 0 || loot.gold > 0n) {
            client.send('loot_dropped', {
              targetId: target.id,
              items: loot.items,
              gold: loot.gold.toString(),
            });
          }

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
        client.send('breakthrough_result', {
          success: true,
          level: res.level,
          realmName: res.newRealm.realmName,
          subRealmName: res.newRealm.subRealmName,
        });
      }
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
          BigInt(mDef.baseLevel * 45)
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
          BigInt(bossDef.baseLevel * 180)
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
    this.state.players.set(client.sessionId, p);
    this.clientAccounts.set(client.sessionId, {
      userId: authUser?.userId,
      characterId: p.characterId || undefined,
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
    this.clientAccounts.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }
}
