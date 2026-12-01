import type { MediaUploadKind } from '@/lib/media-upload';
import { mediaKindMatchesMimeType } from '@/lib/media-format';

export type MediaSourceBytes = {
  bytes: Buffer;
  mimeType: string;
};

function isPrivateHost(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('10.') ||
    normalized.startsWith('192.168.') ||
    /^172\.(?:1[6-9]|2\d|3[0-1])\./.test(normalized) ||
    normalized.endsWith('.local')
  );
}

export function decodeMediaDataUrl(source: string) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(source.trim());
  if (!match) return null;
  return {
    mimeType: match[1] || 'application/octet-stream',
    bytes: match[2]
      ? Buffer.from(match[3] || '', 'base64')
      : Buffer.from(decodeURIComponent(match[3] || '')),
  } satisfies MediaSourceBytes;
}

export function mediaExtension(input: {
  kind: MediaUploadKind;
  mimeType: string;
}) {
  const normalized = input.mimeType.toLowerCase();
  if (normalized.includes('jpeg')) return 'jpg';
  if (normalized.includes('png')) return 'png';
  if (normalized.includes('webp')) return 'webp';
  if (normalized.includes('gif')) return 'gif';
  if (normalized.includes('quicktime')) return 'mov';
  if (normalized.includes('webm')) return 'webm';
  if (normalized.includes('wav')) return 'wav';
  if (normalized.includes('mpeg')) return 'mp3';
  if (normalized.includes('ogg')) return 'ogg';
  if (normalized.includes('m4a')) return 'm4a';
  return input.kind === 'image'
    ? 'png'
    : input.kind === 'audio'
      ? 'mp3'
      : 'mp4';
}

export async function readMediaSource(input: {
  sourceUrl: string;
  kind?: MediaUploadKind;
  maxBytes: number;
  allowPrivateHost?: boolean;
}): Promise<MediaSourceBytes> {
  const sourceUrl = input.sourceUrl.trim();
  if (!sourceUrl) throw new Error('Media source is required');
  const decoded = decodeMediaDataUrl(sourceUrl);
  let media: MediaSourceBytes;
  if (decoded) {
    media = decoded;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(sourceUrl);
    } catch {
      throw new Error('Media source must be a data URL or HTTP(S) URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Media source must use HTTP(S)');
    }
    if (!input.allowPrivateHost && isPrivateHost(parsed.hostname)) {
      throw new Error('Private media hosts are not allowed');
    }
    let response: Response | undefined;
    let currentUrl = parsed;
    for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
      response = await fetch(currentUrl, {
        cache: 'no-store',
        redirect: 'manual',
      });
      if (
        response.status < 300 ||
        response.status >= 400 ||
        !response.headers.get('location')
      ) {
        break;
      }
      const nextUrl = new URL(
        response.headers.get('location')!,
        currentUrl,
      );
      if (!['http:', 'https:'].includes(nextUrl.protocol)) {
        throw new Error('Media redirect must use HTTP(S)');
      }
      if (
        !input.allowPrivateHost &&
        isPrivateHost(nextUrl.hostname)
      ) {
        throw new Error('Private media hosts are not allowed');
      }
      currentUrl = nextUrl;
      response = undefined;
    }
    if (!response) {
      throw new Error('Media source redirected too many times');
    }
    if (!response.ok) {
      throw new Error(`Unable to read media (${response.status})`);
    }
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > input.maxBytes) {
      throw new Error(
        `Media exceeds the ${Math.round(input.maxBytes / 1024 / 1024)}MB upload limit`,
      );
    }
    media = {
      bytes: Buffer.from(await response.arrayBuffer()),
      mimeType:
        response.headers.get('content-type')?.split(';')[0]?.trim() ||
        'application/octet-stream',
    };
  }
  if (
    input.kind &&
    !mediaKindMatchesMimeType(
      input.kind,
      media.mimeType,
      input.sourceUrl,
    )
  ) {
    throw new Error(
      `Expected ${input.kind} media but received ${media.mimeType}`,
    );
  }
  if (media.bytes.byteLength > input.maxBytes) {
    throw new Error(
      `Media exceeds the ${Math.round(input.maxBytes / 1024 / 1024)}MB upload limit`,
    );
  }
  if (media.bytes.byteLength === 0) {
    throw new Error('Media source is empty');
  }
  return media;
}
