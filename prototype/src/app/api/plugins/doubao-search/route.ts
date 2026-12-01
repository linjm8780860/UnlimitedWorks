import { NextResponse } from 'next/server';
import {
  buildDoubaoSearchRequest,
  normalizeDoubaoSearchResponse,
} from '@/lib/doubao-search';

type Body = {
  query?: string;
  result_count?: number;
  count?: number;
  type?: 'web' | 'image';
  searchType?: 'web' | 'image';
  edition?: 'global' | 'custom';
  time_range?: string;
  timeRange?: string;
  auth_level?: number;
  authLevel?: number;
  query_rewrite?: boolean;
  queryRewrite?: boolean;
  maxSnippetLength?: number;
  trafficTag?: string;
  primaryKey?: string;
  fallbackKey?: string;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const query = body.query?.trim() ?? '';
  if (query.length < 1 || query.length > 100) {
    return NextResponse.json(
      { error: 'query must contain 1-100 characters' },
      { status: 400 },
    );
  }
  const keys = [body.primaryKey, body.fallbackKey]
    .map((value) => value?.trim() ?? '')
    .filter(Boolean);
  if (keys.length === 0) {
    return NextResponse.json(
      { error: 'Configure a Doubao search API key first' },
      { status: 400 },
    );
  }
  const edition = body.edition === 'custom' ? 'custom' : 'global';
  const searchType =
    (body.type ?? body.searchType) === 'image' ? 'image' : 'web';
  const count =
    typeof body.result_count === 'number'
      ? body.result_count
      : typeof body.count === 'number'
        ? body.count
        : 5;
  const timeRange = body.time_range ?? body.timeRange;
  const authLevel = body.auth_level ?? body.authLevel;
  const queryRewrite = body.query_rewrite ?? body.queryRewrite;
  const endpoint =
    (edition === 'custom'
      ? process.env.UW_DOUBAO_SEARCH_CUSTOM_ENDPOINT
      : process.env.UW_DOUBAO_SEARCH_GLOBAL_ENDPOINT)?.trim() || undefined;
  let lastError: unknown;
  for (const apiKey of keys) {
    try {
      const upstream = buildDoubaoSearchRequest({
        apiKey,
        query,
        edition,
        searchType,
        count,
        timeRange,
        authLevel,
        queryRewrite,
        maxSnippetLength: body.maxSnippetLength,
        trafficTag: body.trafficTag,
        endpoint,
      });
      const response = await fetch(upstream.endpoint, {
        method: 'POST',
        headers: upstream.headers,
        body: JSON.stringify(upstream.body),
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      });
      const text = await response.text();
      let payload: unknown;
      try {
        payload = text ? JSON.parse(text) : {};
      } catch {
        throw new Error('Doubao search returned invalid JSON');
      }
      if (!response.ok) {
        const metadata = payload && typeof payload === 'object'
          ? (payload as Record<string, unknown>).ResponseMetadata
          : undefined;
        const error = metadata && typeof metadata === 'object'
          ? (metadata as Record<string, unknown>).Error
          : undefined;
        const message =
          error && typeof error === 'object'
            ? String((error as Record<string, unknown>).Message ?? '')
            : '';
        throw new Error(
          `Doubao search request failed (HTTP ${response.status}): ${
            message || text || 'unknown error'
          }`,
        );
      }
      const normalized = normalizeDoubaoSearchResponse(payload);
      return NextResponse.json({
        ...normalized,
        provider: edition === 'custom' ? 'doubao-custom' : 'doubao-global',
        edition,
        query,
      });
    } catch (error) {
      lastError = error;
    }
  }
  return NextResponse.json(
    {
      error:
        lastError instanceof Error
          ? lastError.message
          : String(lastError || 'Doubao search failed'),
    },
    { status: 502 },
  );
}
