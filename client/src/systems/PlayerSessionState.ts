import {
  computeBaseStats,
  getExpRequiredForNextLevel,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
} from '@plka/shared';
import type { PlayerCharacter } from '../entities/PlayerCharacter';

export interface PlayerSessionData {
  name: string;
  level: number;
  exp: bigint;
  expRequired: bigint;
  pendingBreakthrough: boolean;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  currentHp: bigint;
  mana: number;
  fury: number;
  spiritArrows: number;
  satKhiStacks: number;
  gold: bigint;
  visitedMaps: string[];
}

class PlayerSessionStore {
  private data: PlayerSessionData | null = null;

  public initNew(opts: {
    name: string;
    level: number;
    weaponLine: WeaponLineId;
    startMapId?: string;
  }): PlayerSessionData {
    const stats = computeBaseStats(opts.level);
    const startMap = opts.startMapId ?? 'thien_cung';
    this.data = {
      name: opts.name,
      level: opts.level,
      exp: 0n,
      expRequired: getExpRequiredForNextLevel(opts.level),
      pendingBreakthrough: false,
      weaponLine: opts.weaponLine,
      stance: 'tieu_tuong',
      activeSword: 'tru_tien',
      currentMapId: startMap,
      currentHp: BigInt(stats.hp),
      mana: 100,
      fury: 0,
      spiritArrows: 8,
      satKhiStacks: 0,
      gold: 1000n,
      visitedMaps: [startMap],
    };
    return this.data;
  }

  public getOrInit(): PlayerSessionData {
    if (!this.data) {
      return this.initNew({
        name: 'Tôn Hành Giả',
        level: 1,
        weaponLine: 'nhu_y_kim_co_bong',
      });
    }
    return this.data;
  }

  public saveFromPlayer(player: PlayerCharacter, mapId: string): void {
    const existing = this.getOrInit();
    const visited = existing.visitedMaps.includes(mapId)
      ? existing.visitedMaps
      : [...existing.visitedMaps, mapId];
    this.data = {
      ...existing,
      name: player.name,
      level: player.level,
      exp: player.exp,
      expRequired: player.expRequired,
      pendingBreakthrough: player.pendingBreakthrough,
      weaponLine: player.weaponLine,
      stance: player.stance,
      activeSword: player.activeSword,
      currentMapId: mapId,
      currentHp: player.currentHp,
      mana: player.mana,
      fury: player.fury,
      spiritArrows: player.spiritArrows,
      satKhiStacks: player.satKhiStacks,
      visitedMaps: visited,
    };
  }

  public applyToPlayer(player: PlayerCharacter): void {
    const d = this.getOrInit();
    player.name = d.name;
    player.level = d.level;
    player.exp = d.exp;
    player.expRequired = d.expRequired;
    player.pendingBreakthrough = d.pendingBreakthrough;
    player.stance = d.stance;
    player.activeSword = d.activeSword;
    player.setWeaponLine(d.weaponLine);
    player.stats = computeBaseStats(d.level);
    const maxHp = BigInt(player.stats.hp);
    player.currentHp = d.currentHp > maxHp || d.currentHp <= 0n ? maxHp : d.currentHp;
    player.mana = d.mana;
    player.fury = d.fury;
    player.spiritArrows = d.spiritArrows;
    player.satKhiStacks = d.satKhiStacks;
  }
}

export const playerSession = new PlayerSessionStore();
