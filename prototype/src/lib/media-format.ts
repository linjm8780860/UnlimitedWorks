import type { MediaUploadKind } from '@/lib/media-upload';

const imageMimeTypes = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const videoMimeTypes = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);
const audioMimeTypes = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
]);

export function mediaKindMatchesMimeType(
  kind: MediaUploadKind,
  mimeType: string,
  sourceUrl = '',
) {
  const normalized = mimeType.toLowerCase();
  if (kind === 'image') {
    if (imageMimeTypes.has(normalized)) return true;
    if (normalized !== 'application/octet-stream') return false;
  }
  if (kind === 'video') {
    if (videoMimeTypes.has(normalized)) return true;
    if (normalized !== 'application/octet-stream') return false;
  }
  if (kind === 'audio') {
    if (audioMimeTypes.has(normalized)) return true;
    if (normalized !== 'application/octet-stream') return false;
  }
  const pathname = (() => {
    try {
      return new URL(sourceUrl).pathname.toLowerCase();
    } catch {
      return '';
    }
  })();
  if (kind === 'image') {
    return /\.(png|jpe?g|webp|gif|avif)$/.test(pathname);
  }
  if (kind === 'video') {
    return /\.(mp4|mov|webm|m4v)$/.test(pathname);
  }
  if (kind === 'audio') {
    return /\.(mp3|wav|m4a|ogg|flac|aac)$/.test(pathname);
  }
  return false;
}

export function mediaAssetValidation(input: {
  kind: MediaUploadKind;
  mimeType: string;
  size?: number;
  sourceUrl?: string;
}) {
  if (
    !mediaKindMatchesMimeType(
      input.kind,
      input.mimeType,
      input.sourceUrl,
    )
  ) {
    return {
      valid: false,
      message: `不支持的${input.kind === 'image' ? '图片' : input.kind === 'video' ? '视频' : '音频'}格式：${input.mimeType || '未知'}`,
    };
  }
  const maxBytes =
    input.kind === 'image' ? 20 * 1024 * 1024 : 100 * 1024 * 1024;
  if ((input.size ?? 0) > maxBytes) {
    return {
      valid: false,
      message: `素材超过 ${maxBytes / 1024 / 1024}MB 上限`,
    };
  }
  return { valid: true, message: '' };
}
