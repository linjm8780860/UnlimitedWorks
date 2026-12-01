import { NextResponse } from 'next/server';
import {
  normalizeProviderModelCatalog,
  resolveProviderCatalogTarget,
  type ProviderCatalogHint,
} from '@/lib/model-catalog-protocol';

type RequestBody = {
  baseUrl?: string;
  apiKey?: string;
  providerHint?: ProviderCatalogHint;
};

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.baseUrl?.trim()) {
    return NextResponse.json(
      { error: 'baseUrl is required' },
      { status: 400 },
    );
  }
  const target = resolveProviderCatalogTarget({
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    providerHint: body.providerHint,
  });
  try {
    const parsed = new URL(target.endpoint);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Unsupported protocol');
    }
  } catch {
    return NextResponse.json(
      { error: 'baseUrl must be a valid HTTP(S) URL' },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const upstream = await fetch(target.endpoint, {
      method: 'GET',
      headers:
        Object.keys(target.headers).length > 0
          ? target.headers
          : undefined,
      signal: controller.signal,
      cache: 'no-store',
    });
    const payload = (await upstream.json()) as unknown;
    if (!upstream.ok) {
      const message =
        payload &&
        typeof payload === 'object' &&
        (payload as { error?: { message?: string } | string }).error
          ? typeof (payload as { error?: { message?: string } | string }).error ===
            'string'
            ? (payload as { error: string }).error
            : (payload as { error: { message?: string } }).error.message
          : `Upstream returned ${upstream.status}`;
      return NextResponse.json(
        { error: message || `Upstream returned ${upstream.status}` },
        { status: upstream.status },
      );
    }
    const models = normalizeProviderModelCatalog(
      payload,
      target.provider,
    );
    return NextResponse.json({
      endpoint: target.endpoint.replace(
        /([?&]key=)[^&]+/i,
        '$1***',
      ),
      provider: target.provider,
      models,
    });
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Model catalog request timed out'
        : error instanceof Error
          ? error.message
          : 'Model catalog request failed';
    return NextResponse.json({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
