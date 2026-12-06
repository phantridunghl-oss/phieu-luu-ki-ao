// ==========================================================
// PHIÊU LƯU KÌ ẢO — Client MMORPG Social State
// Lưu trạng thái Chat Thế giới / Nhóm, Tổ đội, Lời mời,
// Người chơi cùng bản đồ và Hội thoại NPC.
// ==========================================================

import type { ChatMessage, PartySnapshot } from '@plka/shared';

export interface PendingPartyInvite {
  partyId: string;
  leaderName: string;
}

export interface RoomPlayerSnapshot {
  sessionId: string;
  name: string;
  level: number;
  partyId: string;
}

export interface NpcDialogState {
  npcId: string;
  name: string;
  role: string;
  greeting: string;
  healed?: boolean;
}

export class SocialState {
  public messages: ChatMessage[] = [];
  public party: PartySnapshot | null = null;
  public pendingInvite: PendingPartyInvite | null = null;
  public roomPlayers: RoomPlayerSnapshot[] = [];
  public npcDialog: NpcDialogState | null = null;
  public unreadChat = 0;
  public localSessionId = '';
  public feedbackMessage = '';

  public resetForRoom(): void {
    this.roomPlayers = [];
    this.npcDialog = null;
    this.localSessionId = '';
  }

  public hydrateInit(data: {
    localSessionId?: string;
    worldHistory?: ChatMessage[];
    party?: PartySnapshot | null;
  }): void {
    if (data.localSessionId) this.localSessionId = data.localSessionId;
    if (Array.isArray(data.worldHistory)) {
      this.messages = [...data.worldHistory].slice(-60);
    }
    this.party = data.party ?? null;
  }

  public pushMessage(msg: ChatMessage, incrementUnread = true): void {
    this.messages.push(msg);
    if (this.messages.length > 80) {
      this.messages.shift();
    }
    if (incrementUnread) {
      this.unreadChat += 1;
    }
  }

  public setParty(party: PartySnapshot | null): void {
    this.party = party;
  }

  public setPendingInvite(inv: PendingPartyInvite | null): void {
    this.pendingInvite = inv;
  }

  public setRoomPlayers(list: RoomPlayerSnapshot[]): void {
    this.roomPlayers = [...list];
  }

  public setNpcDialog(dlg: NpcDialogState | null): void {
    this.npcDialog = dlg;
  }

  public setFeedback(msg: string): void {
    this.feedbackMessage = msg;
  }

  public markChatRead(): void {
    this.unreadChat = 0;
  }
}

export const socialState = new SocialState();
