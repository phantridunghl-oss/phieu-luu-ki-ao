import Phaser from 'phaser';
import { clampLevel, getMapById, getRealmByLevel, type WeaponLineId } from '@plka/shared';
import { authService, type CloudCharacterDTO } from '../systems/AuthService';
import { playerSession } from '../systems/PlayerSessionState';
import { soundManager } from '../systems/SoundManager';

type AuthScreenMode = 'auth' | 'character_select' | 'local_preview';
type AuthTab = 'login' | 'register' | 'forgot';

export class TitleScene extends Phaser.Scene {
  private overlayEl: HTMLDivElement | null = null;
  private screenMode: AuthScreenMode = 'auth';
  private authTab: AuthTab = 'login';
  private selectedWeapon: WeaponLineId = 'nhu_y_kim_co_bong';
  private serverOnline = false;
  private statusMessage = '';
  private statusIsError = false;
  private characters: CloudCharacterDTO[] = [];
  private maxCharacters = 3;
  private showChangePassword = false;

  constructor() {
    super('TitleScene');
  }

  create(): void {
    const { width, height } = this.scale;
    const bg = this.add.image(width / 2, height / 2, 'bg_thien_cung').setAlpha(0.7);
    bg.setScale(Math.max(width / bg.width, height / bg.height));

    this.add.particles(0, 0, 'spirit_particle', {
      x: { min: 0, max: width },
      y: { min: height, max: height + 20 },
      speedY: { min: -55, max: -25 },
      scale: { start: 0.7, end: 0 },
      alpha: { start: 0.8, end: 0 },
      lifespan: 4200,
      frequency: 120,
    });

    this.screenMode = authService.isCloudConfigured() ? 'auth' : 'local_preview';
    this.mountDom();
    this.bootstrapSessionAndServer();
  }

  private async bootstrapSessionAndServer(): Promise<void> {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:2567';
    try {
      const res = await fetch(`${apiUrl}/health`);
      this.serverOnline = res.ok;
    } catch {
      this.serverOnline = false;
    }

    if (authService.isCloudConfigured()) {
      const restored = await authService.restoreSession();
      if (restored.authenticated) {
        this.screenMode = 'character_select';
        await this.refreshCharacters();
      }
    }
    this.renderDom();
  }

  private async refreshCharacters(): Promise<void> {
    try {
      const data = await authService.listCharacters();
      this.characters = data.characters;
      this.maxCharacters = data.maxCharacters;
      this.statusMessage = '';
      this.statusIsError = false;
    } catch (err) {
      this.statusMessage = (err as Error).message;
      this.statusIsError = true;
    }
  }

  private mountDom(): void {
    const uiRoot = document.getElementById('ui-overlay');
    if (!uiRoot) return;
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'title-overlay pointer-auto';
    uiRoot.appendChild(this.overlayEl);
    this.renderDom();
  }

  private renderStatusBanner(): string {
    if (!this.statusMessage) return '';
    return `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;font-size:12px;background:${
      this.statusIsError ? 'rgba(239,68,68,0.16)' : 'rgba(45,212,191,0.14)'
    };border:1px solid ${this.statusIsError ? '#ef4444' : '#2dd4bf'};color:${
      this.statusIsError ? '#fca5a5' : '#5eead4'
    }">${this.statusMessage}</div>`;
  }

  private renderAuthScreen(): string {
    const tabBtn = (tab: AuthTab, label: string) =>
      `<button type="button" class="weapon-chip ${this.authTab === tab ? 'active' : ''}" data-auth-tab="${tab}">${label}</button>`;

    return `
      <div class="title-card">
        <div class="title-badge">Tài Khoản Đám Mây · Supabase Auth</div>
        <h1 class="title-heading">PHIÊU LƯU KÌ ẢO</h1>
        <p class="title-sub">Đăng nhập Email để lưu & khôi phục nhân vật trên mọi thiết bị</p>

        <div class="weapon-grid" style="margin-bottom:12px;">
          ${tabBtn('login', 'Đăng Nhập')}
          ${tabBtn('register', 'Đăng Ký')}
          ${tabBtn('forgot', 'Quên Mật Khẩu')}
        </div>

        <div class="form-group">
          <label class="form-label" for="auth-email">Email</label>
          <input id="auth-email" class="form-input" type="email" placeholder="daohuu@example.com" />
        </div>

        ${
          this.authTab !== 'forgot'
            ? `<div class="form-group">
                <label class="form-label" for="auth-password">Mật khẩu (tối thiểu 6 ký tự)</label>
                <input id="auth-password" class="form-input" type="password" placeholder="••••••" />
              </div>`
            : ''
        }

        <button id="btn-auth-submit" class="btn-primary">
          ${
            this.authTab === 'login'
              ? 'ĐĂNG NHẬP'
              : this.authTab === 'register'
              ? 'ĐĂNG KÝ TÀI KHOẢN'
              : 'GỬI EMAIL KHÔI PHỤC MẬT KHẨU'
          }
        </button>

        ${
          this.authTab === 'login' || this.authTab === 'register'
            ? `<button id="btn-resend-verify" class="hud-btn" style="width:100%;margin-top:8px;">Gửi lại email xác minh</button>`
            : ''
        }

        <button id="btn-switch-local" class="hud-btn" style="width:100%;margin-top:8px;border-color:rgba(148,163,184,0.35);color:var(--text-muted);">
          Chơi Thử Cục Bộ (Không cần đăng nhập)
        </button>

        ${this.renderStatusBanner()}
        <div class="server-pill">
          <span><span class="dot ${this.serverOnline ? 'online' : 'offline'}"></span>${
      this.serverOnline ? 'Máy chủ: Trực tuyến' : 'Máy chủ: Offline (Local Preview)'
    }</span>
        </div>
      </div>
    `;
  }

  private renderCharacterSelectScreen(): string {
    const email = authService.getCurrentEmail() ?? 'Tài khoản';
    const canCreate = this.characters.length < this.maxCharacters;

    return `
      <div class="title-card" style="max-height:88vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <div class="title-badge" style="margin-bottom:0;">${email}</div>
          <div style="display:flex;gap:6px;">
            <button id="btn-toggle-chpwd" class="hud-btn" style="padding:4px 8px;font-size:11px;">Đổi MK</button>
            <button id="btn-logout" class="close-btn" style="font-size:11px;">Đăng xuất</button>
          </div>
        </div>

        <h2 class="title-heading" style="font-size:20px;">Chọn Nhân Vật (${this.characters.length}/${this.maxCharacters})</h2>

        ${
          this.showChangePassword
            ? `<div style="padding:10px;border-radius:10px;background:rgba(15,23,42,0.9);border:1px solid var(--jade);margin-bottom:10px;">
                <label class="form-label">Mật khẩu mới</label>
                <div style="display:flex;gap:6px;">
                  <input id="input-new-pwd" class="form-input" type="password" placeholder="Tối thiểu 6 ký tự" />
                  <button id="btn-save-pwd" class="hud-btn" style="white-space:nowrap;">Lưu</button>
                </div>
              </div>`
            : ''
        }

        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
          ${
            this.characters.length === 0
              ? `<p style="font-size:12px;color:var(--text-muted);">Chưa có nhân vật nào. Hãy tạo tu sĩ đầu tiên bên dưới!</p>`
              : this.characters
                  .map((c) => {
                    const realm = getRealmByLevel(c.level);
                    const mapName = getMapById(c.currentMapId)?.name ?? c.currentMapId;
                    return `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.88);border:1px solid var(--border-gold);">
                        <div>
                          <div style="font-size:14px;font-weight:800;color:var(--gold-soft)">${c.name} · Lv.${c.level}</div>
                          <div style="font-size:11px;color:var(--jade)">${realm.realmName} · ${realm.subRealmName} · ${mapName}</div>
                        </div>
                        <button class="hud-btn" data-play-char="${c.id}">Vào Game</button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>

        ${
          canCreate
            ? `<div style="padding-top:10px;border-top:1px solid rgba(148,163,184,0.2);">
                <div class="form-group">
                  <label class="form-label" for="new-char-name">Tạo nhân vật mới (Đạo hiệu)</label>
                  <input id="new-char-name" class="form-input" maxlength="24" placeholder="VD: Tôn Hành Giả" />
                </div>
                <div class="weapon-grid" style="margin-bottom:8px;">
                  <button type="button" class="weapon-chip ${this.selectedWeapon === 'nhu_y_kim_co_bong' ? 'active' : ''}" data-wpn="nhu_y_kim_co_bong">Như Ý<br/>Kim Cô Bổng</button>
                  <button type="button" class="weapon-chip ${this.selectedWeapon === 'no_lien_chau' ? 'active' : ''}" data-wpn="no_lien_chau">Nỏ Liên Châu</button>
                  <button type="button" class="weapon-chip ${this.selectedWeapon === 'tru_tien_tu_kiem' ? 'active' : ''}" data-wpn="tru_tien_tu_kiem">Tru Tiên<br/>Tứ Kiếm</button>
                </div>
                <button id="btn-create-char" class="btn-primary">TẠO NHÂN VẬT & VÀO THIÊN CUNG</button>
              </div>`
            : `<p style="font-size:12px;color:#fdba74;">Đã đạt giới hạn tối đa ${this.maxCharacters} nhân vật trên tài khoản này.</p>`
        }

        ${this.renderStatusBanner()}
      </div>
    `;
  }

  private renderLocalPreviewScreen(): string {
    const cloudHint = authService.isCloudConfigured()
      ? `<button id="btn-back-auth" class="hud-btn" style="width:100%;margin-top:8px;">← Quay lại Đăng nhập Email</button>`
      : `<div style="font-size:11px;color:var(--text-muted);margin-top:8px;">Chưa cấu hình khóa Supabase trong <code>.env</code> — đang chạy chế độ Local Preview.</div>`;

    return `
      <div class="title-card">
        <div class="title-badge">Tiên Hiệp 2D MMORPG · HTML5 PWA</div>
        <h1 class="title-heading">PHIÊU LƯU KÌ ẢO</h1>
        <p class="title-sub">Hành trình tu tiên 14 đại cảnh giới (9.999 cấp) · 7 Khu vực & 3 Đấu trường Boss</p>

        <div class="form-group">
          <label class="form-label" for="input-player-name">Đạo hiệu nhân vật</label>
          <input id="input-player-name" class="form-input" maxlength="20" value="Tôn Hành Giả" />
        </div>

        <div class="form-group">
          <label class="form-label">Chọn Thần Khí khởi đầu</label>
          <div class="weapon-grid">
            <button type="button" class="weapon-chip ${this.selectedWeapon === 'nhu_y_kim_co_bong' ? 'active' : ''}" data-wpn="nhu_y_kim_co_bong">Như Ý<br/>Kim Cô Bổng</button>
            <button type="button" class="weapon-chip ${this.selectedWeapon === 'no_lien_chau' ? 'active' : ''}" data-wpn="no_lien_chau">Nỏ Liên Châu<br/>(Linh Tiễn)</button>
            <button type="button" class="weapon-chip ${this.selectedWeapon === 'tru_tien_tu_kiem' ? 'active' : ''}" data-wpn="tru_tien_tu_kiem">Tru Tiên<br/>Tứ Kiếm</button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="input-start-level">Cấp độ khởi đầu thử nghiệm (1 – 9.999)</label>
          <input id="input-start-level" class="form-input" type="number" min="1" max="9999" value="1" />
          <div id="realm-preview-line" style="font-size:12px;color:var(--jade);margin-top:4px;"></div>
        </div>

        <button id="btn-enter-game" class="btn-primary">BƯỚC VÀO THIÊN CUNG</button>
        ${cloudHint}

        <div class="server-pill">
          <span><span class="dot ${this.serverOnline ? 'online' : 'offline'}"></span>${
      this.serverOnline ? 'Máy chủ Thiên Cung: Trực tuyến (Colyseus)' : 'Máy chủ: Chế độ xem trước cục bộ'
    }</span>
        </div>
      </div>
    `;
  }

  private renderDom(): void {
    if (!this.overlayEl) return;
    if (this.screenMode === 'auth') {
      this.overlayEl.innerHTML = this.renderAuthScreen();
      this.bindAuthEvents();
    } else if (this.screenMode === 'character_select') {
      this.overlayEl.innerHTML = this.renderCharacterSelectScreen();
      this.bindCharacterSelectEvents();
    } else {
      this.overlayEl.innerHTML = this.renderLocalPreviewScreen();
      this.bindLocalPreviewEvents();
    }
  }

  private bindAuthEvents(): void {
    this.overlayEl?.querySelectorAll<HTMLElement>('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.authTab = btn.dataset.authTab as AuthTab;
        this.statusMessage = '';
        this.renderDom();
      });
    });

    this.overlayEl?.querySelector('#btn-auth-submit')?.addEventListener('click', async () => {
      const email = this.overlayEl?.querySelector<HTMLInputElement>('#auth-email')?.value ?? '';
      const pwd = this.overlayEl?.querySelector<HTMLInputElement>('#auth-password')?.value ?? '';
      if (!email.trim()) {
        this.statusMessage = 'Vui lòng nhập Email.';
        this.statusIsError = true;
        this.renderDom();
        return;
      }

      if (this.authTab === 'forgot') {
        const res = await authService.sendPasswordReset(email);
        this.statusMessage = res.message;
        this.statusIsError = !res.ok;
        this.renderDom();
        return;
      }

      if (this.authTab === 'register') {
        const res = await authService.signUp(email, pwd);
        this.statusMessage = res.message;
        this.statusIsError = !res.ok;
        if (res.ok && authService.getAccessToken()) {
          this.screenMode = 'character_select';
          await this.refreshCharacters();
        }
        this.renderDom();
        return;
      }

      const res = await authService.signIn(email, pwd);
      this.statusMessage = res.message;
      this.statusIsError = !res.ok;
      if (res.ok) {
        this.screenMode = 'character_select';
        await this.refreshCharacters();
      }
      this.renderDom();
    });

    this.overlayEl?.querySelector('#btn-resend-verify')?.addEventListener('click', async () => {
      const email = this.overlayEl?.querySelector<HTMLInputElement>('#auth-email')?.value ?? '';
      const res = await authService.resendVerification(email);
      this.statusMessage = res.message;
      this.statusIsError = !res.ok;
      this.renderDom();
    });

    this.overlayEl?.querySelector('#btn-switch-local')?.addEventListener('click', () => {
      this.screenMode = 'local_preview';
      this.renderDom();
    });
  }

  private bindCharacterSelectEvents(): void {
    this.overlayEl?.querySelectorAll<HTMLElement>('[data-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedWeapon = btn.dataset.wpn as WeaponLineId;
        this.overlayEl?.querySelectorAll('[data-wpn]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlayEl?.querySelector('#btn-toggle-chpwd')?.addEventListener('click', () => {
      this.showChangePassword = !this.showChangePassword;
      this.renderDom();
    });

    this.overlayEl?.querySelector('#btn-save-pwd')?.addEventListener('click', async () => {
      const newPwd = this.overlayEl?.querySelector<HTMLInputElement>('#input-new-pwd')?.value ?? '';
      const res = await authService.changePassword(newPwd);
      this.statusMessage = res.message;
      this.statusIsError = !res.ok;
      if (res.ok) this.showChangePassword = false;
      this.renderDom();
    });

    this.overlayEl?.querySelector('#btn-logout')?.addEventListener('click', async () => {
      await authService.signOut();
      playerSession.clearSession();
      this.characters = [];
      this.screenMode = 'auth';
      this.statusMessage = 'Đã đăng xuất tài khoản.';
      this.statusIsError = false;
      this.renderDom();
    });

    this.overlayEl?.querySelectorAll<HTMLElement>('[data-play-char]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const charId = btn.dataset.playChar ?? '';
        try {
          soundManager.unlock();
          const dto = await authService.loadCharacter(charId);
          playerSession.hydrateFromCloud(authService.getCurrentEmail() ?? '', dto);
          this.cleanupDom();
          this.scene.start('WorldMapScene', { mapId: dto.currentMapId });
        } catch (err) {
          this.statusMessage = (err as Error).message;
          this.statusIsError = true;
          this.renderDom();
        }
      });
    });

    this.overlayEl?.querySelector('#btn-create-char')?.addEventListener('click', async () => {
      const name = this.overlayEl?.querySelector<HTMLInputElement>('#new-char-name')?.value ?? '';
      try {
        soundManager.unlock();
        const created = await authService.createCharacter(name, this.selectedWeapon);
        playerSession.hydrateFromCloud(authService.getCurrentEmail() ?? '', created);
        this.cleanupDom();
        this.scene.start('WorldMapScene', { mapId: created.currentMapId });
      } catch (err) {
        this.statusMessage = (err as Error).message;
        this.statusIsError = true;
        this.renderDom();
      }
    });
  }

  private bindLocalPreviewEvents(): void {
    const levelInput = this.overlayEl?.querySelector<HTMLInputElement>('#input-start-level');
    const realmLine = this.overlayEl?.querySelector<HTMLElement>('#realm-preview-line');
    const updateRealmPreview = () => {
      if (!levelInput || !realmLine) return;
      const lv = clampLevel(Number(levelInput.value || 1));
      const info = getRealmByLevel(lv);
      realmLine.textContent = `Cảnh giới: ${info.realmName} · ${info.subRealmName} (${info.world} Giới)`;
    };
    updateRealmPreview();
    levelInput?.addEventListener('input', updateRealmPreview);

    this.overlayEl?.querySelectorAll<HTMLElement>('[data-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedWeapon = btn.dataset.wpn as WeaponLineId;
        this.overlayEl?.querySelectorAll('[data-wpn]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlayEl?.querySelector('#btn-back-auth')?.addEventListener('click', () => {
      this.screenMode = 'auth';
      this.renderDom();
    });

    this.overlayEl?.querySelector('#btn-enter-game')?.addEventListener('click', () => {
      soundManager.unlock();
      const nameInput = this.overlayEl?.querySelector<HTMLInputElement>('#input-player-name');
      const playerName = (nameInput?.value ?? '').trim() || 'Đạo Hữu Vô Danh';
      const level = clampLevel(Number(levelInput?.value || 1));
      playerSession.initNew({
        name: playerName,
        level,
        weaponLine: this.selectedWeapon,
        startMapId: 'thien_cung',
      });
      this.cleanupDom();
      this.scene.start('WorldMapScene', { mapId: 'thien_cung' });
    });
  }

  private cleanupDom(): void {
    this.overlayEl?.remove();
    this.overlayEl = null;
  }

  shutdown(): void {
    this.cleanupDom();
  }
}
