// ==========================================================
// PHIÊU LƯU KÌ ẢO — Character Persistence Repository
// Server là nguồn thẩm quyền duy nhất: luôn tính lại base_atk / max_hp
// theo combatMath.ts (Excel 9.999 cấp) và kiểm tra quyền sở hữu user_id.
// ==========================================================

import crypto from 'node:crypto';
import {
  clampLevel,
  computeBaseStats,
  computeEquipmentBonuses,
  createDefaultEquipment,
  getMapById,
  type EquipmentSetMap,
  type EquipmentSlot,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
} from '@plka/shared';
import type { SupabaseClient } from '@supabase/supabase-js';

export const MAX_CHARACTERS_PER_ACCOUNT = 3;

export interface CharacterPersistenceSnapshot {
  id: string;
  userId: string;
  name: string;
  level: number;
  exp: string;
  realmIndex: number;
  subRealmIndex: number;
  baseAtk: string;
  maxHp: string;
  currentHp: string;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  posX: number;
  posY: number;
  gold: string;
  materials: Record<string, number>;
  equipment: EquipmentSetMap;
  bossRunsUsedToday: number;
  bossDefeats: Record<string, number>;
  visitedMaps: string[];
  updatedAt: string;
}

export interface CreateCharacterInput {
  userId: string;
  email: string;
  name: string;
  weaponLine: WeaponLineId;
}

export interface SaveCharacterInput {
  characterId: string;
  userId: string;
  reason: string;
  level: number;
  exp: string;
  currentHp: string;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  posX: number;
  posY: number;
  gold: string;
  materials: Record<string, number>;
  equipment: EquipmentSetMap;
  bossRunsUsedToday: number;
  bossDefeats: Record<string, number>;
  visitedMaps: string[];
}

export interface ICharacterRepository {
  listByUser(userId: string): Promise<CharacterPersistenceSnapshot[]>;
  createCharacter(input: CreateCharacterInput): Promise<CharacterPersistenceSnapshot>;
  getByIdForUser(characterId: string, userId: string): Promise<CharacterPersistenceSnapshot | null>;
  saveForUser(input: SaveCharacterInput): Promise<CharacterPersistenceSnapshot>;
}

function sanitizeCharacterName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 24) {
    throw new Error('Tên nhân vật phải từ 2 đến 24 ký tự.');
  }
  return clean;
}

function sanitizeMaterials(raw: Record<string, number>): Record<string, number> {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const qty = Math.floor(Number(v));
    if (Number.isFinite(qty) && qty >= 0) {
      clean[k] = qty;
    }
  }
  return clean;
}

function sanitizeEquipment(raw: EquipmentSetMap | undefined, weaponLine: WeaponLineId): EquipmentSetMap {
  const fallback = createDefaultEquipment(weaponLine);
  if (!raw) return fallback;
  const slots: EquipmentSlot[] = ['weapon', 'helmet', 'armor', 'bracers', 'boots'];
  for (const slot of slots) {
    const item = raw[slot];
    if (!item) continue;
    fallback[slot] = {
      slot,
      itemId: String(item.itemId || fallback[slot].itemId),
      name: String(item.name || fallback[slot].name),
      upgradeLevel: Math.min(5, Math.max(1, Math.floor(Number(item.upgradeLevel ?? 1)))),
      stars: Math.min(5, Math.max(0, Math.floor(Number(item.stars ?? 0)))),
      pityLuck: Math.min(100, Math.max(0, Math.floor(Number(item.pityLuck ?? 0)))),
    };
  }
  return fallback;
}

function computeAuthoritativeFields(input: {
  level: number;
  exp: string;
  currentHp: string;
  weaponLine: WeaponLineId;
  currentMapId: string;
  gold: string;
  equipment: EquipmentSetMap;
}) {
  const level = clampLevel(input.level);
  const baseStats = computeBaseStats(level);
  const eqBonuses = computeEquipmentBonuses(input.equipment);
  const effectiveMaxHp = BigInt(baseStats.hp) + BigInt(eqBonuses.bonusHp);

  let expBig = 0n;
  try {
    expBig = BigInt(input.exp);
    if (expBig < 0n) expBig = 0n;
  } catch {
    expBig = 0n;
  }

  let hpBig = effectiveMaxHp;
  try {
    const parsedHp = BigInt(input.currentHp);
    hpBig = parsedHp < 0n ? 0n : parsedHp > effectiveMaxHp ? effectiveMaxHp : parsedHp;
  } catch {
    hpBig = effectiveMaxHp;
  }

  let goldBig = 0n;
  try {
    goldBig = BigInt(input.gold);
    if (goldBig < 0n) goldBig = 0n;
  } catch {
    goldBig = 0n;
  }

  const validMap = getMapById(input.currentMapId) ? input.currentMapId : 'thien_cung';

  return {
    level,
    exp: expBig.toString(),
    realmIndex: baseStats.realm.realmIndex,
    subRealmIndex: baseStats.realm.subRealmIndex,
    baseAtk: baseStats.atk,
    maxHp: effectiveMaxHp.toString(),
    currentHp: hpBig.toString(),
    validMap,
    gold: goldBig.toString(),
    bonusDef: eqBonuses.bonusDef,
    bonusAtk: eqBonuses.bonusAtk,
  };
}

/**
 * Triển khai lưu trữ trong bộ nhớ dùng cho kiểm thử tự động và Local Mode.
 */
export class InMemoryCharacterRepository implements ICharacterRepository {
  private chars = new Map<string, CharacterPersistenceSnapshot>();
  public readonly transactionLogs: Array<{ characterId: string; reason: string; createdAt: string }> = [];

  async listByUser(userId: string): Promise<CharacterPersistenceSnapshot[]> {
    return Array.from(this.chars.values())
      .filter((c) => c.userId === userId)
      .map((c) => structuredClone(c));
  }

  async createCharacter(input: CreateCharacterInput): Promise<CharacterPersistenceSnapshot> {
    const cleanName = sanitizeCharacterName(input.name);
    const existing = await this.listByUser(input.userId);
    if (existing.length >= MAX_CHARACTERS_PER_ACCOUNT) {
      throw new Error(`Mỗi tài khoản chỉ được tạo tối đa ${MAX_CHARACTERS_PER_ACCOUNT} nhân vật.`);
    }
    const nameTaken = Array.from(this.chars.values()).some(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (nameTaken) {
      throw new Error('Tên nhân vật đã có đạo hữu khác sử dụng.');
    }

    const eq = createDefaultEquipment(input.weaponLine);
    const auth = computeAuthoritativeFields({
      level: 1,
      exp: '0',
      currentHp: '999999',
      weaponLine: input.weaponLine,
      currentMapId: 'thien_cung',
      gold: '10000',
      equipment: eq,
    });

    const now = new Date().toISOString();
    const char: CharacterPersistenceSnapshot = {
      id: crypto.randomUUID(),
      userId: input.userId,
      name: cleanName,
      level: auth.level,
      exp: auth.exp,
      realmIndex: auth.realmIndex,
      subRealmIndex: auth.subRealmIndex,
      baseAtk: auth.baseAtk,
      maxHp: auth.maxHp,
      currentHp: auth.currentHp,
      weaponLine: input.weaponLine,
      stance: 'tieu_tuong',
      activeSword: 'tru_tien',
      currentMapId: 'thien_cung',
      posX: 640,
      posY: 430,
      gold: '10000',
      materials: { ve_thien_cung: 2 },
      equipment: eq,
      bossRunsUsedToday: 0,
      bossDefeats: {},
      visitedMaps: ['thien_cung'],
      updatedAt: now,
    };

    this.chars.set(char.id, structuredClone(char));
    this.transactionLogs.push({ characterId: char.id, reason: 'character_create', createdAt: now });
    return structuredClone(char);
  }

  async getByIdForUser(characterId: string, userId: string): Promise<CharacterPersistenceSnapshot | null> {
    const found = this.chars.get(characterId);
    if (!found || found.userId !== userId) return null;
    return structuredClone(found);
  }

  async saveForUser(input: SaveCharacterInput): Promise<CharacterPersistenceSnapshot> {
    const existing = this.chars.get(input.characterId);
    if (!existing || existing.userId !== input.userId) {
      throw new Error('Không tìm thấy nhân vật hoặc không có quyền truy cập.');
    }

    const cleanEq = sanitizeEquipment(input.equipment, input.weaponLine);
    const auth = computeAuthoritativeFields({
      level: input.level,
      exp: input.exp,
      currentHp: input.currentHp,
      weaponLine: input.weaponLine,
      currentMapId: input.currentMapId,
      gold: input.gold,
      equipment: cleanEq,
    });

    const now = new Date().toISOString();
    const updated: CharacterPersistenceSnapshot = {
      ...existing,
      level: auth.level,
      exp: auth.exp,
      realmIndex: auth.realmIndex,
      subRealmIndex: auth.subRealmIndex,
      baseAtk: auth.baseAtk,
      maxHp: auth.maxHp,
      currentHp: auth.currentHp,
      weaponLine: input.weaponLine,
      stance: input.stance === 'dai_tuong' ? 'dai_tuong' : 'tieu_tuong',
      activeSword: input.activeSword,
      currentMapId: auth.validMap,
      posX: Math.round(Number(input.posX) || 640),
      posY: Math.round(Number(input.posY) || 430),
      gold: auth.gold,
      materials: sanitizeMaterials(input.materials),
      equipment: cleanEq,
      bossRunsUsedToday: Math.min(3, Math.max(0, Math.floor(Number(input.bossRunsUsedToday) || 0))),
      bossDefeats: input.bossDefeats ?? {},
      visitedMaps: Array.isArray(input.visitedMaps) && input.visitedMaps.length > 0
        ? input.visitedMaps
        : ['thien_cung'],
      updatedAt: now,
    };

    this.chars.set(updated.id, structuredClone(updated));
    this.transactionLogs.push({ characterId: updated.id, reason: input.reason, createdAt: now });
    return structuredClone(updated);
  }
}

/**
 * Triển khai lưu trữ thực tế lên PostgreSQL Supabase (bằng service_role).
 */
export class SupabaseCharacterRepository implements ICharacterRepository {
  constructor(private admin: SupabaseClient) {}

  private async ensureUserRow(userId: string, email: string): Promise<number> {
    const { data: existing } = await this.admin
      .from('users')
      .select('id, max_characters')
      .eq('id', userId)
      .maybeSingle();

    if (existing) {
      return existing.max_characters ?? MAX_CHARACTERS_PER_ACCOUNT;
    }

    await this.admin.from('users').insert({
      id: userId,
      email,
      max_characters: MAX_CHARACTERS_PER_ACCOUNT,
    });
    return MAX_CHARACTERS_PER_ACCOUNT;
  }

  async listByUser(userId: string): Promise<CharacterPersistenceSnapshot[]> {
    const { data, error } = await this.admin
      .from('characters')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error || !data) return [];

    const results: CharacterPersistenceSnapshot[] = [];
    for (const row of data) {
      const full = await this.getByIdForUser(row.id, userId);
      if (full) results.push(full);
    }
    return results;
  }

  async createCharacter(input: CreateCharacterInput): Promise<CharacterPersistenceSnapshot> {
    const cleanName = sanitizeCharacterName(input.name);
    const maxChars = await this.ensureUserRow(input.userId, input.email);

    const { count } = await this.admin
      .from('characters')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', input.userId);

    if ((count ?? 0) >= maxChars) {
      throw new Error(`Mỗi tài khoản chỉ được tạo tối đa ${maxChars} nhân vật.`);
    }

    const eq = createDefaultEquipment(input.weaponLine);
    const auth = computeAuthoritativeFields({
      level: 1,
      exp: '0',
      currentHp: '999999',
      weaponLine: input.weaponLine,
      currentMapId: 'thien_cung',
      gold: '10000',
      equipment: eq,
    });

    const { data: created, error } = await this.admin
      .from('characters')
      .insert({
        user_id: input.userId,
        name: cleanName,
        level: auth.level,
        exp: auth.exp,
        realm_index: auth.realmIndex,
        sub_realm_index: auth.subRealmIndex,
        active_weapon_line: input.weaponLine,
        active_stance: 'tieu_tuong',
        current_map_id: 'thien_cung',
        pos_x: 640,
        pos_y: 430,
        gold: '10000',
        last_saved_reason: 'character_create',
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(error?.message?.includes('duplicate') ? 'Tên nhân vật đã tồn tại.' : (error?.message ?? 'Không thể tạo nhân vật.'));
    }

    await this.admin.from('character_stats').insert({
      character_id: created.id,
      base_atk: auth.baseAtk,
      bonus_atk: auth.bonusAtk,
      max_hp: auth.maxHp,
      current_hp: auth.currentHp,
      defense: auth.bonusDef,
    });

    await this.admin.from('materials').insert({
      character_id: created.id,
      material_id: 've_thien_cung',
      quantity: 2,
    });

    await this.admin.from('progression').insert({
      character_id: created.id,
      unlocked_maps: ['thien_cung'],
      boss_defeats: {},
      unlocked_swords: [],
      kiem_tran_unlocked: false,
      data_version: '1.0.0',
    });

    for (const item of Object.values(eq)) {
      const { data: invRow } = await this.admin
        .from('inventories')
        .insert({
          character_id: created.id,
          item_id: item.itemId,
          item_type: item.slot === 'weapon' ? 'weapon' : 'armor',
          quantity: 1,
          upgrade_level: item.upgradeLevel,
          stars: item.stars,
          pity_luck: item.pityLuck,
          metadata: { name: item.name },
        })
        .select('id')
        .single();

      if (invRow) {
        await this.admin.from('equipment').insert({
          character_id: created.id,
          slot: item.slot,
          inventory_item_id: invRow.id,
        });
      }
    }

    return (await this.getByIdForUser(created.id, input.userId))!;
  }

  async getByIdForUser(characterId: string, userId: string): Promise<CharacterPersistenceSnapshot | null> {
    const { data: charRow } = await this.admin
      .from('characters')
      .select('*')
      .eq('id', characterId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!charRow) return null;

    const [{ data: statsRow }, { data: matRows }, { data: progRow }, { data: eqRows }] = await Promise.all([
      this.admin.from('character_stats').select('*').eq('character_id', characterId).maybeSingle(),
      this.admin.from('materials').select('*').eq('character_id', characterId),
      this.admin.from('progression').select('*').eq('character_id', characterId).maybeSingle(),
      this.admin
        .from('equipment')
        .select('slot, inventories(item_id, upgrade_level, stars, pity_luck, metadata)')
        .eq('character_id', characterId),
    ]);

    const materials: Record<string, number> = {};
    for (const m of matRows ?? []) {
      materials[m.material_id] = m.quantity;
    }

    const eq = createDefaultEquipment(charRow.active_weapon_line as WeaponLineId);
    for (const row of (eqRows ?? []) as Array<{ slot: string; inventories: any }>) {
      const slot = row.slot as EquipmentSlot;
      const inv = row.inventories;
      if (inv && eq[slot]) {
        eq[slot] = {
          slot,
          itemId: inv.item_id,
          name: inv.metadata?.name ?? eq[slot].name,
          upgradeLevel: inv.upgrade_level ?? 1,
          stars: inv.stars ?? 0,
          pityLuck: inv.pity_luck ?? 0,
        };
      }
    }

    const auth = computeAuthoritativeFields({
      level: charRow.level,
      exp: String(charRow.exp ?? '0'),
      currentHp: String(statsRow?.current_hp ?? '999999999'),
      weaponLine: charRow.active_weapon_line as WeaponLineId,
      currentMapId: charRow.current_map_id,
      gold: String(charRow.gold ?? '0'),
      equipment: eq,
    });

    return {
      id: charRow.id,
      userId: charRow.user_id,
      name: charRow.name,
      level: auth.level,
      exp: auth.exp,
      realmIndex: auth.realmIndex,
      subRealmIndex: auth.subRealmIndex,
      baseAtk: auth.baseAtk,
      maxHp: auth.maxHp,
      currentHp: auth.currentHp,
      weaponLine: charRow.active_weapon_line as WeaponLineId,
      stance: (charRow.active_stance as StaffStance) || 'tieu_tuong',
      activeSword: 'tru_tien',
      currentMapId: auth.validMap,
      posX: charRow.pos_x ?? 640,
      posY: charRow.pos_y ?? 430,
      gold: auth.gold,
      materials,
      equipment: eq,
      bossRunsUsedToday: 0,
      bossDefeats: (progRow?.boss_defeats as Record<string, number>) ?? {},
      visitedMaps: (progRow?.unlocked_maps as string[]) ?? ['thien_cung'],
      updatedAt: charRow.updated_at ?? new Date().toISOString(),
    };
  }

  async saveForUser(input: SaveCharacterInput): Promise<CharacterPersistenceSnapshot> {
    const existing = await this.getByIdForUser(input.characterId, input.userId);
    if (!existing) {
      throw new Error('Không tìm thấy nhân vật hoặc không có quyền sở hữu.');
    }

    const cleanEq = sanitizeEquipment(input.equipment, input.weaponLine);
    const auth = computeAuthoritativeFields({
      level: input.level,
      exp: input.exp,
      currentHp: input.currentHp,
      weaponLine: input.weaponLine,
      currentMapId: input.currentMapId,
      gold: input.gold,
      equipment: cleanEq,
    });

    await this.admin
      .from('characters')
      .update({
        level: auth.level,
        exp: auth.exp,
        realm_index: auth.realmIndex,
        sub_realm_index: auth.subRealmIndex,
        active_weapon_line: input.weaponLine,
        active_stance: input.stance === 'dai_tuong' ? 'dai_tuong' : 'tieu_tuong',
        current_map_id: auth.validMap,
        pos_x: Math.round(Number(input.posX) || 640),
        pos_y: Math.round(Number(input.posY) || 430),
        gold: auth.gold,
        last_saved_reason: input.reason,
      })
      .eq('id', input.characterId)
      .eq('user_id', input.userId);

    await this.admin
      .from('character_stats')
      .upsert({
        character_id: input.characterId,
        base_atk: auth.baseAtk,
        bonus_atk: auth.bonusAtk,
        max_hp: auth.maxHp,
        current_hp: auth.currentHp,
        defense: auth.bonusDef,
      });

    const cleanMats = sanitizeMaterials(input.materials);
    for (const [materialId, quantity] of Object.entries(cleanMats)) {
      await this.admin.from('materials').upsert({
        character_id: input.characterId,
        material_id: materialId,
        quantity,
      });
    }

    await this.admin.from('progression').upsert({
      character_id: input.characterId,
      unlocked_maps: input.visitedMaps,
      boss_defeats: input.bossDefeats,
      data_version: '1.0.0',
    });

    const { data: eqRows } = await this.admin
      .from('equipment')
      .select('slot, inventory_item_id')
      .eq('character_id', input.characterId);

    for (const row of eqRows ?? []) {
      const slot = row.slot as EquipmentSlot;
      const item = cleanEq[slot];
      if (item && row.inventory_item_id) {
        await this.admin
          .from('inventories')
          .update({
            item_id: item.itemId,
            upgrade_level: item.upgradeLevel,
            stars: item.stars,
            pity_luck: item.pityLuck,
            metadata: { name: item.name },
          })
          .eq('id', row.inventory_item_id);
      }
    }

    const mappedReason =
      input.reason === 'realm_breakthrough'
        ? 'realm_breakthrough'
        : input.reason === 'forge_upgrade'
        ? 'forge_upgrade'
        : input.reason === 'boss_reward'
        ? 'boss_reward'
        : 'level_up';

    await this.admin.from('transactions').insert({
      character_id: input.characterId,
      action_type: mappedReason,
      notes: input.reason,
    });

    return (await this.getByIdForUser(input.characterId, input.userId))!;
  }
}
