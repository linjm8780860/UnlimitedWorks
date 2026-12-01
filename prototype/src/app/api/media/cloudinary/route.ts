import { NextResponse } from 'next/server';
import { uploadCloudinaryMedia } from '@/lib/cloudinary-media.server';
import type {
  CloudinaryCredentials,
  MediaUploadKind,
} from '@/lib/media-upload';

type Body = {
  sourceUrl?: string;
  kind?: MediaUploadKind;
  config?: Partial<CloudinaryCredentials>;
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
  const kind = body.kind;
  if (!sourceUrl || !kind || !['image', 'video', 'audio'].includes(kind)) {
    return NextResponse.json(
      { error: 'sourceUrl and a valid media kind are required' },
      { status: 400 },
    );
  }
  if (
    !body.config?.cloudName?.trim() ||
    !body.config.apiKey?.trim() ||
    !body.config.apiSecret?.trim()
  ) {
    return NextResponse.json(
      { error: 'Cloudinary credentials are required' },
      { status: 400 },
    );
  }
  try {
    const upload = await uploadCloudinaryMedia({
      sourceUrl,
      kind,
      config: body.config,
      fileName: body.fileName,
    });
    return NextResponse.json({ upload });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 502 },
    );
  }
}
