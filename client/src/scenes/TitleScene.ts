import Phaser from 'phaser';
import { clampLevel, getRealmByLevel, type WeaponLineId } from '@plka/shared';
import { playerSession } from '../systems/PlayerSessionState';
import { soundManager } from '../systems/SoundManager';

export class TitleScene extends Phaser.Scene {
  private overlayEl: HTMLDivElement | null = null;
  private selectedWeapon: WeaponLineId = 'nhu_y_kim_co_bong';
  private serverOnline = false;

  constructor() {
    super('TitleScene');
  }

  create(): void {
    const { width, height } = this.scale;
    const bg = this.add.image(width / 2, height / 2, 'bg_thien_cung').setAlpha(0.7);
    const scaleX = width / bg.width;
    const scaleY = height / bg.height;
    bg.setScale(Math.max(scaleX, scaleY));

    this.add.particles(0, 0, 'spirit_particle', {
      x: { min: 0, max: width },
      y: { min: height, max: height + 20 },
      speedY: { min: -55, max: -25 },
      scale: { start: 0.7, end: 0 },
      alpha: { start: 0.8, end: 0 },
      lifespan: 4200,
      frequency: 120,
    });

    this.mountTitleDom();
    this.probeServer();
  }

  private async probeServer(): Promise<void> {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:2567';
    try {
      const res = await fetch(`${apiUrl}/health`, { method: 'GET' });
      this.serverOnline = res.ok;
    } catch {
      this.serverOnline = false;
    }
    const pill = this.overlayEl?.querySelector('#server-status-text');
    const dot = this.overlayEl?.querySelector('#server-status-dot');
    if (pill && dot) {
      dot.className = `dot ${this.serverOnline ? 'online' : 'offline'}`;
      pill.textContent = this.serverOnline
        ? 'Máy chủ Thiên Cung: Trực tuyến (Colyseus)'
        : 'Máy chủ: Chế độ xem trước cục bộ (Local Preview)';
    }
  }

  private mountTitleDom(): void {
    const uiRoot = document.getElementById('ui-overlay');
    if (!uiRoot) return;

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'title-overlay pointer-auto';
    this.overlayEl.innerHTML = `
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
            <button type="button" class="weapon-chip active" data-wpn="nhu_y_kim_co_bong">Như Ý<br/>Kim Cô Bổng</button>
            <button type="button" class="weapon-chip" data-wpn="no_lien_chau">Nỏ Liên Châu<br/>(Linh Tiễn)</button>
            <button type="button" class="weapon-chip" data-wpn="tru_tien_tu_kiem">Tru Tiên<br/>Tứ Kiếm</button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="input-start-level">Cấp độ khởi đầu thử nghiệm (1 – 9.999)</label>
          <input id="input-start-level" class="form-input" type="number" min="1" max="9999" value="1" />
          <div id="realm-preview-line" style="font-size:12px;color:var(--jade);margin-top:4px;"></div>
        </div>

        <button id="btn-enter-game" class="btn-primary">BƯỚC VÀO THIÊN CUNG</button>

        <div class="server-pill">
          <span><span id="server-status-dot" class="dot offline"></span><span id="server-status-text">Đang kiểm tra kết nối máy chủ...</span></span>
        </div>
      </div>
    `;

    uiRoot.appendChild(this.overlayEl);

    const levelInput = this.overlayEl.querySelector<HTMLInputElement>('#input-start-level')!;
    const realmLine = this.overlayEl.querySelector<HTMLElement>('#realm-preview-line')!;
    const updateRealmPreview = () => {
      const lv = clampLevel(Number(levelInput.value || 1));
      const info = getRealmByLevel(lv);
      realmLine.textContent = `Cảnh giới: ${info.realmName} · ${info.subRealmName} (${info.world} Giới)`;
    };
    updateRealmPreview();
    levelInput.addEventListener('input', updateRealmPreview);

    this.overlayEl.querySelectorAll<HTMLElement>('[data-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedWeapon = btn.dataset.wpn as WeaponLineId;
        this.overlayEl?.querySelectorAll('[data-wpn]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlayEl.querySelector('#btn-enter-game')?.addEventListener('click', () => {
      soundManager.unlock();
      const nameInput = this.overlayEl?.querySelector<HTMLInputElement>('#input-player-name');
      const playerName = (nameInput?.value ?? '').trim() || 'Đạo Hữu Vô Danh';
      const level = clampLevel(Number(levelInput.value || 1));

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
