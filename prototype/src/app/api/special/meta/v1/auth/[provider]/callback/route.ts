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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (provider === 'siliconflow' || provider === 'siliconcloud') {
    return NextResponse.json(
      {
        code: 501,
        message:
          'SiliconFlow OAuth callback needs partner credentials and is not enabled in this project yet.',
      },
      { status: 501 },
    );
  }

  const target = new URL(
    `/v1/auth/${encodeURIComponent(provider)}/callback`,
    bizyairOrigins.meta,
  );
  for (const [key, value] of request.nextUrl.searchParams) {
    target.searchParams.append(key, value);
  }
  if (!target.searchParams.has('redirect_uri')) {
    target.searchParams.set('redirect_uri', request.nextUrl.origin);
  }

  const upstream = await fetch(target, {
    headers: {
      accept: 'application/json',
      Cookie: request.headers.get('cookie') || '',
      'User-Agent': 'Unlimited-Works',
      lang: 'zh',
    },
    redirect: 'manual',
    cache: 'no-store',
  });
  const body = await upstream.text();
  const response = new NextResponse(body || '{}', {
    status: upstream.status,
    headers: {
      'content-type':
        upstream.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store',
    },
  });
  appendSetCookies(response, upstream);
  return response;
}
