// ==========================================================
// PHIÊU LƯU KÌ ẢO — Cloud Auto-Save Manager
// Tự động lưu tại các mốc quan trọng (thăng cấp, đột phá,
// nhặt đồ, Boss, lò rèn, chuyển map, đăng xuất) + định kỳ 60s.
// ==========================================================

import { authService } from './AuthService';
import { playerSession } from './PlayerSessionState';

export type SyncStatus = 'local' | 'saved' | 'saving' | 'error';

export class CloudSyncManager {
  private periodicTimer: number | null = null;
  private debounceTimer: number | null = null;
  private status: SyncStatus = 'local';
  private onStatusChange?: (status: SyncStatus) => void;

  public start(onStatusChange?: (status: SyncStatus) => void): void {
    this.onStatusChange = onStatusChange;
    const sess = playerSession.getOrInit();
    this.setStatus(sess.isCloudSession && sess.characterId ? 'saved' : 'local');

    if (this.periodicTimer !== null) window.clearInterval(this.periodicTimer);
    this.periodicTimer = window.setInterval(() => {
      this.flushNow('periodic_autosave');
    }, 60000);
  }

  public getStatus(): SyncStatus {
    return this.status;
  }

  private setStatus(s: SyncStatus): void {
    this.status = s;
    this.onStatusChange?.(s);
  }

  public requestSave(reason: string): void {
    const sess = playerSession.getOrInit();
    if (!sess.isCloudSession || !sess.characterId || !authService.getAccessToken()) {
      this.setStatus('local');
      return;
    }

    if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
    this.setStatus('saving');
    this.debounceTimer = window.setTimeout(() => {
      this.flushNow(reason);
    }, 900);
  }

  public async flushNow(reason: string): Promise<void> {
    const sess = playerSession.getOrInit();
    if (!sess.isCloudSession || !sess.characterId || !authService.getAccessToken()) {
      return;
    }
    this.setStatus('saving');
    try {
      await authService.saveCharacter(sess.characterId, {
        ...playerSession.toPersistencePayload(),
        reason,
      });
      this.setStatus('saved');
    } catch {
      this.setStatus('error');
    }
  }

  public stop(): void {
    if (this.periodicTimer !== null) {
      window.clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}

export const cloudSync = new CloudSyncManager();
