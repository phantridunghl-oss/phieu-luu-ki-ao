import { Room, type Client } from 'colyseus';
import { MapSchema, Schema, type } from '@colyseus/schema';
import { clampLevel } from '@plka/shared';

export class PlayerState extends Schema {
  @type('string') id = '';
  @type('string') name = 'Đạo Hữu';
  @type('number') level = 1;
  @type('number') x = 640;
  @type('number') y = 420;
  @type('string') weaponLine = 'nhu_y_kim_co_bong';
  @type('string') stance = 'tieu_tuong';
  @type('string') action = 'idle';
}

export class ThienCungState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}

export class ThienCungRoom extends Room<ThienCungState> {
  private readonly worldWidth = 1280;
  private readonly worldHeight = 720;

  onCreate(): void {
    this.setState(new ThienCungState());

    this.onMessage('move', (client, payload: { x?: number; y?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const nx = typeof payload?.x === 'number' && Number.isFinite(payload.x) ? payload.x : player.x;
      const ny = typeof payload?.y === 'number' && Number.isFinite(payload.y) ? payload.y : player.y;
      // Kiểm tra biên & chống teleport tức thời (> 160px mỗi tick)
      const dx = nx - player.x;
      const dy = ny - player.y;
      if (Math.hypot(dx, dy) > 160) return;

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
