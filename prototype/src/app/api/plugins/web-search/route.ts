import { NextResponse } from 'next/server';
import { parseWebSearchResults } from '@/lib/web-search';

export async function POST(request: Request) {
  let body: { query?: string; maxResults?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const query = body.query?.trim() ?? '';
  if (query.length < 1 || query.length > 500) {
    return NextResponse.json(
      { error: 'query must contain 1-500 characters' },
      { status: 400 },
    );
  }
  const maxResults =
    typeof body.maxResults === 'number' && Number.isFinite(body.maxResults)
      ? Math.max(1, Math.min(10, Math.floor(body.maxResults)))
      : 5;
  const endpoint =
    process.env.UW_WEB_SEARCH_ENDPOINT?.trim() ||
    'https://www.bing.com/search';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const target = new URL(endpoint);
    target.searchParams.set('q', query);
    target.searchParams.set('count', String(maxResults));
    const response = await fetch(target, {
      method: 'GET',
      headers: {
        Accept: 'text/html',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: `Search provider returned ${response.status}` },
        { status: 502 },
      );
    }
    const html = await response.text();
    const results = parseWebSearchResults(html, maxResults);
    return NextResponse.json({
      query,
      provider: target.hostname.includes('bing.com')
        ? 'bing-html'
        : target.hostname.includes('duckduckgo.com')
          ? 'duckduckgo-html'
          : 'custom-html',
      results,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Search provider timed out after 15 seconds'
            : error instanceof Error
              ? error.message
              : String(error),
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
