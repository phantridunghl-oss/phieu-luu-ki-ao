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
  materials: Record<string, number>;
  bossRunsUsedToday: number;
  bossDefeats: Record<string, number>;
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
      materials: {
        ve_thien_cung: 2,
      },
      bossRunsUsedToday: 0,
      bossDefeats: {},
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

  public addMaterial(materialId: string, qty: number): void {
    const d = this.getOrInit();
    d.materials[materialId] = (d.materials[materialId] ?? 0) + Math.max(0, qty);
  }

  public addGold(amount: bigint): void {
    const d = this.getOrInit();
    d.gold += amount;
  }

  public recordBossDefeat(bossId: string, usedTicket: boolean): void {
    const d = this.getOrInit();
    d.bossDefeats[bossId] = (d.bossDefeats[bossId] ?? 0) + 1;
    if (usedTicket) {
      d.materials.ve_thien_cung = Math.max(0, (d.materials.ve_thien_cung ?? 0) - 1);
    } else {
      d.bossRunsUsedToday = Math.min(3, d.bossRunsUsedToday + 1);
    }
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
