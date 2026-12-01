import { readJsonResponse } from '../utils/http-json';
import { API_BASE_URL } from './catalog';
import { UserRole, UserStatus, Staff } from '@/types/user';
export interface IdentityUser { id: number; fullName: string; email: string; phone: string; role: UserRole; status: UserStatus }
export interface IdentityProfile extends IdentityUser {
  birthYear?: number | null;
  isVerified?: boolean;
  avatar: string; createdAt: string; gender: 'MALE' | 'FEMALE' | 'OTHER' | null; dateOfBirth: string | null;
  totalBookings: number; rewardPoints: number; identityCard: string | null; bio: string | null; experienceYears: number | null; rating: number | null;
  addressCount: number; defaultAddress: string | null; reviewCount: number; initialRating?: number | null; completionRate: number | null; satisfactionRate: number | null; staffStatus: Staff['status'] | null; isOnline: boolean;
}
export interface IdentitySession { accessToken: string; expiresAt: string; user: IdentityUser }
export interface EmailChallenge { challengeId: string; email: string; expiresAt: string; resendAt: string }
export interface EmailVerified { verificationToken: string; email: string; expiresAt: string }
export class IdentityRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export async function identityRequest<T>(path: string, body?: object, token?: string, method = body ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
  if (!API_BASE_URL) throw new Error('Chưa cấu hình địa chỉ backend.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  try {
    let response: Response;
    try { response = await fetch(`${API_BASE_URL}/api/v1/identity${path}`, {
      method, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }); } catch { throw new Error('Không thể kết nối hệ thống. Vui lòng thử lại.'); }
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new IdentityRequestError(error?.detail || 'Không thể xử lý yêu cầu. Vui lòng kiểm tra thông tin.', response.status);
    }
    return response.status === 204 ? undefined as T : await readJsonResponse<T>(response);
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('Kết nối quá lâu. Vui lòng thử lại.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
