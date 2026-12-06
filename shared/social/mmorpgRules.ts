// ==========================================================
// PHIÊU LƯU KÌ ẢO — Shared MMORPG Social, Boss & Anti-Cheat Rules
// ==========================================================

import { rollMonsterDrops, type DroppedLootItem } from '../combat/lootTable';

export const MAX_PARTY_SIZE = 4;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_RATE_LIMIT_MS = 1200;
export const ATTACK_MIN_INTERVAL_MS = 180;
export const MOVE_MAX_DELTA_PER_PACKET = 240;
export const CHAT_HISTORY_LIMIT = 40;

export type ChatChannel = 'world' | 'party' | 'system';

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  senderId: string;
  senderName: string;
  senderLevel: number;
  partyId?: string;
  text: string;
  timestamp: number;
}

export interface PartyMemberSnapshot {
  sessionId: string;
  characterId?: string;
  name: string;
  level: number;
  mapId: string;
  isLeader: boolean;
}

export interface PartySnapshot {
  id: string;
  leaderId: string;
  members: PartyMemberSnapshot[];
  createdAt: number;
}

export interface BossContributionEntry {
  sessionId: string;
  name: string;
  level: number;
  damage: bigint;
  partyId?: string;
}

export interface BossRewardShare {
  sessionId: string;
  name: string;
  damage: string;
  contributionPct: number;
  expReward: string;
  goldReward: string;
  items: DroppedLootItem[];
  isTopDamage: boolean;
}

/**
 * Làm sạch văn bản chat: loại bỏ thẻ HTML (<, >), ký tự điều khiển, cắt khoảng trắng
 * và giới hạn tối đa CHAT_MAX_LENGTH ký tự.
 */
export function sanitizeChatText(raw: string): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.slice(0, CHAT_MAX_LENGTH);
}

/**
 * Kiểm tra giới hạn tần suất (chống spam chat / đánh nhanh bất thường).
 */
export function validateRateLimit(
  lastActionMs: number,
  nowMs: number,
  minIntervalMs: number
): boolean {
  if (!Number.isFinite(nowMs) || !Number.isFinite(minIntervalMs)) return false;
  if (lastActionMs <= 0) return true;
  return nowMs - lastActionMs >= minIntervalMs;
}

/**
 * Kiểm tra di chuyển hợp lệ ở phía server để chặn teleport hack / NaN.
 */
export function validateAntiCheatMove(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  worldW: number,
  worldH: number
): { ok: boolean; x: number; y: number; reason?: string } {
  if (
    !Number.isFinite(prevX) ||
    !Number.isFinite(prevY) ||
    !Number.isFinite(nextX) ||
    !Number.isFinite(nextY)
  ) {
    return { ok: false, x: prevX, y: prevY, reason: 'Tọa độ di chuyển không hợp lệ.' };
  }

  const dist = Math.hypot(nextX - prevX, nextY - prevY);
  if (dist > MOVE_MAX_DELTA_PER_PACKET) {
    return {
      ok: false,
      x: prevX,
      y: prevY,
      reason: `Tốc độ di chuyển bất thường (${Math.round(dist)}px > ${MOVE_MAX_DELTA_PER_PACKET}px).`,
    };
  }

  const minBound = 36;
  const maxX = Math.max(minBound, worldW - 36);
  const maxY = Math.max(minBound, worldH - 36);
  return {
    ok: true,
    x: Math.max(minBound, Math.min(maxX, nextX)),
    y: Math.max(minBound, Math.min(maxY, nextY)),
  };
}

/**
 * Tính EXP chia tổ đội trong cùng bản đồ:
 * Tổng EXP thưởng thêm +20% mỗi đồng đội (từ người thứ 2) rồi chia đều.
 */
export function computePartyExpShare(baseExp: bigint, partyMemberCountInMap: number): bigint {
  const safeBase = baseExp < 1n ? 1n : baseExp;
  const n = Math.floor(partyMemberCountInMap);
  if (n <= 1) return safeBase;
  const total = (safeBase * BigInt(100 + (n - 1) * 20)) / 100n;
  const perMember = total / BigInt(n);
  return perMember < 1n ? 1n : perMember;
}

/**
 * Phân chia phần thưởng Boss theo đóng góp sát thương BigInt có thẩm quyền ở server.
 */
export function distributeBossRewards(params: {
  bossId: string;
  baseExp: bigint;
  contributions: BossContributionEntry[];
  rng?: () => number;
}): BossRewardShare[] {
  const valid = params.contributions.filter((c) => c.damage > 0n);
  if (valid.length === 0) return [];

  let totalDamage = 0n;
  let topDamage = 0n;
  let topSessionId = valid[0].sessionId;

  for (const entry of valid) {
    totalDamage += entry.damage;
    if (entry.damage > topDamage) {
      topDamage = entry.damage;
      topSessionId = entry.sessionId;
    }
  }

  if (totalDamage <= 0n) return [];

  const baseExp = params.baseExp < 1n ? 1n : params.baseExp;
  const baseFloor = (baseExp * 20n) / 100n;

  return valid.map((entry) => {
    const isTopDamage = entry.sessionId === topSessionId;
    const contributionPct = Math.round(Number((entry.damage * 1000n) / totalDamage)) / 10;
    const propShare = (baseExp * 80n * entry.damage) / (100n * totalDamage);
    let exp = baseFloor + propShare;
    if (isTopDamage) {
      exp = (exp * 115n) / 100n;
    }
    if (exp < 1n) exp = 1n;

    const drop = rollMonsterDrops(params.bossId, {
      counteredNoHit: isTopDamage,
      rng: params.rng,
    });

    return {
      sessionId: entry.sessionId,
      name: entry.name,
      damage: entry.damage.toString(),
      contributionPct,
      expReward: exp.toString(),
      goldReward: drop.gold.toString(),
      items: drop.items,
      isTopDamage,
    };
  });
}
