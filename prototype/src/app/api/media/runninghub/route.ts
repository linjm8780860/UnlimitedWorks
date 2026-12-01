import { NextResponse } from 'next/server';
import {
  normalizeRunningHubBaseUrl,
  uploadRunningHubMedia,
} from '@/lib/runninghub-media.server';
import type { MediaUploadKind } from '@/lib/media-upload';

type Body = {
  sourceUrl?: string;
  kind?: MediaUploadKind;
  baseUrl?: string;
  apiKey?: string;
  fileName?: string;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 },
    );
  }
  const sourceUrl = body.sourceUrl?.trim() ?? '';
  const baseUrl = body.baseUrl?.trim() ?? '';
  const apiKey = body.apiKey?.trim() ?? '';
  const kind = body.kind;
  if (
    !sourceUrl ||
    !baseUrl ||
    !apiKey ||
    !kind ||
    !['image', 'video', 'audio'].includes(kind)
  ) {
    return NextResponse.json(
      { error: 'sourceUrl, kind, baseUrl and apiKey are required' },
      { status: 400 },
    );
  }
  try {
    const root = normalizeRunningHubBaseUrl(baseUrl);
    const url = await uploadRunningHubMedia({
      root,
      apiKey,
      sourceUrl,
      fileName: body.fileName || `uw-${kind}`,
      maxBytes:
        kind === 'image' ? 20 * 1024 * 1024 : 100 * 1024 * 1024,
    });
    return NextResponse.json({ upload: { url } });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 502 },
    );
  }
}
