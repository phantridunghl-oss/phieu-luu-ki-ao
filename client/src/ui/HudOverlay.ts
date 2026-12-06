import {
  computeBaseStats,
  computeEquipmentBonuses,
  formatBigIntCompact,
  getAllPlayableMaps,
  getLevelUpgradeRecipe,
  getMapById,
  getMaterialName,
  getRealmByLevel,
  getStarUpgradeCost,
  getWeaponTierVisual,
  MAX_LEVEL,
  MAX_PARTY_SIZE,
  type ChatMessage,
  type EquipmentSetMap,
  type EquipmentSlot,
  type PartySnapshot,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
} from '@plka/shared';
import { soundManager } from '../systems/SoundManager';
import { authService } from '../systems/AuthService';
import type { SyncStatus } from '../systems/CloudSyncManager';
import {
  getQualityProfile,
  mobilePerf,
  type GraphicsQuality,
} from '../systems/MobilePerfManager';
import type {
  NpcDialogState,
  PendingPartyInvite,
  RoomPlayerSnapshot,
} from '../systems/SocialState';

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface HudCallbacks {
  onBasicAttack: () => void;
  onToggleStance: () => void;
  onCastSkill: (slotIndex: number) => void;
  onBreakthrough: () => void;
  onWeaponLineChange: (line: WeaponLineId) => void;
  onTeleportMap: (targetMapId: string) => void;
  onForgeUpgradeStar: (slot: EquipmentSlot) => { message: string };
  onForgeUpgradeLevel: (slot: EquipmentSlot) => { message: string };
  onConvertFragments: (fragmentId: string) => { message: string };
  onLogout: () => void;
  onSendChat: (channel: 'world' | 'party', text: string) => void;
  onCreateParty: () => void;
  onInviteParty: (query: { targetSessionId?: string; targetName?: string }) => void;
  onAcceptInvite: (partyId: string) => void;
  onDeclineInvite: () => void;
  onLeaveParty: () => void;
  onKickParty: (targetSessionId: string) => void;
  onCloseNpcDialog: () => void;
  onHealAtNpc: () => void;
  onMarkChatRead: () => void;
  onQualityChange: (q: GraphicsQuality) => void;
  onTogglePerfOverlay: () => void;
  onLevelPreviewChange?: (newLevel: number) => void;
}

export interface BossHudInfo {
  name: string;
  level: number;
  phase: number;
  currentHp: bigint;
  maxHp: bigint;
  counterHint: string;
}

export interface HudState {
  name: string;
  level: number;
  exp: bigint;
  expRequired: bigint;
  pendingBreakthrough: boolean;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  currentMapName: string;
  mapKindLabel: string;
  recommendedLevelMin: number;
  hpCurrent: bigint;
  hpMax: bigint;
  resourceLabel: string;
  resourceCurrent: number;
  resourceMax: number;
  inBaoThe: boolean;
  satKhiStacks: number;
  online: boolean;
  syncStatus: SyncStatus;
  isCloudSession: boolean;
  bossRunsRemaining: number;
  gold: string;
  materials: Record<string, number>;
  equipment: EquipmentSetMap;
  bossHud?: BossHudInfo | null;
  chatMessages: ChatMessage[];
  party: PartySnapshot | null;
  pendingInvite: PendingPartyInvite | null;
  roomPlayers: RoomPlayerSnapshot[];
  unreadChat: number;
  npcDialog: NpcDialogState | null;
  localSessionId: string;
  socialFeedback?: string;
  graphicsQuality: GraphicsQuality;
  showPerfOverlay: boolean;
  currentFps: number;
  pwaInstallAvailable: boolean;
  isStandalonePwa: boolean;
}

export class HudOverlay {
  private container: HTMLElement;
  private cooldownTimers: Record<string, number> = {};
  private intervalId: number | null = null;
  private activeModal:
    | 'none'
    | 'cultivate'
    | 'map'
    | 'bag'
    | 'forge'
    | 'quest'
    | 'settings'
    | 'party'
    | 'chat'
    | 'npc' = 'none';
  private activeChatTab: 'world' | 'party' = 'world';
  private selectedForgeSlot: EquipmentSlot = 'weapon';
  private forgeFeedback = '';
  private settingsFeedback = '';

  constructor(
    private root: HTMLElement,
    private state: HudState,
    private callbacks: HudCallbacks
  ) {
    this.container = document.createElement('div');
    this.container.style.position = 'absolute';
    this.container.style.inset = '0';
    this.root.appendChild(this.container);
    this.render();

    this.intervalId = window.setInterval(() => this.tickCooldowns(), 100);
  }

  public openForgeModal(): void {
    this.activeModal = 'forge';
    this.forgeFeedback = '';
    this.render();
  }

  public openNpcModal(): void {
    this.activeModal = 'npc';
    this.render();
  }

  public updateState(partial: Partial<HudState>): void {
    this.state = { ...this.state, ...partial };
    const activeEl = document.activeElement as HTMLInputElement | null;

    if (this.activeModal === 'chat' && activeEl?.id === 'chat-input') {
      const listEl = this.container.querySelector<HTMLElement>('#chat-messages-list');
      if (listEl) {
        listEl.innerHTML = this.renderChatMessagesInnerHtml();
        listEl.scrollTop = listEl.scrollHeight;
      }
      const tickerEl = this.container.querySelector<HTMLElement>('#hud-chat-ticker');
      if (tickerEl) {
        tickerEl.innerHTML = this.renderChatTickerInnerHtml();
      }
      return;
    }

    if (this.activeModal === 'party' && activeEl?.id === 'party-invite-name') {
      const savedVal = activeEl.value;
      const savedSel = activeEl.selectionStart ?? savedVal.length;
      this.render();
      const restored = this.container.querySelector<HTMLInputElement>('#party-invite-name');
      if (restored) {
        restored.value = savedVal;
        restored.focus();
        restored.setSelectionRange(savedSel, savedSel);
      }
      return;
    }

    this.render();
  }

  public startCooldown(key: string, seconds: number): void {
    if (seconds <= 0) return;
    this.cooldownTimers[key] = Date.now() + seconds * 1000;
    this.renderCooldownBadgesOnly();
  }

  public isOnCooldown(key: string): boolean {
    const until = this.cooldownTimers[key] ?? 0;
    return until > Date.now();
  }

  private tickCooldowns(): void {
    const now = Date.now();
    let changed = false;
    for (const [k, until] of Object.entries(this.cooldownTimers)) {
      if (until <= now) {
        delete this.cooldownTimers[k];
        changed = true;
      } else {
        changed = true;
      }
    }
    if (changed) this.renderCooldownBadgesOnly();
  }

  private renderCooldownBadgesOnly(): void {
    const now = Date.now();
    const badges = this.container.querySelectorAll<HTMLElement>('[data-cd-key]');
    badges.forEach((el) => {
      const key = el.dataset.cdKey ?? '';
      const until = this.cooldownTimers[key] ?? 0;
      if (until > now) {
        el.style.display = 'flex';
        el.textContent = ((until - now) / 1000).toFixed(1);
      } else {
        el.style.display = 'none';
      }
    });
  }

  private getSkillLabels(): Array<{ key: string; short: string; cls: string }> {
    if (this.state.weaponLine === 'nhu_y_kim_co_bong') {
      return [
        { key: 's1', short: 'Định Hải', cls: 'skill-s1' },
        { key: 's2', short: 'Cân Đẩu', cls: 'skill-s2' },
        { key: 's3', short: '72 Biến', cls: 'skill-s3' },
        { key: 's4', short: 'Đại Náo', cls: 'skill-s4' },
      ];
    }
    if (this.state.weaponLine === 'no_lien_chau') {
      return [
        { key: 's1', short: 'Tam Tinh', cls: 'skill-s1' },
        { key: 's2', short: 'Khóa Mục', cls: 'skill-s2' },
        { key: 's3', short: 'Địa Võng', cls: 'skill-s3' },
        { key: 's4', short: 'Vạn Tiễn', cls: 'skill-s4' },
      ];
    }
    const ultBySword: Record<SwordId, string> = {
      tru_tien: 'Nhất Kiếm',
      luc_tien: 'Quy Nguyên',
      ham_tien: 'Đại Trận',
      tuyet_tien: 'Diệt Thế',
    };
    return [
      { key: 's1', short: 'Chiêu 1', cls: 'skill-s1' },
      { key: 's2', short: 'Chiêu 2', cls: 'skill-s2' },
      { key: 's3', short: ultBySword[this.state.activeSword], cls: 'skill-s3' },
      { key: 's4', short: 'Kiếm Trận', cls: 'skill-s4' },
    ];
  }

  private getStanceButtonLabel(): string {
    if (this.state.weaponLine === 'nhu_y_kim_co_bong') {
      return this.state.stance === 'dai_tuong' ? 'Đại Tướng' : 'Tiểu Tướng';
    }
    if (this.state.weaponLine === 'no_lien_chau') {
      return 'Nạp Tiễn';
    }
    const map: Record<SwordId, string> = {
      tru_tien: 'Tru Tiên',
      luc_tien: 'Lục Tiên',
      ham_tien: 'Hãm Tiên',
      tuyet_tien: 'Tuyệt Tiên',
    };
    return map[this.state.activeSword];
  }

  private renderChatTickerInnerHtml(): string {
    const latest = this.state.chatMessages[this.state.chatMessages.length - 1];
    if (!latest) {
      return '💬 Bấm để mở Chat Thế Giới / Nhóm';
    }
    const tag =
      latest.channel === 'party'
        ? '<span style="color:#5eead4;font-weight:700">[Nhóm]</span>'
        : latest.channel === 'system'
        ? '<span style="color:#facc15;font-weight:700">[Thiên Đạo]</span>'
        : '<span style="color:#93c5fd;font-weight:700">[Thế Giới]</span>';
    return `${tag} <strong>${escapeHtml(latest.senderName)}</strong>: ${escapeHtml(latest.text)}`;
  }

  private renderChatMessagesInnerHtml(): string {
    const filtered = this.state.chatMessages.filter((m) =>
      this.activeChatTab === 'party'
        ? m.channel === 'party' || m.channel === 'system'
        : m.channel === 'world' || m.channel === 'system'
    );
    if (filtered.length === 0) {
      return `<div style="color:var(--text-muted);text-align:center;margin-top:64px;">Chưa có tin nhắn nào trong kênh ${
        this.activeChatTab === 'party' ? 'Tổ Đội' : 'Thế Giới'
      }.</div>`;
    }
    return filtered
      .map((m) => {
        const tagColor =
          m.channel === 'party' ? '#5eead4' : m.channel === 'system' ? '#facc15' : '#93c5fd';
        const tagText =
          m.channel === 'party' ? 'Nhóm' : m.channel === 'system' ? 'Thiên Đạo' : 'Thế Giới';
        const time = new Date(m.timestamp).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        return `<div class="chat-msg-row">
          <span style="color:var(--text-muted);font-size:10px;">[${time}]</span>
          <span style="color:${tagColor};font-weight:700;">[${tagText}]</span>
          <strong style="color:var(--gold-soft);">${escapeHtml(m.senderName)}</strong>${
          m.senderLevel > 0
            ? `<span style="color:var(--text-muted);font-size:10px;"> (Lv.${m.senderLevel})</span>`
            : ''
        }: <span>${escapeHtml(m.text)}</span>
        </div>`;
      })
      .join('');
  }

  private renderBossHudHtml(): string {
    const b = this.state.bossHud;
    if (!b || b.maxHp <= 0n) return '';
    const pct = Math.max(0, Math.min(100, Number((b.currentHp * 100n) / b.maxHp)));
    const realm = getRealmByLevel(b.level);
    return `
      <div style="position:absolute;top:40px;left:50%;transform:translateX(-50%);width:min(360px,56vw);background:rgba(11,18,32,0.88);border:1.5px solid #ef4444;border-radius:10px;padding:6px 10px;z-index:12;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;color:#fca5a5;margin-bottom:3px;">
          <span>👑 ${b.name} (GĐ ${b.phase})</span>
          <span style="color:var(--gold)">Lv.${b.level} · ${realm.realmName}</span>
        </div>
        <div class="bar-track" style="height:10px;">
          <div class="bar-fill bar-hp" style="width:${pct}%"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-muted);margin-top:2px;">
          <span>${formatBigIntCompact(b.currentHp)} / ${formatBigIntCompact(b.maxHp)}</span>
          <span>${pct}%</span>
        </div>
      </div>
    `;
  }

  private renderForgeModalHtml(): string {
    const item = this.state.equipment[this.selectedForgeSlot];
    const visual = getWeaponTierVisual(this.state.weaponLine, item.upgradeLevel);
    const starCost = getStarUpgradeCost(item, this.state.weaponLine);
    const levelRecipe = getLevelUpgradeRecipe(this.state.weaponLine, item.upgradeLevel, item.slot);
    const isAtThienCung = this.state.currentMapId === 'thien_cung';

    const starsStr = '★'.repeat(item.stars) + '☆'.repeat(5 - item.stars);
    const slots: Array<{ slot: EquipmentSlot; label: string }> = [
      { slot: 'weapon', label: 'Vũ khí' },
      { slot: 'helmet', label: 'Mũ' },
      { slot: 'armor', label: 'Áo' },
      { slot: 'bracers', label: 'Hộ tay' },
      { slot: 'boots', label: 'Giày' },
    ];

    const fragments = [
      { id: 'manh_phuong_vu', name: 'Mảnh Phượng Vũ → Phượng Vũ' },
      { id: 'manh_dinh_hai_than_thiet', name: 'Mảnh Định Hải → Định Hải Thần Thiết' },
    ];

    return `
      <div class="modal-backdrop pointer-auto" data-close-modal="1">
        <div class="modal-box" onclick="event.stopPropagation()">
          <div class="modal-head">
            <div class="modal-title">⚒ Lò Rèn Thần Khí (Thiên Cung)</div>
            <button class="close-btn" id="btn-modal-close">Đóng</button>
          </div>
          ${
            !isAtThienCung
              ? `<p style="font-size:12px;color:#fb923c;margin-bottom:8px;">Lưu ý: Lò Rèn chính thức đặt tại Thiên Cung. <button class="hud-btn" data-tp-map="thien_cung" style="padding:3px 8px;margin-left:4px;">Về Thiên Cung</button></p>`
              : ''
          }
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
            ${slots
              .map(
                (s) =>
                  `<button class="hud-btn" data-forge-slot="${s.slot}" style="${
                    this.selectedForgeSlot === s.slot ? 'border-color:var(--jade);color:var(--jade);' : ''
                  }">${s.label} (Lv.${this.state.equipment[s.slot].upgradeLevel})</button>`
              )
              .join('')}
          </div>

          <div style="padding:10px;border-radius:10px;background:rgba(15,23,42,0.9);border:1px solid var(--border-gold);margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="color:var(--gold-soft);font-size:14px;">${item.name}</strong>
              <span style="color:var(--jade);font-size:12px;font-weight:700;">Cấp ${item.upgradeLevel} · ${visual.tierName}</span>
            </div>
            <div style="color:#fde047;font-size:16px;letter-spacing:2px;margin:4px 0;">${starsStr}</div>
            <div style="font-size:11px;color:var(--text-muted);margin-bottom:6px;">
              Phúc Duyên bảo hiểm: <strong style="color:#c084fc">${item.pityLuck}/100</strong> (Đủ 100 chắc chắn thành công 100%)
            </div>

            ${
              starCost
                ? `<div style="font-size:12px;margin-bottom:6px;">
                    <strong>Nâng Sao (${item.stars}→${item.stars + 1}★):</strong>
                    ${starCost.materials
                      .map((m) => `${getMaterialName(m.materialId)}: ${this.state.materials[m.materialId] ?? 0}/${m.quantity}`)
                      .join(', ')} · Vàng: ${starCost.gold}
                  </div>
                  <button id="btn-forge-star" class="hud-btn" ${!isAtThienCung ? 'disabled' : ''}>★ Nâng Sao (+4% chỉ số)</button>`
                : `<div style="font-size:12px;color:#4ade80;margin-bottom:6px;">✓ Đã đủ 5★ — Sẵn sàng đột phá cấp mới!</div>`
            }

            ${
              levelRecipe
                ? `<div style="font-size:12px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.2);">
                    <strong>Đột phá Cấp ${levelRecipe.fromLevel}→${levelRecipe.toLevel} (${levelRecipe.successRatePct}%):</strong><br/>
                    ${levelRecipe.materials
                      .map((m) => `${getMaterialName(m.materialId)}: ${this.state.materials[m.materialId] ?? 0}/${m.quantity}`)
                      .join(' · ')} · Vàng: ${levelRecipe.gold}<br/>
                    <button id="btn-forge-level" class="btn-primary" style="margin-top:6px;padding:7px;font-size:12px;" ${
                      !isAtThienCung || item.stars < 5 ? 'disabled' : ''
                    }>⚒ Đột Phá Cấp (${levelRecipe.successRatePct}%)</button>
                  </div>`
                : `<div style="font-size:12px;color:#fde047;margin-top:6px;">★ Đạt phẩm cấp tối đa Cấp 5!</div>`
            }
          </div>

          ${
            this.forgeFeedback
              ? `<div style="font-size:12px;color:var(--jade);margin-bottom:10px;font-weight:700;">${this.forgeFeedback}</div>`
              : ''
          }

          <div style="font-size:12px;font-weight:700;color:var(--gold-soft);margin-bottom:6px;">Quy đổi 10 Mảnh Hiếm → 1 Nguyên Liệu:</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${fragments
              .map((f) => {
                const have = this.state.materials[f.id] ?? 0;
                return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:6px 8px;border-radius:8px;background:rgba(15,23,42,0.8);">
                  <span>${f.name} (Có: <strong>${have}</strong>)</span>
                  <button class="hud-btn" data-convert-frag="${f.id}" ${have < 10 ? 'disabled' : ''}>Đổi 10→1</button>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  private renderModalHtml(): string {
    if (this.activeModal === 'none') return '';
    if (this.activeModal === 'forge') return this.renderForgeModalHtml();
    const stats = computeBaseStats(this.state.level);

    if (this.activeModal === 'cultivate') {
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">Tu Luyện & Cảnh Giới (${this.state.level} / ${MAX_LEVEL})</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <p style="font-size:13px;margin-bottom:8px;">
              Đại cảnh giới: <strong style="color:var(--jade)">${stats.realm.realmName}</strong> (${stats.realm.world} Giới) ·
              Tiểu cảnh giới: <strong style="color:var(--gold)">${stats.realm.subRealmName}</strong>
            </p>
            <p style="font-size:13px;margin-bottom:8px;">
              Công cơ bản: <strong>${formatBigIntCompact(stats.atk)}</strong> ·
              Máu cơ bản: <strong>${formatBigIntCompact(stats.hp)}</strong>
            </p>
            <p style="font-size:12px;color:#c084fc;margin-bottom:12px;">
              Tu vi tích lũy: ${formatBigIntCompact(this.state.exp)} / ${formatBigIntCompact(this.state.expRequired)} EXP
            </p>
            ${
              this.state.pendingBreakthrough
                ? `<button id="btn-modal-breakthrough" class="btn-primary" style="margin-bottom:12px;">⚡ ĐỘT PHÁ CẢNH GIỚI NGAY</button>`
                : ''
            }
            <label class="form-label">Thử tra cứu nhanh cấp độ (1 – 9.999 khớp 100% Excel):</label>
            <input type="range" id="range-level-preview" min="1" max="${MAX_LEVEL}" value="${this.state.level}" style="width:100%;margin-bottom:8px;" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${[1, 13, 14, 51, 121, 751, 1500, 2801, 9999]
                .map((lv) => `<button class="hud-btn" data-jump-lv="${lv}">Cấp ${lv}</button>`)
                .join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'bag') {
      const matEntries = Object.entries(this.state.materials).filter(([, q]) => q > 0);
      const eqBonuses = computeEquipmentBonuses(this.state.equipment);
      const eqList = Object.values(this.state.equipment);
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">Túi Đồ, Trang Bị & Nguyên Liệu</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <p style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Chuyển tuyến Thần Khí:</p>
            <div class="weapon-grid" style="margin-bottom:10px;">
              <button class="weapon-chip ${this.state.weaponLine === 'nhu_y_kim_co_bong' ? 'active' : ''}" data-switch-wpn="nhu_y_kim_co_bong">Như Ý Kim Cô Bổng</button>
              <button class="weapon-chip ${this.state.weaponLine === 'no_lien_chau' ? 'active' : ''}" data-switch-wpn="no_lien_chau">Nỏ Liên Châu</button>
              <button class="weapon-chip ${this.state.weaponLine === 'tru_tien_tu_kiem' ? 'active' : ''}" data-switch-wpn="tru_tien_tu_kiem">Tru Tiên Tứ Kiếm</button>
            </div>
            <div style="font-size:12px;margin-bottom:8px;color:var(--gold-soft)">
              Cộng thêm trang bị: <strong>+${eqBonuses.bonusAtk} Công · +${eqBonuses.bonusDef} Giáp · +${eqBonuses.bonusHp} HP</strong>
              ${eqBonuses.set2Unlocked ? ' · Bộ 2 (+20% Chiến Ý)' : ''}${eqBonuses.set4Unlocked ? ' · Bộ 4 (Khiên 10%)' : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:10px;">
              ${eqList
                .map(
                  (eq) =>
                    `<div style="font-size:11px;padding:4px 8px;border-radius:6px;background:rgba(15,23,42,0.85);display:flex;justify-content:space-between;">
                      <span>${eq.name}</span>
                      <span style="color:var(--gold)">Cấp ${eq.upgradeLevel} · ${eq.stars}★</span>
                    </div>`
                )
                .join('')}
            </div>
            <div style="font-size:12px;margin-bottom:8px;color:var(--gold-soft)">
              Vàng: <strong>${this.state.gold}</strong> · Lượt Boss miễn phí: <strong>${this.state.bossRunsRemaining}/3</strong>
            </div>
            <div style="font-size:12px;font-weight:700;color:var(--jade);margin-bottom:6px;">Kho Nguyên Liệu & Vé:</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;">
              ${
                matEntries.length === 0
                  ? `<div style="font-size:12px;color:var(--text-muted)">Chưa có nguyên liệu nào.</div>`
                  : matEntries
                      .map(
                        ([id, qty]) => `
                        <div style="padding:6px 8px;border-radius:8px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.2);font-size:12px;display:flex;justify-content:space-between;">
                          <span>${getMaterialName(id)}</span>
                          <strong style="color:var(--gold)">x${qty}</strong>
                        </div>`
                      )
                      .join('')
              }
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'map') {
      const allMaps = getAllPlayableMaps();
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">Bản Đồ Thế Giới (${allMaps.length} Khu Vực)</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${allMaps
                .map((m) => {
                  const isCurrent = m.id === this.state.currentMapId;
                  const under = this.state.level < m.recommendedLevelMin;
                  const tag = m.isSafeZone
                    ? 'Sảnh Chờ'
                    : m.isBossArena
                    ? 'Đấu Trường Boss'
                    : m.recommendedLevelMin >= 2801
                    ? 'Tiên Giới'
                    : m.recommendedLevelMin >= 251
                    ? 'Hạ Giới Cao Cấp'
                    : 'Khu Quái';
                  return `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid ${isCurrent ? 'var(--jade)' : 'rgba(148,163,184,0.2)'}">
                      <div>
                        <div style="font-size:13px;font-weight:700;color:${isCurrent ? 'var(--jade)' : 'var(--gold-soft)'}">
                          ${m.name} <span style="font-size:11px;color:var(--text-muted)">(${tag} · Lv.${m.recommendedLevelMin}+)</span>
                        </div>
                        <div style="font-size:11px;color:var(--text-muted)">${m.description}</div>
                      </div>
                      ${
                        isCurrent
                          ? `<span style="font-size:11px;font-weight:700;color:var(--jade);white-space:nowrap">Đang đứng</span>`
                          : `<button class="hud-btn" data-tp-map="${m.id}" style="white-space:nowrap;${under ? 'border-color:#f97316;color:#fdba74;' : ''}">Dịch chuyển</button>`
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'chat') {
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">💬 Kênh Chat MMORPG</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <div class="chat-tab-row">
              <button class="hud-btn" data-chat-tab="world" style="${
                this.activeChatTab === 'world' ? 'border-color:var(--jade);color:var(--jade);' : ''
              }">🌐 Thế Giới</button>
              <button class="hud-btn" data-chat-tab="party" style="${
                this.activeChatTab === 'party' ? 'border-color:var(--jade);color:var(--jade);' : ''
              }">🤝 Tổ Đội (${this.state.party ? this.state.party.members.length : 0}/${MAX_PARTY_SIZE})</button>
            </div>
            <div class="chat-messages-list" id="chat-messages-list">
              ${this.renderChatMessagesInnerHtml()}
            </div>
            ${
              this.state.socialFeedback
                ? `<div style="font-size:11px;color:#fca5a5;margin-bottom:6px;">${escapeHtml(this.state.socialFeedback)}</div>`
                : ''
            }
            <div class="chat-input-row">
              <input id="chat-input" type="text" maxlength="200" placeholder="${
                this.activeChatTab === 'party' && !this.state.party
                  ? 'Hãy lập/vào tổ đội để chat nhóm...'
                  : 'Nhập tin nhắn (tối đa 200 ký tự)...'
              }" />
              <button class="btn-primary" id="btn-chat-send" style="width:auto;margin-top:0;padding:8px 14px;">Gửi</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'party') {
      const party = this.state.party;
      const isLeader = party ? party.leaderId === this.state.localSessionId : false;
      const othersInRoom = this.state.roomPlayers.filter(
        (rp) => rp.sessionId !== this.state.localSessionId && !rp.partyId
      );
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">🤝 Tổ Đội Săn Boss (Tối đa ${MAX_PARTY_SIZE} người)</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            ${
              this.state.socialFeedback
                ? `<div style="font-size:12px;color:#fca5a5;margin-bottom:8px;">${escapeHtml(this.state.socialFeedback)}</div>`
                : ''
            }
            ${
              !party
                ? `
                  <p style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
                    Lập tổ đội để nhận thưởng <strong>+20% EXP mỗi đồng đội</strong> trong cùng bản đồ và cùng khiêu chiến Boss.
                  </p>
                  <button class="btn-primary" id="btn-party-create">+ Lập Tổ Đội Mới</button>
                `
                : `
                  <div style="font-size:12px;color:var(--jade);margin-bottom:8px;">
                    Mã đội: <strong>${escapeHtml(party.id)}</strong> · Thành viên: ${party.members.length}/${MAX_PARTY_SIZE}
                  </div>
                  ${party.members
                    .map((m) => {
                      const zoneName = getMapById(m.mapId)?.name ?? m.mapId;
                      return `<div class="party-member-card">
                        <div>
                          <div style="font-weight:700;color:var(--gold-soft);">
                            ${m.isLeader ? '👑 ' : ''}${escapeHtml(m.name)} <span style="color:var(--text-muted);font-size:11px;">(Lv.${m.level})</span>
                          </div>
                          <div style="font-size:11px;color:var(--text-muted);">Khu vực: ${escapeHtml(zoneName)}</div>
                        </div>
                        ${
                          isLeader && m.sessionId !== this.state.localSessionId
                            ? `<button class="close-btn" data-kick-sid="${escapeHtml(m.sessionId)}">Mời ra</button>`
                            : ''
                        }
                      </div>`;
                    })
                    .join('')}
                  ${
                    isLeader
                      ? `
                        <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.2);">
                          <div style="font-size:12px;font-weight:700;color:var(--gold);margin-bottom:6px;">Mời đồng đạo theo tên</div>
                          <div class="chat-input-row" style="margin-bottom:8px;">
                            <input id="party-invite-name" type="text" placeholder="Nhập tên nhân vật online..." />
                            <button class="hud-btn" id="btn-party-invite-name">Mời</button>
                          </div>
                          ${
                            othersInRoom.length > 0
                              ? `<div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">Đạo hữu ở cùng bản đồ:</div>
                                 <div style="display:flex;flex-wrap:wrap;gap:6px;">
                                   ${othersInRoom
                                     .map(
                                       (rp) =>
                                         `<button class="hud-btn" data-invite-sid="${escapeHtml(rp.sessionId)}">+ Mời ${escapeHtml(rp.name)} (Lv.${rp.level})</button>`
                                     )
                                     .join('')}
                                 </div>`
                              : ''
                          }
                        </div>
                      `
                      : ''
                  }
                  <button class="close-btn" id="btn-party-leave" style="width:100%;margin-top:12px;padding:8px;">Rời Tổ Đội</button>
                `
            }
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'npc' && this.state.npcDialog) {
      const dlg = this.state.npcDialog;
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">🧙 ${escapeHtml(dlg.name)}</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <p style="font-size:13px;line-height:1.6;margin-bottom:14px;">${escapeHtml(dlg.greeting)}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${
                dlg.role === 'forge'
                  ? `<button class="btn-primary" id="btn-npc-open-forge">⚒ Mở Lò Rèn Bát Quái</button>`
                  : `<button class="btn-primary" id="btn-npc-heal">💚 Điều Tức Hồi Phục Đầy Máu</button>`
              }
            </div>
          </div>
        </div>
      `;
    }

    const titles: Record<string, string> = {
      quest: 'Nhiệm Vụ & Khắc Chế Quái/Boss',
      settings: 'Cài Đặt & Âm Thanh',
    };

    const bodyByTab: Record<string, string> = {
      quest: `<ul style="font-size:12px;line-height:1.7;padding-left:16px;">
        <li><strong>Yêu Lang (Hoa Quả Sơn)</strong>: Đi theo đàn 5 con bao vây → Dùng <em>Đại Tướng</em> quét rộng.</li>
        <li><strong>Hỏa Diệm Yêu (Hỏa Diệm Sơn)</strong>: Chết để lại vũng lửa → Dùng <em>Tiểu Tướng</em> né lửa.</li>
        <li><strong>Hắc Hùng Tinh (Hắc Phong Sơn)</strong>: Giáp dày giảm 50% sát thương → Dùng <em>Định Hải Thần Châm</em> làm choáng.</li>
        <li><strong>Sa Yêu Thủy Quái (Lưu Sa Hà)</strong>: Ẩn dưới cát → Dùng <em>Cân Đẩu Vân Phi Kích</em> phá ẩn.</li>
        <li><strong>Hà Binh Giải Tướng (Đông Hải)</strong>: Mai cua chặn 70% phía trước → Dùng <em>Thất Thập Nhị Biến</em> đánh vòng sau lưng.</li>
        <li><strong>Kim Sí Đại Bàng (Kim Sí Lĩnh)</strong>: Chờ lao xuống rồi đổi <em>Đại Tướng</em> phản công.</li>
      </ul>`,
      settings: `
        <p style="font-size:13px;margin-bottom:10px;">Kết nối: <strong>${this.state.online ? 'Colyseus Online' : 'Local Preview'}</strong> · Lưu trữ: <strong>${this.state.isCloudSession ? 'Supabase Cloud' : 'Chưa đăng nhập'}</strong></p>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          <button id="btn-toggle-sound" class="hud-btn">
            ${soundManager.isMuted() ? '🔇 Bật nhạc nền' : '🔊 Tắt nhạc nền'}
          </button>
          <button id="btn-toggle-fps" class="hud-btn" style="${this.state.showPerfOverlay ? 'border-color:var(--jade);color:var(--jade);' : ''}">
            ${this.state.showPerfOverlay ? '📊 Ẩn FPS' : '📊 Hiện FPS'}
          </button>
          <button id="btn-fullscreen-landscape" class="hud-btn">📱 Toàn màn hình ngang</button>
        </div>
        <div style="padding:10px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.2);margin-bottom:10px;">
          <div style="font-size:12px;font-weight:700;color:var(--gold-soft);margin-bottom:6px;">Chất lượng đồ họa Mobile</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            ${(['high', 'medium', 'low'] as GraphicsQuality[])
              .map((q) => {
                const active = this.state.graphicsQuality === q;
                const shortLabel = q === 'high' ? 'Cao' : q === 'medium' ? 'Trung bình' : 'Tiết kiệm';
                return `<button class="hud-btn" data-gfx-quality="${q}" style="${
                  active ? 'border-color:var(--jade);color:var(--jade);background:rgba(45,212,191,0.14);' : ''
                }">${shortLabel}</button>`;
              })
              .join('')}
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:5px;">Đang chọn: ${getQualityProfile(this.state.graphicsQuality).label}</div>
        </div>
        ${
          !this.state.isStandalonePwa
            ? `<div style="margin-bottom:10px;">
                <button id="btn-pwa-install" class="btn-primary" style="margin-top:0;padding:9px;font-size:13px;">
                  📲 ${this.state.pwaInstallAvailable ? 'Cài Đặt Ứng Dụng (PWA)' : 'Hướng Dẫn Cài Đặt Lên Màn Hình Chính'}
                </button>
                ${
                  this.settingsFeedback
                    ? `<div id="settings-pwa-msg" style="font-size:11px;color:var(--jade);margin-top:5px;">${escapeHtml(this.settingsFeedback)}</div>`
                    : ''
                }
              </div>`
            : `<div style="font-size:11px;color:var(--jade);margin-bottom:10px;">✓ Đang chạy ở chế độ ứng dụng PWA độc lập.</div>`
        }
        ${
          this.state.isCloudSession
            ? `<div style="padding:10px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.2);margin-bottom:10px;">
                <label class="form-label">Đổi mật khẩu tài khoản</label>
                <div style="display:flex;gap:6px;">
                  <input id="hud-new-pwd" class="form-input" type="password" placeholder="Mật khẩu mới (>= 6 ký tự)" />
                  <button id="btn-hud-chpwd" class="hud-btn" style="white-space:nowrap;">Đổi MK</button>
                </div>
                <div id="hud-pwd-msg" style="font-size:11px;color:var(--jade);margin-top:4px;"></div>
              </div>`
            : ''
        }
        <button id="btn-hud-logout" class="close-btn" style="width:100%;padding:8px;margin-bottom:10px;">
          ${this.state.isCloudSession ? '☁ Lưu Tiến Trình & Đăng Xuất' : '← Quay về Màn Hình Chính'}
        </button>
        <p style="font-size:12px;color:var(--text-muted);">Hỗ trợ cài đặt PWA lên màn hình chính Android & iOS. Khuyến nghị xoay ngang điện thoại khi chiến đấu.</p>
      `,
    };

    return `
      <div class="modal-backdrop pointer-auto" data-close-modal="1">
        <div class="modal-box" onclick="event.stopPropagation()">
          <div class="modal-head">
            <div class="modal-title">${titles[this.activeModal] ?? ''}</div>
            <button class="close-btn" id="btn-modal-close">Đóng</button>
          </div>
          ${bodyByTab[this.activeModal] ?? ''}
        </div>
      </div>
    `;
  }

  public render(): void {
    const stats = computeBaseStats(this.state.level);
    const maxHpBig = this.state.hpMax > 0n ? this.state.hpMax : BigInt(stats.hp);
    const hpPct = maxHpBig > 0n ? Number((this.state.hpCurrent * 100n) / maxHpBig) : 100;
    const resPct = Math.min(
      100,
      Math.round((this.state.resourceCurrent / Math.max(1, this.state.resourceMax)) * 100)
    );
    const expPct =
      this.state.expRequired > 0n
        ? Math.min(100, Number((this.state.exp * 100n) / this.state.expRequired))
        : 100;

    const skills = this.getSkillLabels();
    const passiveTag =
      this.state.weaponLine === 'nhu_y_kim_co_bong' && this.state.inBaoThe
        ? ' · 🔥 Bạo Thể'
        : this.state.weaponLine === 'tru_tien_tu_kiem' && this.state.satKhiStacks > 0
        ? ` · Sát Khí x${this.state.satKhiStacks}`
        : '';

    this.container.innerHTML = `
      <div class="hud-top">
        <div class="status-panel pointer-auto">
          <div class="char-header">
            <span class="char-name">${this.state.name} · Lv.${this.state.level}</span>
            <span class="realm-badge">${stats.realm.realmName} · ${stats.realm.subRealmName}</span>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-hp" style="width:${hpPct}%"></div></div>
            <div class="bar-label"><span>HP (Công ${formatBigIntCompact(stats.atk)})</span><span>${formatBigIntCompact(this.state.hpCurrent)} / ${formatBigIntCompact(maxHpBig)}</span></div>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-res" style="width:${resPct}%"></div></div>
            <div class="bar-label"><span>${this.state.resourceLabel}${passiveTag}</span><span>${this.state.resourceCurrent} / ${this.state.resourceMax}</span></div>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-exp" style="width:${expPct}%"></div></div>
            <div class="bar-label"><span>EXP</span><span>${formatBigIntCompact(this.state.exp)} / ${formatBigIntCompact(this.state.expRequired)}</span></div>
          </div>
          ${
            this.state.pendingBreakthrough
              ? `<button id="btn-hud-breakthrough" class="btn-primary" style="margin-top:6px;padding:6px;font-size:12px;">⚡ ĐỘT PHÁ CẢNH GIỚI</button>`
              : ''
          }
        </div>

        <div class="menu-dock pointer-auto">
          <button class="hud-btn" data-modal="party">Tổ đội${
            this.state.party ? ` (${this.state.party.members.length})` : ''
          }${this.state.pendingInvite ? '<span class="hud-badge">!</span>' : ''}</button>
          <button class="hud-btn" data-modal="chat">Chat${
            this.state.unreadChat > 0 ? `<span class="hud-badge">${this.state.unreadChat}</span>` : ''
          }</button>
          <button class="hud-btn" data-modal="bag">Túi đồ</button>
          <button class="hud-btn" data-modal="forge">⚒ Lò Rèn</button>
          <button class="hud-btn" data-modal="cultivate">Tu luyện</button>
          <button class="hud-btn" data-modal="quest">Nhiệm vụ</button>
          <button class="hud-btn" data-modal="map">Bản đồ</button>
          <button class="hud-btn" data-modal="settings">Cài đặt</button>
        </div>
      </div>

      <div class="chat-ticker pointer-auto" id="hud-chat-ticker">${this.renderChatTickerInnerHtml()}</div>
      ${
        this.state.pendingInvite
          ? `<div class="invite-toast pointer-auto">
              <div style="font-weight:700;color:var(--jade);margin-bottom:4px;">🤝 Lời mời Tổ Đội</div>
              <div style="margin-bottom:8px;"><strong>${escapeHtml(
                this.state.pendingInvite.leaderName
              )}</strong> mời bạn gia nhập tổ đội.</div>
              <div style="display:flex;gap:6px;">
                <button class="btn-primary" id="btn-invite-accept" style="margin-top:0;padding:6px 10px;font-size:12px;">Chấp nhận</button>
                <button class="close-btn" id="btn-invite-decline" style="padding:6px 10px;">Từ chối</button>
              </div>
            </div>`
          : ''
      }

      <div class="zone-banner">${this.state.currentMapName} · ${this.state.mapKindLabel} (Lv.${this.state.recommendedLevelMin}+) ${
      this.state.syncStatus === 'saved'
        ? '☁'
        : this.state.syncStatus === 'saving'
        ? '⏳'
        : this.state.syncStatus === 'error'
        ? '⚠'
        : ''
    } ${this.state.online ? '🟢' : '🟡'}</div>
      ${
        this.state.showPerfOverlay
          ? `<div class="fps-pill">${this.state.currentFps} FPS · ${
              this.state.graphicsQuality === 'high'
                ? 'Cao'
                : this.state.graphicsQuality === 'medium'
                ? 'Vừa'
                : 'Nhẹ'
            }</div>`
          : ''
      }
      ${this.renderBossHudHtml()}

      <div class="combat-cluster pointer-auto">
        <button class="skill-btn skill-basic" id="btn-basic-atk">Đánh<br/>Thường</button>
        <button class="skill-btn skill-stance" id="btn-stance">${this.getStanceButtonLabel()}<div class="skill-cd" data-cd-key="stance" style="display:none"></div></button>
        ${skills
          .map(
            (s, idx) =>
              `<button class="skill-btn ${s.cls}" data-skill-slot="${idx + 1}">${s.short}<div class="skill-cd" data-cd-key="${s.key}" style="display:none"></div></button>`
          )
          .join('')}
      </div>

      <div class="portrait-tip">Xoay ngang điện thoại để tối ưu góc nhìn chiến đấu</div>
      ${this.renderModalHtml()}
    `;

    this.bindEvents();
    this.renderCooldownBadgesOnly();
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-basic-atk')?.addEventListener('click', () => this.callbacks.onBasicAttack());
    this.container.querySelector('#btn-stance')?.addEventListener('click', () => this.callbacks.onToggleStance());
    this.container.querySelector('#btn-hud-breakthrough')?.addEventListener('click', () => this.callbacks.onBreakthrough());
    this.container.querySelector('#btn-modal-breakthrough')?.addEventListener('click', () => {
      this.activeModal = 'none';
      this.callbacks.onBreakthrough();
    });
    this.container.querySelectorAll<HTMLElement>('[data-skill-slot]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onCastSkill(Number(btn.dataset.skillSlot ?? '1')));
    });
    this.container.querySelectorAll<HTMLElement>('[data-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.modal as HudOverlay['activeModal'];
        this.activeModal = this.activeModal === tab ? 'none' : tab;
        this.forgeFeedback = '';
        if (this.activeModal === 'chat') {
          this.callbacks.onMarkChatRead();
        }
        this.render();
      });
    });
    this.container.querySelector('#hud-chat-ticker')?.addEventListener('click', () => {
      this.activeModal = 'chat';
      this.callbacks.onMarkChatRead();
      this.render();
      const listEl = this.container.querySelector<HTMLElement>('#chat-messages-list');
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
    });
    this.container.querySelectorAll<HTMLElement>('[data-chat-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeChatTab = btn.dataset.chatTab === 'party' ? 'party' : 'world';
        this.render();
        const listEl = this.container.querySelector<HTMLElement>('#chat-messages-list');
        if (listEl) listEl.scrollTop = listEl.scrollHeight;
      });
    });
    const submitChat = () => {
      const input = this.container.querySelector<HTMLInputElement>('#chat-input');
      const txt = input?.value?.trim() ?? '';
      if (!txt) return;
      this.callbacks.onSendChat(this.activeChatTab, txt);
      if (input) input.value = '';
    };
    this.container.querySelector('#btn-chat-send')?.addEventListener('click', submitChat);
    this.container.querySelector<HTMLInputElement>('#chat-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitChat();
      }
    });
    this.container.querySelector('#btn-party-create')?.addEventListener('click', () => {
      this.callbacks.onCreateParty();
    });
    this.container.querySelector('#btn-party-leave')?.addEventListener('click', () => {
      this.callbacks.onLeaveParty();
    });
    this.container.querySelector('#btn-party-invite-name')?.addEventListener('click', () => {
      const input = this.container.querySelector<HTMLInputElement>('#party-invite-name');
      const name = input?.value?.trim() ?? '';
      if (!name) return;
      this.callbacks.onInviteParty({ targetName: name });
      if (input) input.value = '';
    });
    this.container.querySelectorAll<HTMLElement>('[data-invite-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.inviteSid ?? '';
        if (sid) this.callbacks.onInviteParty({ targetSessionId: sid });
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-kick-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.kickSid ?? '';
        if (sid) this.callbacks.onKickParty(sid);
      });
    });
    this.container.querySelector('#btn-invite-accept')?.addEventListener('click', () => {
      if (this.state.pendingInvite) {
        this.callbacks.onAcceptInvite(this.state.pendingInvite.partyId);
      }
    });
    this.container.querySelector('#btn-invite-decline')?.addEventListener('click', () => {
      this.callbacks.onDeclineInvite();
    });
    this.container.querySelector('#btn-npc-open-forge')?.addEventListener('click', () => {
      this.callbacks.onCloseNpcDialog();
      this.activeModal = 'forge';
      this.render();
    });
    this.container.querySelector('#btn-npc-heal')?.addEventListener('click', () => {
      this.callbacks.onHealAtNpc();
      this.activeModal = 'none';
      this.callbacks.onCloseNpcDialog();
      this.render();
    });
    this.container.querySelectorAll<HTMLElement>('[data-forge-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedForgeSlot = (btn.dataset.forgeSlot as EquipmentSlot) ?? 'weapon';
        this.forgeFeedback = '';
        this.render();
      });
    });
    this.container.querySelector('#btn-forge-star')?.addEventListener('click', () => {
      const res = this.callbacks.onForgeUpgradeStar(this.selectedForgeSlot);
      this.forgeFeedback = res.message;
      this.render();
    });
    this.container.querySelector('#btn-forge-level')?.addEventListener('click', () => {
      const res = this.callbacks.onForgeUpgradeLevel(this.selectedForgeSlot);
      this.forgeFeedback = res.message;
      this.render();
    });
    this.container.querySelectorAll<HTMLElement>('[data-convert-frag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.convertFrag ?? '';
        const res = this.callbacks.onConvertFragments(fid);
        this.forgeFeedback = res.message;
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-switch-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const line = btn.dataset.switchWpn as WeaponLineId;
        this.activeModal = 'none';
        this.callbacks.onWeaponLineChange(line);
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-tp-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetMapId = btn.dataset.tpMap ?? '';
        if (targetMapId) {
          this.activeModal = 'none';
          this.callbacks.onTeleportMap(targetMapId);
        }
      });
    });
    this.container.querySelector('#btn-toggle-sound')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.toggleMute();
      this.render();
    });
    this.container.querySelector('#btn-toggle-fps')?.addEventListener('click', () => {
      this.callbacks.onTogglePerfOverlay();
    });
    this.container.querySelector('#btn-fullscreen-landscape')?.addEventListener('click', async () => {
      const ok = await mobilePerf.requestFullscreenLandscape();
      this.settingsFeedback = ok
        ? 'Đã chuyển sang chế độ toàn màn hình ngang.'
        : 'Trình duyệt không hỗ trợ khóa xoay tự động; vui lòng xoay ngang thiết bị.';
      this.render();
    });
    this.container.querySelectorAll<HTMLElement>('[data-gfx-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = (btn.dataset.gfxQuality as GraphicsQuality) ?? 'high';
        this.callbacks.onQualityChange(q);
      });
    });
    this.container.querySelector('#btn-pwa-install')?.addEventListener('click', async () => {
      const res = await mobilePerf.promptPwaInstall();
      this.settingsFeedback = res.message;
      this.render();
    });
    this.container.querySelector('#btn-hud-chpwd')?.addEventListener('click', async () => {
      const val = this.container.querySelector<HTMLInputElement>('#hud-new-pwd')?.value ?? '';
      const res = await authService.changePassword(val);
      const msgEl = this.container.querySelector<HTMLElement>('#hud-pwd-msg');
      if (msgEl) {
        msgEl.style.color = res.ok ? '#5eead4' : '#fca5a5';
        msgEl.textContent = res.message;
      }
    });
    this.container.querySelector('#btn-hud-logout')?.addEventListener('click', () => {
      this.activeModal = 'none';
      this.callbacks.onLogout();
    });
    this.container.querySelector('#btn-modal-close')?.addEventListener('click', () => {
      if (this.activeModal === 'npc') this.callbacks.onCloseNpcDialog();
      this.activeModal = 'none';
      this.render();
    });
    this.container.querySelector('[data-close-modal="1"]')?.addEventListener('click', () => {
      if (this.activeModal === 'npc') this.callbacks.onCloseNpcDialog();
      this.activeModal = 'none';
      this.render();
    });

    const slider = this.container.querySelector<HTMLInputElement>('#range-level-preview');
    slider?.addEventListener('input', () => this.callbacks.onLevelPreviewChange?.(Number(slider.value)));

    this.container.querySelectorAll<HTMLElement>('[data-jump-lv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.jumpLv ?? '1');
        this.callbacks.onLevelPreviewChange?.(getRealmByLevel(lv).level);
      });
    });
  }

  public destroy(): void {
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    this.container.remove();
  }
}
