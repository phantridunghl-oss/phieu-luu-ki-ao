import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin } from '../database/supabaseAdmin';

export interface AuthenticatedUser {
  userId: string;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export async function verifyBearerToken(token: string | undefined): Promise<AuthenticatedUser | null> {
  if (!token) return null;
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    return {
      userId: data.user.id,
      email: data.user.email ?? '',
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Thiếu token xác thực (Authorization: Bearer).' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const user = await verifyBearerToken(token);
  if (!user) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }

  req.authUser = user;
  next();
}
