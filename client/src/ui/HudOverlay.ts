import {
  computeBaseStats,
  formatBigIntCompact,
  getAllPlayableMaps,
  getMaterialName,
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
  resourceLabel: string;
  resourceCurrent: number;
  resourceMax: number;
  inBaoThe: boolean;
  satKhiStacks: number;
  online: boolean;
  bossRunsRemaining: number;
  gold: string;
  materials: Record<string, number>;
  bossHud?: BossHudInfo | null;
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
      const matEntries = Object.entries(this.state.materials).filter(([, q]) => q > 0);
      return `
        <div class="modal-backdrop pointer-auto" data-close-modal="1">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="modal-head">
              <div class="modal-title">Túi Đồ, Nguyên Liệu & Thần Khí</div>
              <button class="close-btn" id="btn-modal-close">Đóng</button>
            </div>
            <p style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Chuyển tuyến Thần Khí:</p>
            <div class="weapon-grid" style="margin-bottom:12px;">
              <button class="weapon-chip ${this.state.weaponLine === 'nhu_y_kim_co_bong' ? 'active' : ''}" data-switch-wpn="nhu_y_kim_co_bong">Như Ý Kim Cô Bổng</button>
              <button class="weapon-chip ${this.state.weaponLine === 'no_lien_chau' ? 'active' : ''}" data-switch-wpn="no_lien_chau">Nỏ Liên Châu</button>
              <button class="weapon-chip ${this.state.weaponLine === 'tru_tien_tu_kiem' ? 'active' : ''}" data-switch-wpn="tru_tien_tu_kiem">Tru Tiên Tứ Kiếm</button>
            </div>
            <div style="font-size:12px;margin-bottom:10px;color:var(--gold-soft)">
              Vàng: <strong>${this.state.gold}</strong> · Lượt Boss miễn phí hôm nay: <strong>${this.state.bossRunsRemaining}/3</strong>
            </div>
            <div style="font-size:12px;font-weight:700;color:var(--jade);margin-bottom:6px;">Kho Nguyên Liệu & Vé:</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;">
              ${
                matEntries.length === 0
                  ? `<div style="font-size:12px;color:var(--text-muted)">Chưa có nguyên liệu nào. Hãy đánh quái hoặc Boss!</div>`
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
      </ul>
      <p style="font-size:12px;color:var(--jade);margin-top:8px;">Mẹo: Hạ quái bằng đúng kỹ năng khắc chế mà không trúng đòn được thưởng <strong>+10% nguyên liệu</strong>!</p>`,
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
          <button class="hud-btn" data-modal="bag">Túi đồ</button>
          <button class="hud-btn" data-modal="cultivate">Tu luyện</button>
          <button class="hud-btn" data-modal="quest">Nhiệm vụ</button>
          <button class="hud-btn" data-modal="map">Bản đồ</button>
          <button class="hud-btn" data-modal="settings">Cài đặt</button>
        </div>
      </div>

      <div class="zone-banner">${this.state.currentMapName} · ${this.state.mapKindLabel} (Lv.${this.state.recommendedLevelMin}+) ${this.state.online ? '🟢' : '🟡'}</div>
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
