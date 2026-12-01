import { NextRequest, NextResponse } from 'next/server';
import {
  AUTH_TOKEN_COOKIE,
  authCookieOptions,
  fetchBizyairUser,
  getServerAuthToken,
} from '@/lib/auth-session';

export async function GET(request: NextRequest) {
  const token = await getServerAuthToken();
  const wantsProfile =
    request.nextUrl.searchParams.get('profile') === '1' &&
    Boolean(token) &&
    !token?.startsWith('uw-e2e-');
  let user = null;
  if (token && wantsProfile) {
    try {
      user = await fetchBizyairUser(token);
    } catch {
      user = null;
    }
  }
  return NextResponse.json(
    {
      authenticated: Boolean(token),
      user,
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const token =
    body && typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) {
    return NextResponse.json(
      { authenticated: false, message: 'Missing BizyAir token.' },
      { status: 400 },
    );
  }

  try {
    const user = await fetchBizyairUser(token);
    const response = NextResponse.json({
      authenticated: true,
      user,
    });
    response.cookies.set(
      AUTH_TOKEN_COOKIE,
      token,
      authCookieOptions(request.url),
    );
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        authenticated: false,
        message:
          error instanceof Error ? error.message : 'BizyAir login failed.',
      },
      { status: 401 },
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(AUTH_TOKEN_COOKIE, '', {
    ...authCookieOptions(),
    maxAge: 0,
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
