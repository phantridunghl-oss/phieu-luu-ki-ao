// ==========================================================
// PHIÊU LƯU KÌ ẢO — Web Audio Pentatonic Music & SFX Synthesizer
// Tạo giai điệu ngũ cung tiên hiệp riêng cho từng khu vực
// (chạy offline trên PWA, tuân thủ chính sách auto-play iOS/Android).
// ==========================================================

interface BgmProfile {
  scaleHz: number[];
  tempoMs: number;
  waveform: OscillatorType;
  volume: number;
}

const BGM_PROFILES: Record<string, BgmProfile> = {
  bgm_thien_cung: { scaleHz: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], tempoMs: 700, waveform: 'sine', volume: 0.045 },
  bgm_hoa_qua_son: { scaleHz: [293.66, 329.63, 392.0, 440.0, 523.25, 587.33], tempoMs: 550, waveform: 'triangle', volume: 0.04 },
  bgm_hoa_diem_son: { scaleHz: [220.0, 246.94, 293.66, 329.63, 392.0, 440.0], tempoMs: 420, waveform: 'sawtooth', volume: 0.025 },
  bgm_hac_phong_son: { scaleHz: [196.0, 220.0, 261.63, 293.66, 329.63, 392.0], tempoMs: 620, waveform: 'triangle', volume: 0.04 },
  bgm_luu_sa_ha: { scaleHz: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88], tempoMs: 580, waveform: 'sine', volume: 0.045 },
  bgm_dong_hai: { scaleHz: [220.0, 261.63, 329.63, 392.0, 440.0, 523.25], tempoMs: 650, waveform: 'sine', volume: 0.045 },
  bgm_kim_si_linh: { scaleHz: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25], tempoMs: 480, waveform: 'triangle', volume: 0.04 },
  bgm_boss_hac_phong: { scaleHz: [146.83, 174.61, 196.0, 220.0, 261.63], tempoMs: 320, waveform: 'sawtooth', volume: 0.03 },
  bgm_boss_kim_si: { scaleHz: [196.0, 233.08, 261.63, 311.13, 392.0], tempoMs: 300, waveform: 'square', volume: 0.024 },
  bgm_boss_long_vuong: { scaleHz: [164.81, 196.0, 246.94, 293.66, 329.63], tempoMs: 340, waveform: 'triangle', volume: 0.04 },
  bgm_thuy_nguyet_dong: { scaleHz: [261.63, 311.13, 349.23, 392.0, 466.16], tempoMs: 560, waveform: 'sine', volume: 0.042 },
  bgm_tru_tien_kiem_vuc: { scaleHz: [196.0, 220.0, 293.66, 329.63, 392.0], tempoMs: 440, waveform: 'sawtooth', volume: 0.025 },
  bgm_cuu_thien_loi_vuc: { scaleHz: [220.0, 261.63, 311.13, 392.0, 440.0], tempoMs: 390, waveform: 'triangle', volume: 0.038 },
  bgm_chan_tien_dao_vien: { scaleHz: [293.66, 329.63, 392.0, 440.0, 587.33], tempoMs: 620, waveform: 'sine', volume: 0.045 },
  bgm_thai_at_tinh_hai: { scaleHz: [246.94, 293.66, 369.99, 440.0, 587.33], tempoMs: 540, waveform: 'sine', volume: 0.042 },
  bgm_hon_don_dao_dinh: { scaleHz: [164.81, 196.0, 220.0, 293.66, 329.63], tempoMs: 360, waveform: 'triangle', volume: 0.04 },
};

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;
  private currentKey: string | null = null;
  private timerId: number | null = null;
  private step = 0;

  constructor() {
    try {
      const saved = window.localStorage.getItem('plka_sound_muted');
      this.muted = saved === 'true';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem('plka_sound_muted', String(this.muted));
    } catch {
      // ignore
    }
    if (this.muted) {
      this.stopLoop();
    } else if (this.currentKey) {
      const k = this.currentKey;
      this.currentKey = null;
      this.playBgm(k);
    }
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playBgm(bgmKey: string): void {
    if (this.currentKey === bgmKey && this.timerId !== null) return;
    this.currentKey = bgmKey;
    this.stopLoop();
    if (this.muted) return;

    const profile = BGM_PROFILES[bgmKey] ?? BGM_PROFILES.bgm_thien_cung;
    const pattern = [0, 2, 4, 3, 2, 5, 4, 1];
    this.step = 0;

    this.timerId = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const idx = pattern[this.step % pattern.length];
      const freq = profile.scaleHz[idx % profile.scaleHz.length];
      this.playTone(freq, profile.tempoMs / 1000 * 0.9, profile.waveform, profile.volume);
      this.step++;
    }, profile.tempoMs);
  }

  public playPortalChime(): void {
    this.unlock();
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      window.setTimeout(() => {
        this.playTone(freq, 0.22, 'sine', 0.06);
      }, idx * 75);
    });
  }

  public setBackgroundPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused) {
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private playTone(freq: number, durationSec: number, type: OscillatorType, volume: number): void {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // ignore audio context errors
    }
  }

  private stopLoop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

export const soundManager = new SoundManager();
