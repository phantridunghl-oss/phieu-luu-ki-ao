// ==========================================================
// PHIÊU LƯU KÌ ẢO — Cross-Map MMORPG SocialHub Service
// Quản lý người chơi trực tuyến, Tổ đội (tối đa 4 người)
// và Chat Thế Giới / Chat Nhóm có giới hạn tốc độ & chống XSS.
// ==========================================================

import crypto from 'node:crypto';
import {
  CHAT_HISTORY_LIMIT,
  CHAT_RATE_LIMIT_MS,
  MAX_PARTY_SIZE,
  sanitizeChatText,
  validateRateLimit,
  type ChatMessage,
  type PartyMemberSnapshot,
  type PartySnapshot,
} from '@plka/shared';

export interface ClientRegistration {
  sessionId: string;
  characterId?: string;
  name: string;
  level: number;
  mapId: string;
  send: (type: string, payload: unknown) => void;
}

interface InternalParty {
  id: string;
  leaderId: string;
  memberIds: string[];
  createdAt: number;
}

interface PendingInvite {
  partyId: string;
  leaderSessionId: string;
  leaderName: string;
  createdAt: number;
}

export class SocialHub {
  private clients = new Map<string, ClientRegistration>();
  private parties = new Map<string, InternalParty>();
  private sessionToParty = new Map<string, string>();
  private pendingInvites = new Map<string, Map<string, PendingInvite>>(); // targetSessionId -> (partyId -> invite)
  private lastChatAt = new Map<string, number>();
  private worldHistory: ChatMessage[] = [];
  private partyHistories = new Map<string, ChatMessage[]>();

  public registerClient(reg: ClientRegistration): void {
    this.clients.set(reg.sessionId, { ...reg });
  }

  public unregisterClient(sessionId: string): void {
    if (this.sessionToParty.has(sessionId)) {
      this.leaveParty(sessionId);
    }
    this.clients.delete(sessionId);
    this.pendingInvites.delete(sessionId);
    this.lastChatAt.delete(sessionId);
  }

  public updateClientInfo(
    sessionId: string,
    patch: { mapId?: string; level?: number; name?: string }
  ): void {
    const existing = this.clients.get(sessionId);
    if (!existing) return;
    if (patch.mapId !== undefined) existing.mapId = patch.mapId;
    if (patch.level !== undefined) existing.level = patch.level;
    if (patch.name !== undefined) existing.name = patch.name;

    const partyId = this.sessionToParty.get(sessionId);
    if (partyId) {
      this.broadcastPartySnapshot(partyId);
    }
  }

  public getPartyIdForSession(sessionId: string): string | null {
    return this.sessionToParty.get(sessionId) ?? null;
  }

  public getPartyForSession(sessionId: string): PartySnapshot | null {
    const partyId = this.sessionToParty.get(sessionId);
    if (!partyId) return null;
    const party = this.parties.get(partyId);
    return party ? this.toPartySnapshot(party) : null;
  }

  private toPartySnapshot(party: InternalParty): PartySnapshot {
    const members: PartyMemberSnapshot[] = party.memberIds.map((sid) => {
      const c = this.clients.get(sid);
      return {
        sessionId: sid,
        characterId: c?.characterId,
        name: c?.name ?? 'Đạo Hữu',
        level: c?.level ?? 1,
        mapId: c?.mapId ?? 'thien_cung',
        isLeader: sid === party.leaderId,
      };
    });
    return {
      id: party.id,
      leaderId: party.leaderId,
      members,
      createdAt: party.createdAt,
    };
  }

  private broadcastPartySnapshot(partyId: string): void {
    const party = this.parties.get(partyId);
    if (!party) return;
    const snap = this.toPartySnapshot(party);
    for (const sid of party.memberIds) {
      this.clients.get(sid)?.send('party_update', snap);
    }
  }

  public createParty(
    leaderSessionId: string
  ): { ok: boolean; party?: PartySnapshot; error?: string } {
    const leader = this.clients.get(leaderSessionId);
    if (!leader) {
      return { ok: false, error: 'Không tìm thấy thông tin người chơi trực tuyến.' };
    }
    if (this.sessionToParty.has(leaderSessionId)) {
      return { ok: false, error: 'Bạn đã ở trong một tổ đội rồi.' };
    }

    const partyId = `party_${crypto.randomUUID().slice(0, 8)}`;
    const party: InternalParty = {
      id: partyId,
      leaderId: leaderSessionId,
      memberIds: [leaderSessionId],
      createdAt: Date.now(),
    };
    this.parties.set(partyId, party);
    this.sessionToParty.set(leaderSessionId, partyId);

    const snap = this.toPartySnapshot(party);
    leader.send('party_update', snap);
    this.broadcastSystemMessage(`${leader.name} đã lập tổ đội mới.`, 'party', partyId);
    return { ok: true, party: snap };
  }

  public inviteToParty(
    leaderSessionId: string,
    targetQuery: { targetSessionId?: string; targetName?: string }
  ): { ok: boolean; error?: string } {
    const partyId = this.sessionToParty.get(leaderSessionId);
    if (!partyId) {
      return { ok: false, error: 'Bạn cần tạo tổ đội trước khi mời đạo hữu khác.' };
    }
    const party = this.parties.get(partyId);
    if (!party || party.leaderId !== leaderSessionId) {
      return { ok: false, error: 'Chỉ Đội Trưởng mới có quyền mời thành viên.' };
    }
    if (party.memberIds.length >= MAX_PARTY_SIZE) {
      return { ok: false, error: `Tổ đội đã đủ tối đa ${MAX_PARTY_SIZE} thành viên.` };
    }

    let target: ClientRegistration | undefined;
    if (targetQuery.targetSessionId) {
      target = this.clients.get(targetQuery.targetSessionId);
    } else if (targetQuery.targetName) {
      const needle = targetQuery.targetName.trim().toLowerCase();
      for (const c of this.clients.values()) {
        if (c.name.trim().toLowerCase() === needle) {
          target = c;
          break;
        }
      }
    }

    if (!target) {
      return { ok: false, error: 'Không tìm thấy đạo hữu đang trực tuyến.' };
    }
    if (target.sessionId === leaderSessionId) {
      return { ok: false, error: 'Không thể tự mời chính mình.' };
    }
    if (this.sessionToParty.has(target.sessionId)) {
      return { ok: false, error: `${target.name} đã ở trong tổ đội khác.` };
    }

    const leader = this.clients.get(leaderSessionId);
    const leaderName = leader?.name ?? 'Đội Trưởng';
    let map = this.pendingInvites.get(target.sessionId);
    if (!map) {
      map = new Map<string, PendingInvite>();
      this.pendingInvites.set(target.sessionId, map);
    }
    map.set(partyId, {
      partyId,
      leaderSessionId,
      leaderName,
      createdAt: Date.now(),
    });

    target.send('party_invite', {
      partyId,
      leaderSessionId,
      leaderName,
    });
    return { ok: true };
  }

  public acceptPartyInvite(
    targetSessionId: string,
    partyId: string
  ): { ok: boolean; party?: PartySnapshot; error?: string } {
    const target = this.clients.get(targetSessionId);
    if (!target) {
      return { ok: false, error: 'Người chơi không còn trực tuyến.' };
    }
    if (this.sessionToParty.has(targetSessionId)) {
      return { ok: false, error: 'Bạn cần rời tổ đội hiện tại trước khi gia nhập tổ đội mới.' };
    }

    const invites = this.pendingInvites.get(targetSessionId);
    const invite = invites?.get(partyId);
    if (!invite) {
      return { ok: false, error: 'Lời mời tổ đội không tồn tại hoặc đã hết hạn.' };
    }
    invites?.delete(partyId);

    const party = this.parties.get(partyId);
    if (!party) {
      return { ok: false, error: 'Tổ đội này đã giải tán.' };
    }
    if (party.memberIds.length >= MAX_PARTY_SIZE) {
      return { ok: false, error: `Tổ đội đã đủ ${MAX_PARTY_SIZE} người.` };
    }

    party.memberIds.push(targetSessionId);
    this.sessionToParty.set(targetSessionId, partyId);
    this.broadcastPartySnapshot(partyId);
    this.broadcastSystemMessage(`${target.name} đã gia nhập tổ đội.`, 'party', partyId);

    return { ok: true, party: this.toPartySnapshot(party) };
  }

  public leaveParty(sessionId: string): { ok: boolean; partyId?: string } {
    const partyId = this.sessionToParty.get(sessionId);
    if (!partyId) return { ok: false };

    const party = this.parties.get(partyId);
    this.sessionToParty.delete(sessionId);
    const leaver = this.clients.get(sessionId);
    leaver?.send('party_update', null);

    if (!party) return { ok: true, partyId };

    party.memberIds = party.memberIds.filter((id) => id !== sessionId);
    if (party.memberIds.length === 0) {
      this.parties.delete(partyId);
      this.partyHistories.delete(partyId);
      return { ok: true, partyId };
    }

    if (party.leaderId === sessionId) {
      party.leaderId = party.memberIds[0];
      const newLeader = this.clients.get(party.leaderId);
      this.broadcastSystemMessage(
        `${leaver?.name ?? 'Đội trưởng'} đã rời đội. ${newLeader?.name ?? 'Thành viên'} trở thành Đội Trưởng mới.`,
        'party',
        partyId
      );
    } else {
      this.broadcastSystemMessage(`${leaver?.name ?? 'Thành viên'} đã rời tổ đội.`, 'party', partyId);
    }

    this.broadcastPartySnapshot(partyId);
    return { ok: true, partyId };
  }

  public kickFromParty(
    leaderSessionId: string,
    targetSessionId: string
  ): { ok: boolean; error?: string } {
    const partyId = this.sessionToParty.get(leaderSessionId);
    if (!partyId) {
      return { ok: false, error: 'Bạn không ở trong tổ đội nào.' };
    }
    const party = this.parties.get(partyId);
    if (!party || party.leaderId !== leaderSessionId) {
      return { ok: false, error: 'Chỉ Đội Trưởng mới có quyền mời ra khỏi đội.' };
    }
    if (targetSessionId === leaderSessionId) {
      return { ok: false, error: 'Hãy dùng nút Rời đội nếu muốn thoát tổ đội.' };
    }
    if (!party.memberIds.includes(targetSessionId)) {
      return { ok: false, error: 'Người chơi này không ở trong tổ đội của bạn.' };
    }

    party.memberIds = party.memberIds.filter((id) => id !== targetSessionId);
    this.sessionToParty.delete(targetSessionId);

    const kicked = this.clients.get(targetSessionId);
    kicked?.send('party_update', null);
    kicked?.send('chat_message', {
      id: `sys_${crypto.randomUUID().slice(0, 8)}`,
      channel: 'system',
      senderId: 'system',
      senderName: 'Hệ Thống',
      senderLevel: 0,
      text: 'Bạn đã bị Đội Trưởng mời ra khỏi tổ đội.',
      timestamp: Date.now(),
    } satisfies ChatMessage);

    this.broadcastSystemMessage(`${kicked?.name ?? 'Thành viên'} đã rời khỏi tổ đội.`, 'party', partyId);
    this.broadcastPartySnapshot(partyId);
    return { ok: true };
  }

  public postChat(
    senderSessionId: string,
    channel: 'world' | 'party',
    rawText: string,
    nowMs = Date.now()
  ): { ok: boolean; message?: ChatMessage; error?: string } {
    const sender = this.clients.get(senderSessionId);
    if (!sender) {
      return { ok: false, error: 'Chưa kết nối máy chủ.' };
    }

    const lastAt = this.lastChatAt.get(senderSessionId) ?? 0;
    if (!validateRateLimit(lastAt, nowMs, CHAT_RATE_LIMIT_MS)) {
      return { ok: false, error: 'Bạn chat quá nhanh, vui lòng chờ giây lát.' };
    }

    const clean = sanitizeChatText(rawText);
    if (!clean) {
      return { ok: false, error: 'Nội dung tin nhắn không hợp lệ hoặc để trống.' };
    }

    if (channel === 'party') {
      const partyId = this.sessionToParty.get(senderSessionId);
      const party = partyId ? this.parties.get(partyId) : undefined;
      if (!party || !partyId) {
        return { ok: false, error: 'Bạn chưa gia nhập tổ đội để chat nhóm.' };
      }

      this.lastChatAt.set(senderSessionId, nowMs);
      const msg: ChatMessage = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        channel: 'party',
        senderId: senderSessionId,
        senderName: sender.name,
        senderLevel: sender.level,
        partyId,
        text: clean,
        timestamp: nowMs,
      };

      const hist = this.partyHistories.get(partyId) ?? [];
      hist.push(msg);
      if (hist.length > CHAT_HISTORY_LIMIT) hist.shift();
      this.partyHistories.set(partyId, hist);

      for (const sid of party.memberIds) {
        this.clients.get(sid)?.send('chat_message', msg);
      }
      return { ok: true, message: msg };
    }

    this.lastChatAt.set(senderSessionId, nowMs);
    const msg: ChatMessage = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      channel: 'world',
      senderId: senderSessionId,
      senderName: sender.name,
      senderLevel: sender.level,
      text: clean,
      timestamp: nowMs,
    };

    this.worldHistory.push(msg);
    if (this.worldHistory.length > CHAT_HISTORY_LIMIT) {
      this.worldHistory.shift();
    }

    for (const c of this.clients.values()) {
      c.send('chat_message', msg);
    }
    return { ok: true, message: msg };
  }

  public broadcastSystemMessage(
    text: string,
    channel: 'world' | 'party' = 'world',
    partyId?: string
  ): ChatMessage {
    const clean = sanitizeChatText(text) || text;
    const msg: ChatMessage = {
      id: `sys_${crypto.randomUUID().slice(0, 8)}`,
      channel: channel === 'party' ? 'party' : 'system',
      senderId: 'system',
      senderName: 'Thiên Đạo',
      senderLevel: 0,
      partyId,
      text: clean,
      timestamp: Date.now(),
    };

    if (channel === 'party' && partyId) {
      const party = this.parties.get(partyId);
      const hist = this.partyHistories.get(partyId) ?? [];
      hist.push(msg);
      if (hist.length > CHAT_HISTORY_LIMIT) hist.shift();
      this.partyHistories.set(partyId, hist);
      if (party) {
        for (const sid of party.memberIds) {
          this.clients.get(sid)?.send('chat_message', msg);
        }
      }
      return msg;
    }

    this.worldHistory.push(msg);
    if (this.worldHistory.length > CHAT_HISTORY_LIMIT) {
      this.worldHistory.shift();
    }
    for (const c of this.clients.values()) {
      c.send('chat_message', msg);
    }
    return msg;
  }

  public getWorldHistory(): ChatMessage[] {
    return [...this.worldHistory];
  }

  public getPartyHistory(partyId: string): ChatMessage[] {
    return [...(this.partyHistories.get(partyId) ?? [])];
  }

  public getStats(): { onlinePlayers: number; activeParties: number; worldMessages: number } {
    return {
      onlinePlayers: this.clients.size,
      activeParties: this.parties.size,
      worldMessages: this.worldHistory.length,
    };
  }
}

export const socialHub = new SocialHub();
