// ==========================================================
// PHIÊU LƯU KÌ ẢO — Mobile Performance, Quality & PWA Manager
// Tự động tinh chỉnh hiệu năng cho Android/iOS, theo dõi FPS,
// khóa màn hình ngang, cài đặt PWA & tạm dừng khi ẩn tab.
// ==========================================================

export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface QualityProfile {
  quality: GraphicsQuality;
  label: string;
  particleFrequencyMs: number;
  maxFloatingTexts: number;
  hudSyncIntervalMs: number;
  netMoveIntervalMs: number;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  high: {
    quality: 'high',
    label: 'Cao (60 FPS)',
    particleFrequencyMs: 180,
    maxFloatingTexts: 24,
    hudSyncIntervalMs: 90,
    netMoveIntervalMs: 66,
  },
  medium: {
    quality: 'medium',
    label: 'Trung bình (Cân bằng)',
    particleFrequencyMs: 380,
    maxFloatingTexts: 12,
    hudSyncIntervalMs: 150,
    netMoveIntervalMs: 90,
  },
  low: {
    quality: 'low',
    label: 'Tiết kiệm pin',
    particleFrequencyMs: 0,
    maxFloatingTexts: 6,
    hudSyncIntervalMs: 240,
    netMoveIntervalMs: 120,
  },
};

const STORAGE_QUALITY_KEY = 'plka_gfx_quality';
const STORAGE_FPS_KEY = 'plka_show_fps';

/**
 * Đề xuất mức đồ họa phù hợp dựa trên cảm ứng, số nhân CPU và RAM thiết bị.
 */
export function detectRecommendedQuality(env: {
  isTouch: boolean;
  cores?: number;
  memoryGb?: number;
}): GraphicsQuality {
  if (!env.isTouch) return 'high';
  const cores = typeof env.cores === 'number' && env.cores > 0 ? env.cores : 6;
  const mem = typeof env.memoryGb === 'number' && env.memoryGb > 0 ? env.memoryGb : 6;
  if (cores <= 2 || mem <= 2) return 'low';
  if (cores <= 4 || mem <= 4) return 'medium';
  return 'high';
}

export function getQualityProfile(q: GraphicsQuality): QualityProfile {
  return QUALITY_PROFILES[q] ?? QUALITY_PROFILES.high;
}

/**
 * Tính FPS trung bình từ mảng delta thời gian (ms), kẹp trong 0..120.
 */
export function computeAverageFps(frameDeltasMs: number[]): number {
  if (!Array.isArray(frameDeltasMs) || frameDeltasMs.length === 0) return 0;
  let sum = 0;
  let count = 0;
  for (const d of frameDeltasMs) {
    if (Number.isFinite(d) && d > 0) {
      sum += d;
      count += 1;
    }
  }
  if (count === 0 || sum <= 0) return 0;
  const fps = Math.round((1000 * count) / sum);
  return Math.max(0, Math.min(120, fps));
}

export class MobilePerfManager {
  private quality: GraphicsQuality = 'high';
  private showPerfOverlay = false;
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private frameDeltas: number[] = [];
  private listenersReady = false;
  private backgroundHooks = new Set<{ onHide?: () => void; onShow?: () => void }>();

  constructor() {
    this.loadPreferences();
  }

  private loadPreferences(): void {
    if (typeof window === 'undefined') return;
    try {
      const savedQ = window.localStorage.getItem(STORAGE_QUALITY_KEY);
      if (savedQ === 'high' || savedQ === 'medium' || savedQ === 'low') {
        this.quality = savedQ;
      } else {
        const nav = window.navigator as Navigator & { deviceMemory?: number };
        const isTouch = 'ontouchstart' in window || (nav.maxTouchPoints ?? 0) > 0;
        this.quality = detectRecommendedQuality({
          isTouch,
          cores: nav.hardwareConcurrency,
          memoryGb: nav.deviceMemory,
        });
      }
      this.showPerfOverlay = window.localStorage.getItem(STORAGE_FPS_KEY) === 'true';
    } catch {
      this.quality = 'high';
      this.showPerfOverlay = false;
    }
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_QUALITY_KEY, q);
      } catch {
        // ignore storage restrictions
      }
    }
  }

  public getProfile(): QualityProfile {
    return getQualityProfile(this.quality);
  }

  public isShowPerfOverlay(): boolean {
    return this.showPerfOverlay;
  }

  public togglePerfOverlay(): boolean {
    this.showPerfOverlay = !this.showPerfOverlay;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_FPS_KEY, String(this.showPerfOverlay));
      } catch {
        // ignore
      }
    }
    return this.showPerfOverlay;
  }

  public recordFrameDelta(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    this.frameDeltas.push(Math.min(deltaMs, 250));
    if (this.frameDeltas.length > 30) {
      this.frameDeltas.shift();
    }
  }

  public getCurrentFps(): number {
    return computeAverageFps(this.frameDeltas);
  }

  public isStandalonePwa(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
      nav.standalone === true
    );
  }

  public isIosDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return /iPad|iPhone|iPod/i.test(window.navigator.userAgent);
  }

  public canPromptInstall(): boolean {
    return this.deferredInstallPrompt !== null;
  }

  public async promptPwaInstall(): Promise<{
    outcome: 'accepted' | 'dismissed' | 'ios_manual' | 'installed' | 'unavailable';
    message: string;
  }> {
    if (this.isStandalonePwa()) {
      return {
        outcome: 'installed',
        message: 'Game đã được cài đặt và đang chạy ở chế độ ứng dụng PWA.',
      };
    }

    if (this.deferredInstallPrompt) {
      try {
        await this.deferredInstallPrompt.prompt();
        const choice = await this.deferredInstallPrompt.userChoice;
        this.deferredInstallPrompt = null;
        return {
          outcome: choice.outcome,
          message:
            choice.outcome === 'accepted'
              ? 'Đã thêm Phiêu Lưu Kì Ảo lên màn hình chính!'
              : 'Bạn có thể cài đặt ứng dụng bất cứ lúc nào trong phần Cài đặt.',
        };
      } catch {
        return {
          outcome: 'unavailable',
          message: 'Không thể mở hộp thoại cài đặt trên trình duyệt này.',
        };
      }
    }

    if (this.isIosDevice()) {
      return {
        outcome: 'ios_manual',
        message: 'Trên iOS Safari: bấm nút Chia sẻ (□↑) → chọn "Thêm vào MH chính".',
      };
    }

    return {
      outcome: 'unavailable',
      message: 'Mở menu trình duyệt (⋮) → chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".',
    };
  }

  public async requestFullscreenLandscape(): Promise<boolean> {
    if (typeof document === 'undefined') return false;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
        | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape').catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  public registerBackgroundHooks(hooks: { onHide?: () => void; onShow?: () => void }): () => void {
    this.backgroundHooks.add(hooks);
    return () => {
      this.backgroundHooks.delete(hooks);
    };
  }

  public initBrowserListeners(): void {
    if (this.listenersReady || typeof window === 'undefined') return;
    this.listenersReady = true;

    window.addEventListener('beforeinstallprompt', (e: Event) => {
      e.preventDefault();
      this.deferredInstallPrompt = e as BeforeInstallPromptEvent;
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          for (const h of this.backgroundHooks) h.onHide?.();
        } else {
          for (const h of this.backgroundHooks) h.onShow?.();
        }
      });
    }
  }
}

export const mobilePerf = new MobilePerfManager();
