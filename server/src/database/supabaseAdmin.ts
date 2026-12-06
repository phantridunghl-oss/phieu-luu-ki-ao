// ==========================================================
// PHIÊU LƯU KÌ ẢO — Supabase Service Role Client (Server Only)
// Tuyệt đối không đưa SUPABASE_SERVICE_ROLE_KEY xuống client.
// ==========================================================

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdmin: SupabaseClient | null = null;

function isConfiguredValue(val: string | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.includes('YOUR_PROJECT_ID') || trimmed.includes('YOUR_SUPABASE')) return false;
  return true;
}

export function isSupabaseCloudEnabled(): boolean {
  return (
    isConfiguredValue(process.env.SUPABASE_URL) &&
    isConfiguredValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseCloudEnabled()) return null;
  if (!cachedAdmin) {
    cachedAdmin = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }
  return cachedAdmin;
}
