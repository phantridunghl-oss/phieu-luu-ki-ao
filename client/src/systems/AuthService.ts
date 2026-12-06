// ==========================================================
// PHIÊU LƯU KÌ ẢO — Supabase Auth & Character Cloud API Client
// Hỗ trợ đủ 7 chức năng: Đăng ký, Đăng nhập, Xác minh email,
// Quên mật khẩu, Đổi mật khẩu, Đăng xuất, Khôi phục phiên.
// ==========================================================

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { EquipmentSetMap, StaffStance, SwordId, WeaponLineId } from '@plka/shared';

export interface CloudCharacterDTO {
  id: string;
  userId: string;
  name: string;
  level: number;
  exp: string;
  realmIndex: number;
  subRealmIndex: number;
  baseAtk: string;
  maxHp: string;
  currentHp: string;
  weaponLine: WeaponLineId;
  stance: StaffStance;
  activeSword: SwordId;
  currentMapId: string;
  posX: number;
  posY: number;
  gold: string;
  materials: Record<string, number>;
  equipment: EquipmentSetMap;
  bossRunsUsedToday: number;
  bossDefeats: Record<string, number>;
  visitedMaps: string[];
  updatedAt: string;
}

function isConfigured(val: string | undefined): boolean {
  if (!val) return false;
  const t = val.trim();
  return t.length > 0 && !t.includes('YOUR_PROJECT_ID') && !t.includes('YOUR_SUPABASE');
}

class AuthService {
  private client: SupabaseClient | null = null;
  private session: Session | null = null;
  private readonly apiBase: string;

  constructor() {
    this.apiBase = import.meta.env.VITE_API_URL || 'http://localhost:2567';
    const url = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (isConfigured(url) && isConfigured(anonKey)) {
      this.client = createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    }
  }

  public isCloudConfigured(): boolean {
    return this.client !== null;
  }

  public getCurrentEmail(): string | null {
    return this.session?.user?.email ?? null;
  }

  public getAccessToken(): string | null {
    return this.session?.access_token ?? null;
  }

  public async restoreSession(): Promise<{ authenticated: boolean; email: string | null }> {
    if (!this.client) return { authenticated: false, email: null };
    try {
      const { data } = await this.client.auth.getSession();
      this.session = data.session ?? null;
      return {
        authenticated: Boolean(this.session),
        email: this.session?.user?.email ?? null,
      };
    } catch {
      return { authenticated: false, email: null };
    }
  }

  public async signUp(email: string, password: string): Promise<{ ok: boolean; message: string }> {
    if (!this.client) {
      return { ok: false, message: 'Chưa cấu hình VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY trong .env.' };
    }
    const { data, error } = await this.client.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) return { ok: false, message: error.message };
    if (data.session) {
      this.session = data.session;
      return { ok: true, message: 'Đăng ký thành công và đã tự động đăng nhập!' };
    }
    return {
      ok: true,
      message: 'Đăng ký thành công! Vui lòng mở hộp thư để xác minh email trước khi đăng nhập.',
    };
  }

  public async signIn(email: string, password: string): Promise<{ ok: boolean; message: string }> {
    if (!this.client) {
      return { ok: false, message: 'Chưa cấu hình Supabase Auth trong .env.' };
    }
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { ok: false, message: error.message };
    this.session = data.session;
    return { ok: true, message: 'Đăng nhập thành công!' };
  }

  public async resendVerification(email: string): Promise<{ ok: boolean; message: string }> {
    if (!this.client) return { ok: false, message: 'Chưa cấu hình Supabase Auth.' };
    const { error } = await this.client.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Đã gửi lại email xác minh. Vui lòng kiểm tra hộp thư!' };
  }

  public async sendPasswordReset(email: string): Promise<{ ok: boolean; message: string }> {
    if (!this.client) return { ok: false, message: 'Chưa cấu hình Supabase Auth.' };
    const { error } = await this.client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Đã gửi liên kết đặt lại mật khẩu về email của bạn!' };
  }

  public async changePassword(newPassword: string): Promise<{ ok: boolean; message: string }> {
    if (!this.client || !this.session) {
      return { ok: false, message: 'Bạn cần đăng nhập tài khoản đám mây để đổi mật khẩu.' };
    }
    const { error } = await this.client.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Đổi mật khẩu thành công!' };
  }

  public async signOut(): Promise<void> {
    if (this.client) {
      await this.client.auth.signOut().catch(() => {});
    }
    this.session = null;
  }

  private authHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.session?.access_token ?? ''}`,
    };
  }

  public async listCharacters(): Promise<{ characters: CloudCharacterDTO[]; maxCharacters: number }> {
    const res = await fetch(`${this.apiBase}/api/characters`, { headers: this.authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không tải được danh sách nhân vật.');
    return data;
  }

  public async createCharacter(name: string, weaponLine: WeaponLineId): Promise<CloudCharacterDTO> {
    const res = await fetch(`${this.apiBase}/api/characters`, {
      method: 'POST',
      headers: this.authHeaders(),
      body: JSON.stringify({ name, weaponLine }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không tạo được nhân vật.');
    return data.character;
  }

  public async loadCharacter(characterId: string): Promise<CloudCharacterDTO> {
    const res = await fetch(`${this.apiBase}/api/characters/${characterId}`, {
      headers: this.authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không tải được dữ liệu nhân vật.');
    return data.character;
  }

  public async saveCharacter(
    characterId: string,
    payload: Record<string, unknown>
  ): Promise<CloudCharacterDTO> {
    const res = await fetch(`${this.apiBase}/api/characters/${characterId}/save`, {
      method: 'POST',
      headers: this.authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Lưu đám mây thất bại.');
    return data.character;
  }
}

export const authService = new AuthService();
