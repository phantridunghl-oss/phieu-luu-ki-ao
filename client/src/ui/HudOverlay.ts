import {
  computeBaseStats,
  getRealmByLevel,
  MAX_LEVEL,
  weaponsConfig,
  type StaffStance,
  type WeaponLineId,
} from '@plka/shared';

export interface HudCallbacks {
  onBasicAttack: () => void;
  onToggleStance: () => void;
  onCastSkill: (slotIndex: number) => void;
  onLevelPreviewChange?: (newLevel: number) => void;
}

export interface HudState {
  name: string;
  level: number;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  hpCurrent: bigint;
  resourceLabel: string;
  resourceCurrent: number;
  resourceMax: number;
  expPct: number;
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
    this.render();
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
    const line = weaponsConfig.weaponLines.find((w) => w.id === this.state.weaponLine);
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
    const swordLabel = line ? 'Kiếm Trận' : 'Tứ Kiếm';
    return [
      { key: 's1', short: 'Tru Tiên', cls: 'skill-s1' },
      { key: 's2', short: 'Lục Tiên', cls: 'skill-s2' },
      { key: 's3', short: 'Hãm Tiên', cls: 'skill-s3' },
      { key: 's4', short: swordLabel, cls: 'skill-s4' },
    ];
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
            <p style="font-size:13px;margin-bottom:12px;">
              Công cơ bản: <strong>${Number(stats.atk).toLocaleString('vi-VN')}</strong> ·
              Máu cơ bản: <strong>${Number(stats.hp).toLocaleString('vi-VN')}</strong>
            </p>
            <label class="form-label">Thử tra cứu nhanh cấp độ (1 – 9.999 khớp 100% Excel):</label>
            <input type="range" id="range-level-preview" min="1" max="${MAX_LEVEL}" value="${this.state.level}" style="width:100%;margin-bottom:8px;" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${[1, 14, 51, 121, 751, 1500, 2801, 9999]
                .map((lv) => `<button class="hud-btn" data-jump-lv="${lv}">Cấp ${lv}</button>`)
                .join('')}
            </div>
          </div>
        </div>
      `;
    }

    const titles: Record<string, string> = {
      map: 'Bản đồ Thế Giới Tây Du (7 Khu vực & 3 Đấu trường Boss)',
      bag: 'Túi Đồ & Trang Bị',
      quest: 'Nhiệm Vụ Tu Tiên',
      settings: 'Cài Đặt & Tối Ưu Di Động',
    };

    const bodyByTab: Record<string, string> = {
      map: `<ul style="font-size:13px;line-height:1.7;padding-left:18px;">
        <li><strong>Thiên Cung</strong> (Hiện tại — Sảnh chờ, Lò Rèn, Cổng Dịch Chuyển)</li>
        <li><strong>Hoa Quả Sơn</strong> (Cấp 1+ · Yêu Lang · Linh Thiết)</li>
        <li><strong>Hỏa Diệm Sơn</strong> (Cấp 14+ · Hỏa Diệm Yêu · Hỏa Tinh)</li>
        <li><strong>Hắc Phong Sơn</strong> (Cấp 30+ · Hắc Hùng Tinh · Đỉnh Hắc Phong Đài)</li>
        <li><strong>Lưu Sa Hà</strong> (Cấp 51+ · Sa Yêu Thủy Quái · Tử Kim Sa)</li>
        <li><strong>Đông Hải</strong> (Cấp 80+ · Hà Binh Giải Tướng · Long Cung Bảo Điện)</li>
        <li><strong>Kim Sí Lĩnh</strong> (Cấp 121+ · Kim Sí Đại Bàng · Vân Đỉnh Kim Sí Đài)</li>
      </ul>
      <p style="font-size:12px;color:var(--text-muted);margin-top:8px;">Bước lại gần 6 Cổng Dịch Chuyển ở rìa Thiên Cung để kiểm tra điểm đến (sẽ mở khóa di chuyển sang map quái ở Giai đoạn 4).</p>`,
      bag: `<p style="font-size:13px;">Trang bị hiện tại: <strong>${
        this.state.weaponLine === 'nhu_y_kim_co_bong'
          ? 'Như Ý Kim Cô Bổng (Cấp 1 · Phàm Thiết)'
          : this.state.weaponLine === 'no_lien_chau'
          ? 'Nỏ Liên Châu (Cấp 1 · Mộc Nỏ)'
          : 'Tru Tiên Tứ Kiếm (Khởi đầu)'
      }</strong></p><p style="font-size:12px;color:var(--text-muted);margin-top:8px;">Vàng: ${this.state.gold} · Lượt Boss hôm nay: ${this.state.bossRunsRemaining}/3. Hệ thống Túi đồ & Lò Rèn chi tiết sẽ mở ở Giai đoạn 6.</p>`,
      quest: `<p style="font-size:13px;"><strong>Nhiệm vụ khởi đầu:</strong> Làm quen Thiên Cung, thử đổi Pháp Tướng (<em>Thu Phóng Tự Như</em>) và kiểm tra 6 Cổng Dịch Chuyển.</p>`,
      settings: `<p style="font-size:13px;">Chế độ kết nối: <strong>${this.state.online ? 'Colyseus Server Online' : 'Local Preview (Chưa bật server)'}</strong></p>
      <p style="font-size:12px;color:var(--text-muted);margin-top:6px;">Hỗ trợ cài đặt PWA lên màn hình chính Android & iOS (Chrome/Safari → Thêm vào màn hình chính). Khuyến nghị xoay ngang màn hình khi chiến đấu.</p>`,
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
    const hpPct =
      maxHpBig > 0n
        ? Number((this.state.hpCurrent * 100n) / maxHpBig)
        : 100;
    const resPct = Math.min(
      100,
      Math.round((this.state.resourceCurrent / Math.max(1, this.state.resourceMax)) * 100)
    );
    const stanceLabel =
      this.state.weaponLine === 'nhu_y_kim_co_bong'
        ? this.state.stance === 'dai_tuong'
          ? 'Đại Tướng'
          : 'Tiểu Tướng'
        : this.state.weaponLine === 'no_lien_chau'
        ? 'Nạp Tiễn'
        : 'Đổi Kiếm';

    const skills = this.getSkillLabels();

    this.container.innerHTML = `
      <div class="hud-top">
        <div class="status-panel pointer-auto">
          <div class="char-header">
            <span class="char-name">${this.state.name} · Cấp ${this.state.level}</span>
            <span class="realm-badge">${stats.realm.realmName} · ${stats.realm.subRealmName}</span>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-hp" style="width:${hpPct}%"></div></div>
            <div class="bar-label"><span>HP</span><span>${Number(this.state.hpCurrent).toLocaleString('vi-VN')} / ${Number(stats.hp).toLocaleString('vi-VN')}</span></div>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-res" style="width:${resPct}%"></div></div>
            <div class="bar-label"><span>${this.state.resourceLabel}</span><span>${this.state.resourceCurrent} / ${this.state.resourceMax}</span></div>
          </div>
          <div class="bar-row">
            <div class="bar-track"><div class="bar-fill bar-exp" style="width:${this.state.expPct}%"></div></div>
          </div>
        </div>

        <div class="menu-dock pointer-auto">
          <button class="hud-btn" data-modal="bag">Túi đồ</button>
          <button class="hud-btn" data-modal="cultivate">Tu luyện</button>
          <button class="hud-btn" data-modal="quest">Nhiệm vụ</button>
          <button class="hud-btn" data-modal="map">Bản đồ</button>
          <button class="hud-btn" data-modal="settings">Cài đặt</button>
        </div>
      </div>

      <div class="zone-banner">Thiên Cung · Sảnh Chờ & Lò Rèn ${this.state.online ? '🟢' : '🟡'}</div>

      <div class="combat-cluster pointer-auto">
        <button class="skill-btn skill-basic" id="btn-basic-atk">Đánh<br/>Thường</button>
        <button class="skill-btn skill-stance" id="btn-stance">${stanceLabel}<div class="skill-cd" data-cd-key="stance" style="display:none"></div></button>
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
      const stats = computeBaseStats(lv);
      this.state.level = lv;
      this.state.hpCurrent = BigInt(stats.hp);
      this.callbacks.onLevelPreviewChange?.(lv);
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-jump-lv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.jumpLv ?? '1');
        const realm = getRealmByLevel(lv);
        const stats = computeBaseStats(realm.level);
        this.state.level = realm.level;
        this.state.hpCurrent = BigInt(stats.hp);
        this.callbacks.onLevelPreviewChange?.(realm.level);
        this.render();
      });
    });
  }

  public destroy(): void {
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    this.container.remove();
  }
}
