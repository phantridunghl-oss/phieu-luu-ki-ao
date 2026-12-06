import {
  computeBaseStats,
  createDefaultEquipment,
  getExpRequiredForNextLevel,
  type EquipmentSetMap,
  type EquipmentSlot,
  type ForgeActionResult,
  type FragmentConvertResult,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
  upgradeEquipmentLevel,
  upgradeEquipmentStar,
  convertFragments,
} from '@plka/shared';
import type { PlayerCharacter } from '../entities/PlayerCharacter';
import type { CloudCharacterDTO } from './AuthService';

export interface PlayerSessionData {
  characterId: string | null;
  userEmail: string | null;
  isCloudSession: boolean;
  name: string;
  level: number;
  exp: bigint;
  expRequired: bigint;
  pendingBreakthrough: boolean;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  posX: number;
  posY: number;
  currentHp: bigint;
  mana: number;
  fury: number;
  spiritArrows: number;
  satKhiStacks: number;
  gold: bigint;
  materials: Record<string, number>;
  equipment: EquipmentSetMap;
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
      characterId: null,
      userEmail: null,
      isCloudSession: false,
      name: opts.name,
      level: opts.level,
      exp: 0n,
      expRequired: getExpRequiredForNextLevel(opts.level),
      pendingBreakthrough: false,
      weaponLine: opts.weaponLine,
      stance: 'tieu_tuong',
      activeSword: 'tru_tien',
      currentMapId: startMap,
      posX: 640,
      posY: 430,
      currentHp: BigInt(stats.hp),
      mana: 100,
      fury: 0,
      spiritArrows: 8,
      satKhiStacks: 0,
      gold: 10000n,
      materials: { ve_thien_cung: 2 },
      equipment: createDefaultEquipment(opts.weaponLine),
      bossRunsUsedToday: 0,
      bossDefeats: {},
      visitedMaps: [startMap],
    };
    return this.data;
  }

  public hydrateFromCloud(email: string, dto: CloudCharacterDTO): PlayerSessionData {
    this.data = {
      characterId: dto.id,
      userEmail: email,
      isCloudSession: true,
      name: dto.name,
      level: dto.level,
      exp: BigInt(dto.exp || '0'),
      expRequired: getExpRequiredForNextLevel(dto.level),
      pendingBreakthrough: false,
      weaponLine: dto.weaponLine,
      stance: dto.stance,
      activeSword: dto.activeSword,
      currentMapId: dto.currentMapId,
      posX: dto.posX,
      posY: dto.posY,
      currentHp: BigInt(dto.currentHp || dto.maxHp),
      mana: 100,
      fury: 0,
      spiritArrows: 8,
      satKhiStacks: 0,
      gold: BigInt(dto.gold || '0'),
      materials: { ...dto.materials },
      equipment: dto.equipment,
      bossRunsUsedToday: dto.bossRunsUsedToday,
      bossDefeats: { ...dto.bossDefeats },
      visitedMaps: [...dto.visitedMaps],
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

  public clearSession(): void {
    this.data = null;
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

  public applyForgeStar(slot: EquipmentSlot): ForgeActionResult {
    const d = this.getOrInit();
    const res = upgradeEquipmentStar({
      item: d.equipment[slot],
      weaponLine: d.weaponLine,
      materials: d.materials,
      gold: d.gold,
    });
    if (res.success) {
      d.equipment[slot] = res.item;
      d.materials = res.materials;
      d.gold = BigInt(res.gold);
    }
    return res;
  }

  public applyForgeLevel(slot: EquipmentSlot): ForgeActionResult {
    const d = this.getOrInit();
    const res = upgradeEquipmentLevel({
      item: d.equipment[slot],
      weaponLine: d.weaponLine,
      materials: d.materials,
      gold: d.gold,
    });
    if (res.outcome !== 'rejected') {
      d.equipment[slot] = res.item;
      d.materials = res.materials;
      d.gold = BigInt(res.gold);
    }
    return res;
  }

  public applyFragmentConvert(fragmentId: string): FragmentConvertResult {
    const d = this.getOrInit();
    const res = convertFragments({ fragmentId, materials: d.materials });
    if (res.success) {
      d.materials = res.materials;
    }
    return res;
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
      posX: Math.round(player.x),
      posY: Math.round(player.y),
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
    player.equipment = d.equipment;
    player.setWeaponLine(d.weaponLine);
    player.stats = computeBaseStats(d.level);
    const maxHp = player.getEffectiveMaxHp();
    player.currentHp = d.currentHp > maxHp || d.currentHp <= 0n ? maxHp : d.currentHp;
    player.mana = d.mana;
    player.fury = d.fury;
    player.spiritArrows = d.spiritArrows;
    player.satKhiStacks = d.satKhiStacks;
  }

  public toPersistencePayload(): Record<string, unknown> {
    const d = this.getOrInit();
    return {
      level: d.level,
      exp: d.exp.toString(),
      currentHp: d.currentHp.toString(),
      weaponLine: d.weaponLine,
      stance: d.stance,
      activeSword: d.activeSword,
      currentMapId: d.currentMapId,
      posX: d.posX,
      posY: d.posY,
      gold: d.gold.toString(),
      materials: d.materials,
      equipment: d.equipment,
      bossRunsUsedToday: d.bossRunsUsedToday,
      bossDefeats: d.bossDefeats,
      visitedMaps: d.visitedMaps,
    };
  }
}

export const playerSession = new PlayerSessionStore();
