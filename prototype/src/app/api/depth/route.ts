import { NextResponse } from 'next/server';
import { normalizeDepthEndpoint } from '@/lib/api';

type RequestBody = {
  endpoint?: string;
  apiKey?: string;
  model?: string;
  image?: string;
};

async function remoteImageToDataUrl(
  url: string,
  signal: AbortSignal,
): Promise<string | null> {
  if (url.startsWith('data:')) return url;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  } catch {
    return null;
  }
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  const mimeType = response.headers.get('content-type') || 'image/png';
  return `data:${mimeType};base64,${bytes.toString('base64')}`;
}

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const endpoint = normalizeDepthEndpoint(body.endpoint ?? '');
  const apiKey = body.apiKey?.trim();
  const model = body.model?.trim();
  const image = body.image?.trim();
  if (!endpoint || !apiKey || !model || !image) {
    return NextResponse.json(
      { error: 'endpoint, apiKey, model and image are required' },
      { status: 400 },
    );
  }
  try {
    const parsed = new URL(endpoint);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Unsupported protocol');
    }
  } catch {
    return NextResponse.json(
      { error: 'endpoint must be a valid HTTP(S) URL' },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        image,
        output_format: 'png',
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
    const contentType = upstream.headers.get('content-type') || '';
    if (!upstream.ok) {
      const payload = (await upstream.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      const message =
        typeof payload.error === 'string'
          ? payload.error
          : payload.error?.message || `Upstream returned ${upstream.status}`;
      return NextResponse.json({ error: message }, { status: upstream.status });
    }
    if (contentType.startsWith('image/')) {
      const bytes = Buffer.from(await upstream.arrayBuffer());
      return NextResponse.json({
        depthUrl: `data:${contentType};base64,${bytes.toString('base64')}`,
      });
    }
    const payload = (await upstream.json()) as {
      depthUrl?: string;
      depth_url?: string;
      imageUrl?: string;
      dataUrl?: string;
      depth_base64?: string;
      data?: Array<{ b64_json?: string; url?: string }>;
      error?: { message?: string } | string;
    };
    const candidate =
      payload.depthUrl ||
      payload.depth_url ||
      payload.imageUrl ||
      payload.dataUrl ||
      (payload.depth_base64
        ? `data:image/png;base64,${payload.depth_base64}`
        : undefined) ||
      (payload.data?.[0]?.b64_json
        ? `data:image/png;base64,${payload.data[0].b64_json}`
        : undefined) ||
      payload.data?.[0]?.url;
    if (!candidate) {
      const message =
        typeof payload.error === 'string'
          ? payload.error
          : payload.error?.message || 'Upstream returned no depth image';
      return NextResponse.json({ error: message }, { status: 502 });
    }
    const depthUrl = await remoteImageToDataUrl(
      candidate,
      controller.signal,
    );
    if (!depthUrl) {
      return NextResponse.json(
        { error: 'Depth image could not be downloaded' },
        { status: 502 },
      );
    }
    return NextResponse.json({ depthUrl });
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Depth request timed out'
        : error instanceof Error
          ? error.message
          : 'Depth request failed';
    return NextResponse.json({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
