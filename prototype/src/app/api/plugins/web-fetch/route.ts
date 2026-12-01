import { NextResponse } from 'next/server';
import { lookup } from 'node:dns/promises';
import {
  assertPublicWebFetchUrl,
  extractWebFetchText,
  isPrivateWebFetchAddress,
  paginateWebFetchText,
  WEB_FETCH_MAX_RESPONSE_BYTES,
} from '@/lib/web-fetch';

const SUPPORTED_CONTENT_TYPE =
  /(?:text\/|json|xml|javascript|markdown|x-yaml)/i;

async function assertResolvedPublicUrl(url: string) {
  const hostname = new URL(url).hostname;
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (
    addresses.length === 0 ||
    addresses.some((item) => isPrivateWebFetchAddress(item.address))
  ) {
    throw new Error('web_fetch rejects private or localhost URLs');
  }
}

async function readBoundedBody(response: Response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > WEB_FETCH_MAX_RESPONSE_BYTES) {
        throw new Error(
          `web_fetch response exceeds ${WEB_FETCH_MAX_RESPONSE_BYTES} bytes`,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function POST(request: Request) {
  let body: {
    url?: string;
    start_char?: number;
    max_chars?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  let prepared;
  try {
    prepared = assertPublicWebFetchUrl(body.url ?? '');
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(prepared.url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Unlimited-Works-UW-Harness',
        ...(prepared.headers ?? {}),
      },
      redirect: 'follow',
      signal: controller.signal,
      cache: 'no-store',
    });
    await assertResolvedPublicUrl(response.url);
    const contentType =
      response.headers.get('content-type') ?? 'application/octet-stream';
    if (contentType && !SUPPORTED_CONTENT_TYPE.test(contentType)) {
      return NextResponse.json(
        {
          error: `web_fetch does not support content type: ${contentType}`,
        },
        { status: 415 },
      );
    }
    if (!response.ok) {
      return NextResponse.json(
        {
          url: prepared.url,
          finalUrl: response.url,
          statusCode: response.status,
          error: (await response.text()).slice(0, 2_000),
        },
        { status: 502 },
      );
    }
    const raw = await readBoundedBody(response);
    const text = extractWebFetchText(raw, contentType);
    return NextResponse.json({
      url: prepared.url,
      finalUrl: response.url,
      statusCode: response.status,
      contentType,
      ...paginateWebFetchText({
        text,
        startChar: body.start_char,
        maxChars: body.max_chars,
      }),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'web_fetch timed out after 60 seconds'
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
