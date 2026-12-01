import { NextRequest, NextResponse } from 'next/server';
import { bizyairOrigins } from '@/lib/bizyair-server-config';

function appendSetCookies(response: NextResponse, upstream: Response) {
  const getSetCookie = (
    upstream.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  for (const cookie of getSetCookie?.call(upstream.headers) ?? []) {
    response.headers.append('set-cookie', cookie);
  }
}

export async function GET(request: NextRequest) {
  const provider = request.nextUrl.searchParams.get('provider')?.trim();
  if (!provider) {
    return NextResponse.json(
      { code: 400, message: 'Missing OAuth provider.' },
      { status: 400 },
    );
  }

  const target = new URL(
    `/v1/auth/${encodeURIComponent(provider)}`,
    bizyairOrigins.meta,
  );
  for (const [key, value] of request.nextUrl.searchParams) {
    if (key !== 'provider') target.searchParams.append(key, value);
  }

  const upstream = await fetch(target, {
    headers: {
      accept: 'application/json',
      Cookie: request.headers.get('cookie') || '',
      'User-Agent': 'Unlimited-Works',
    },
    redirect: 'manual',
    cache: 'no-store',
  });

  if (upstream.status >= 300 && upstream.status < 400) {
    const location = upstream.headers.get('location');
    if (location) {
      const response = NextResponse.redirect(location);
      appendSetCookies(response, upstream);
      return response;
    }
  }

  const body = await upstream.text();
  const href = body.match(/<a[^>]*href=["']([^"']*)["'][^>]*>/i)?.[1];
  if (href) {
    const response = NextResponse.redirect(
      href
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
    );
    appendSetCookies(response, upstream);
    return response;
  }

  const response = new NextResponse(body, {
    status: upstream.status,
    headers: {
      'content-type':
        upstream.headers.get('content-type') || 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
  appendSetCookies(response, upstream);
  return response;
}
