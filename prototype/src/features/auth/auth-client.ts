import {
  authResponseError,
  extractAuthToken,
  isSuccessfulAuthResponse,
  unwrapAuthPayload,
} from './auth-payload';
import type { BizyairUser } from '@/lib/auth-session';

async function readResponse(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

async function postEmailAuth(
  path: 'email' | 'token',
  body: { email: string; code?: string },
  recaptchaToken?: string | null,
) {
  const response = await fetch(`/api/meta/v1/auth/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(recaptchaToken ? { 'x-recaptcha-token': recaptchaToken } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await readResponse(response);
  if (
    !response.ok ||
    (payload && !isSuccessfulAuthResponse(payload))
  ) {
    throw new Error(
      authResponseError(payload, `BizyAir request failed (${response.status})`),
    );
  }
  const retryAfter = Number(response.headers.get('Retry-After'));
  return {
    payload,
    retryAfterSeconds:
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  };
}

export async function sendBizyairEmailCode(
  email: string,
  recaptchaToken?: string | null,
) {
  return postEmailAuth('email', { email }, recaptchaToken);
}

export async function loginBizyairWithEmailCode(
  email: string,
  code: string,
) {
  const { payload } = await postEmailAuth('token', { email, code });
  const token = extractAuthToken(unwrapAuthPayload(payload));
  if (!token) throw new Error('BizyAir login response did not include a token.');
  return token;
}

export async function establishBizyairSession(token: string) {
  const response = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const payload = (await readResponse(response)) as
    | { authenticated?: boolean; user?: BizyairUser | null; message?: string }
    | null;
  if (!response.ok || !payload?.authenticated) {
    throw new Error(payload?.message || 'Unable to establish BizyAir session.');
  }
  return payload.user ?? null;
}

export async function clearBizyairSession() {
  await fetch('/api/auth/session', {
    method: 'DELETE',
    credentials: 'include',
    cache: 'no-store',
  });
}
