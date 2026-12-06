import { Room, type Client } from 'colyseus';
import { MapSchema, Schema, type } from '@colyseus/schema';
import {
  applyExpGain,
  clampLevel,
  computeBaseStatsBigInt,
  computeDamage,
  triggerBreakthrough,
} from '@plka/shared';

export class PlayerState extends Schema {
  @type('string') id = '';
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

export class TrainingDummyState extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('number') level = 1;
  @type('number') x = 640;
  @type('number') y = 200;
  @type('string') maxHp = '120';
  @type('string') currentHp = '120';
  @type('boolean') isAlive = true;
}

export class ThienCungState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: TrainingDummyState }) dummies = new MapSchema<TrainingDummyState>();
}

const DUMMY_EXP_REWARD: Record<string, bigint> = {
  dummy_luyen_khi: 120n,
  dummy_truc_co: 650n,
  dummy_ket_dan: 2400n,
};

export class ThienCungRoom extends Room<ThienCungState> {
  private readonly worldWidth = 1280;
  private readonly worldHeight = 720;

  onCreate(): void {
    this.setState(new ThienCungState());

    const seedDummies = [
      { id: 'dummy_luyen_khi', name: 'Khôi Lỗi Luyện Khí', level: 1, x: 460, y: 220 },
      { id: 'dummy_truc_co', name: 'Khôi Lỗi Trúc Cơ', level: 14, x: 640, y: 180 },
      { id: 'dummy_ket_dan', name: 'Khôi Lỗi Kết Đan', level: 51, x: 820, y: 220 },
    ];
    for (const d of seedDummies) {
      const ds = new TrainingDummyState();
      const stats = computeBaseStatsBigInt(d.level);
      ds.id = d.id;
      ds.name = d.name;
      ds.level = d.level;
      ds.x = d.x;
      ds.y = d.y;
      ds.maxHp = stats.hp.toString();
      ds.currentHp = stats.hp.toString();
      ds.isAlive = true;
      this.state.dummies.set(d.id, ds);
    }

    this.onMessage('move', (client, payload: { x?: number; y?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const nx = typeof payload?.x === 'number' && Number.isFinite(payload.x) ? payload.x : player.x;
      const ny = typeof payload?.y === 'number' && Number.isFinite(payload.y) ? payload.y : player.y;
      if (Math.hypot(nx - player.x, ny - player.y) > 200) return;

      player.x = Math.max(48, Math.min(this.worldWidth - 48, nx));
      player.y = Math.max(48, Math.min(this.worldHeight - 48, ny));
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
      'attack_dummy',
      (client, payload: { targetId?: string; skillId?: string }) => {
        const player = this.state.players.get(client.sessionId);
        const dummy = payload?.targetId ? this.state.dummies.get(payload.targetId) : undefined;
        if (!player || !dummy || !dummy.isAlive) return;

        // Kiểm tra tầm đánh tối đa chống đánh xuyên bản đồ
        if (Math.hypot(player.x - dummy.x, player.y - dummy.y) > 420) return;

        const ignoreOne = payload?.skillId === 'tuyet_tien_diet_the';
        const dmgRes = computeDamage({
          attackerLevel: player.level,
          targetLevel: dummy.level,
          skillCoeffBps: 10000n,
          ignoreOneSuppression: ignoreOne,
        });

        const dmg = BigInt(dmgRes.damagePerHit);
        const curHp = BigInt(dummy.currentHp);
        const nextHp = curHp > dmg ? curHp - dmg : 0n;
        dummy.currentHp = nextHp.toString();

        let killed = false;
        if (nextHp === 0n) {
          killed = true;
          dummy.isAlive = false;
          const expGain = DUMMY_EXP_REWARD[dummy.id] ?? 100n;
          const prog = applyExpGain(player.level, BigInt(player.exp), expGain);
          player.level = prog.level;
          player.exp = prog.exp.toString();
          player.pendingBreakthrough = prog.pendingBreakthrough;

          this.clock.setTimeout(() => {
            dummy.currentHp = dummy.maxHp;
            dummy.isAlive = true;
          }, 4000);
        }

        this.broadcast('dummy_hit', {
          attackerId: client.sessionId,
          targetId: dummy.id,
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

  onJoin(
    client: Client,
    options?: { name?: string; level?: number; weaponLine?: string; stance?: string }
  ): void {
    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = (options?.name ?? 'Đạo Hữu').toString().slice(0, 20);
    p.level = clampLevel(Number(options?.level ?? 1));
    p.weaponLine = options?.weaponLine ?? 'nhu_y_kim_co_bong';
    p.stance = options?.stance === 'dai_tuong' ? 'dai_tuong' : 'tieu_tuong';
    p.x = 640;
    p.y = 420;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client): void {
    this.state.players.delete(client.sessionId);
  }
}
