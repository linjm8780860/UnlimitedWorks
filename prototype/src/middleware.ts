import { NextRequest, NextResponse } from 'next/server';
import {
  isPublicBizyairApiPath,
  resolveBizyairProxyTarget,
} from '@/lib/bizyair-server-config';
import { AUTH_TOKEN_COOKIE } from '@/lib/auth-session';
import { getBizyairRecaptchaSiteKey } from '@/lib/bizyair-recaptcha';

const FORWARD_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'pragma',
  'sec-fetch-dest',
  'sec-fetch-mode',
  'sec-fetch-site',
  'user-agent',
  'x-recaptcha-token',
] as const;

const SKIP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'transfer-encoding',
]);

function isPublicPage(pathname: string) {
  return (
    pathname === '/login' ||
    pathname.startsWith('/auth/') ||
    pathname === '/api/auth/session' ||
    pathname.startsWith('/api/special/')
  );
}

function safeNextPath(pathname: string, search: string) {
  const next = `${pathname}${search}`;
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

function copySetCookieHeaders(source: Headers, target: Headers) {
  const getSetCookie = (
    source as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  const values = getSetCookie ? getSetCookie.call(source) : [];
  if (values.length > 0) {
    for (const value of values) target.append('set-cookie', value);
    return;
  }
  const combined = source.get('set-cookie');
  if (combined) target.set('set-cookie', combined);
}

async function proxyBizyairApi(request: NextRequest, target: string) {
  const token = request.cookies.get(AUTH_TOKEN_COOKIE)?.value;
  if (!token && !isPublicBizyairApiPath(request.nextUrl.pathname)) {
    return NextResponse.json(
      {
        code: 401,
        status: false,
        message: '请先登录 BizyAir。',
      },
      { status: 401 },
    );
  }

  if (
    request.nextUrl.pathname === '/api/meta/v1/auth/email' &&
    getBizyairRecaptchaSiteKey() &&
    !request.headers.get('x-recaptcha-token')
  ) {
    return NextResponse.json(
      {
        code: 403,
        status: false,
        message: '请先完成人机验证。',
      },
      { status: 403 },
    );
  }

  const upstreamHeaders = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) upstreamHeaders.set(name, value);
  }
  upstreamHeaders.set(
    'x-bizyair-client-version',
    process.env.UW_BIZYAIR_CLIENT_VERSION || '1.0.0',
  );
  upstreamHeaders.set('X-Client-Type', 'website');
  upstreamHeaders.set(
    'lang',
    request.headers.get('x-uw-locale') === 'en' ? 'en' : 'zh',
  );
  if (token) upstreamHeaders.set('authorization', `Bearer ${token}`);

  const method = request.method.toUpperCase();
  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers: upstreamHeaders,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  };
  if (method !== 'GET' && method !== 'HEAD' && request.body) {
    init.body = request.body;
    init.duplex = 'half';
  }

  try {
    const upstream = await fetch(`${target}${request.nextUrl.search}`, init);
    const responseHeaders = new Headers();
    upstream.headers.forEach((value, name) => {
      if (!SKIP_RESPONSE_HEADERS.has(name.toLowerCase())) {
        responseHeaders.set(name, value);
      }
    });
    copySetCookieHeaders(upstream.headers, responseHeaders);
    responseHeaders.set('cache-control', 'no-store');

    return new NextResponse(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    return NextResponse.json(
      {
        code: 502,
        status: false,
        message:
          error instanceof Error ? error.message : 'BizyAir proxy failed',
      },
      { status: 502 },
    );
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const target = resolveBizyairProxyTarget(pathname);
  if (target) return proxyBizyairApi(request, target);

  const token = request.cookies.get(AUTH_TOKEN_COOKIE)?.value;
  if (isPublicPage(pathname)) return NextResponse.next();
  if (token) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      {
        code: 401,
        status: false,
        message: '请先登录 BizyAir。',
      },
      { status: 401 },
    );
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = '';
  loginUrl.searchParams.set('next', safeNextPath(pathname, search));
  return NextResponse.rewrite(loginUrl);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)',
  ],
};
