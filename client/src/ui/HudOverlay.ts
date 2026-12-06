import {
  computeBaseStats,
  formatBigIntCompact,
  getAllPlayableMaps,
  getRealmByLevel,
  MAX_LEVEL,
  type StaffStance,
  type SwordId,
  type WeaponLineId,
} from '@plka/shared';
import { soundManager } from '../systems/SoundManager';

export interface HudCallbacks {
  onBasicAttack: () => void;
  onToggleStance: () => void;
  onCastSkill: (slotIndex: number) => void;
  onBreakthrough: () => void;
  onWeaponLineChange: (line: WeaponLineId) => void;
  onTeleportMap: (targetMapId: string) => void;
  onLevelPreviewChange?: (newLevel: number) => void;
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
  resourceLabel: string;
  resourceCurrent: number;
  resourceMax: number;
  inBaoThe: boolean;
  satKhiStacks: number;
  online: boolean;
  bossRunsRemaining: number;
  gold: string;
}

export class HudOverlay {
  private container: HTMLElement;
  private cooldownTimers: Record<string, number> = {};
  private intervalId: number | null = null;
  private activeModal: 'none' | 'cultivate' | 'map' | 'bag' | 'quest' | 'settings' = 'none';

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

  public updateState(partial: Partial<HudState>): void {
    this.state = { ...this.state, ...partial };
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

  private renderModalHtml(): string {
    if (this.activeModal === 'none') return '';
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
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">Túi Đồ & Chuyển Đổi Thần Khí</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <p style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
              Chuyển nhanh tuyến Thần Khí để trải nghiệm đủ 3 bộ kỹ năng:
            </p>
            <div class="weapon-grid" style="margin-bottom:12px;">
              <button class="weapon-chip ${this.state.weaponLine === 'nhu_y_kim_co_bong' ? 'active' : ''}" data-switch-wpn="nhu_y_kim_co_bong">Như Ý Kim Cô Bổng</button>
              <button class="weapon-chip ${this.state.weaponLine === 'no_lien_chau' ? 'active' : ''}" data-switch-wpn="no_lien_chau">Nỏ Liên Châu</button>
              <button class="weapon-chip ${this.state.weaponLine === 'tru_tien_tu_kiem' ? 'active' : ''}" data-switch-wpn="tru_tien_tu_kiem">Tru Tiên Tứ Kiếm</button>
            </div>
            <p style="font-size:12px;color:var(--text-muted);">Vàng: ${this.state.gold} · Lượt Boss hôm nay: ${this.state.bossRunsRemaining}/3. Lò Rèn 5 cấp 5 sao sẽ mở ở Giai đoạn 6.</p>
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
              <div class="modal-title">Bản Đồ Thế Giới Tây Du (10 Khu Vực)</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${allMaps
                .map((m) => {
                  const isCurrent = m.id === this.state.currentMapId;
                  const under = this.state.level < m.recommendedLevelMin;
                  const tag = m.isSafeZone ? 'Sảnh Chờ' : m.isBossArena ? 'Đấu Trường Boss' : 'Khu Quái';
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

    const titles: Record<string, string> = {
      quest: 'Nhiệm Vụ Tu Tiên',
      settings: 'Cài Đặt & Âm Thanh',
    };

    const bodyByTab: Record<string, string> = {
      quest: `<p style="font-size:13px;"><strong>Nhiệm vụ Hành Trình Tây Du:</strong> Khám phá các Cổng Dịch Chuyển tại Thiên Cung hoặc mở <strong>Bản đồ</strong> để tiến vào 6 khu vực quái và 3 Đấu trường Boss!</p>`,
      settings: `
        <p style="font-size:13px;margin-bottom:10px;">Chế độ kết nối: <strong>${this.state.online ? 'Colyseus Server Online' : 'Local Preview (Chưa bật server)'}</strong></p>
        <button id="btn-toggle-sound" class="hud-btn" style="margin-bottom:10px;">
          ${soundManager.isMuted() ? '🔇 Đang tắt nhạc nền (Bấm để bật)' : '🔊 Đang bật nhạc nền ngũ cung (Bấm để tắt)'}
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
    const maxHpBig = BigInt(stats.hp);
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
            <div class="bar-label"><span>HP (Công ${formatBigIntCompact(stats.atk)})</span><span>${formatBigIntCompact(this.state.hpCurrent)} / ${formatBigIntCompact(stats.hp)}</span></div>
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
          <button class="hud-btn" data-modal="bag">Thần khí</button>
          <button class="hud-btn" data-modal="cultivate">Tu luyện</button>
          <button class="hud-btn" data-modal="quest">Nhiệm vụ</button>
          <button class="hud-btn" data-modal="map">Bản đồ</button>
          <button class="hud-btn" data-modal="settings">Cài đặt</button>
        </div>
      </div>

      <div class="zone-banner">${this.state.currentMapName} · ${this.state.mapKindLabel} (Lv.${this.state.recommendedLevelMin}+) ${this.state.online ? '🟢' : '🟡'}</div>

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
    this.container.querySelector('#btn-basic-atk')?.addEventListener('click', () => {
      this.callbacks.onBasicAttack();
    });
    this.container.querySelector('#btn-stance')?.addEventListener('click', () => {
      this.callbacks.onToggleStance();
    });
    this.container.querySelector('#btn-hud-breakthrough')?.addEventListener('click', () => {
      this.callbacks.onBreakthrough();
    });
    this.container.querySelector('#btn-modal-breakthrough')?.addEventListener('click', () => {
      this.activeModal = 'none';
      this.callbacks.onBreakthrough();
    });
    this.container.querySelectorAll<HTMLElement>('[data-skill-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.skillSlot ?? '1');
        this.callbacks.onCastSkill(slot);
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.modal as HudOverlay['activeModal'];
        this.activeModal = this.activeModal === tab ? 'none' : tab;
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
    this.container.querySelector('#btn-modal-close')?.addEventListener('click', () => {
      this.activeModal = 'none';
      this.render();
    });
    this.container.querySelector('[data-close-modal="1"]')?.addEventListener('click', () => {
      this.activeModal = 'none';
      this.render();
    });

    const slider = this.container.querySelector<HTMLInputElement>('#range-level-preview');
    slider?.addEventListener('input', () => {
      const lv = Number(slider.value);
      this.callbacks.onLevelPreviewChange?.(lv);
    });

    this.container.querySelectorAll<HTMLElement>('[data-jump-lv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.jumpLv ?? '1');
        const realm = getRealmByLevel(lv);
        this.callbacks.onLevelPreviewChange?.(realm.level);
      });
    });
  }

  public destroy(): void {
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    this.container.remove();
  }
}
