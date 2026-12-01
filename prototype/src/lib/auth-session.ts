import { cookies } from 'next/headers';
import { bizyairOrigins } from '@/lib/bizyair-server-config';

export const AUTH_TOKEN_COOKIE = 'auth_token';
export const AUTH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

export type BizyairUser = {
  id: string;
  nick_name?: string;
  email?: string;
  avatar?: string;
  auth?: 0 | 1 | 2;
  auth_type?: 0 | 1 | 2;
  level?: number;
  level_display_name?: string;
};

export function authCookieOptions(requestUrl?: string) {
  const secure =
    process.env.NODE_ENV === 'production' ||
    Boolean(requestUrl?.startsWith('https://'));
  const domain = process.env.UW_BIZYAIR_COOKIE_DOMAIN?.trim() || undefined;
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE,
    ...(domain ? { domain } : {}),
  };
}

export async function getServerAuthToken() {
  const cookieStore = await cookies();
  return cookieStore.get(AUTH_TOKEN_COOKIE)?.value || null;
}

export async function fetchBizyairUser(token: string): Promise<BizyairUser> {
  const response = await fetch(`${bizyairOrigins.meta}/v1/user/info`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Client-Type': 'website',
      'x-bizyair-client-version':
        process.env.UW_BIZYAIR_CLIENT_VERSION || '1.0.0',
      lang: 'zh',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => null);
  if (
    !response.ok ||
    !payload ||
    ![200, 20000, '200', '20000'].includes(payload.code)
  ) {
    throw new Error(
      payload?.message || `BizyAir session validation failed (${response.status})`,
    );
  }
  const data = payload.data;
  const user = data?.data && typeof data.data === 'object' ? data.data : data;
  if (!user || typeof user !== 'object' || !('id' in user)) {
    throw new Error('BizyAir user payload is invalid');
  }
  return user as BizyairUser;
}
