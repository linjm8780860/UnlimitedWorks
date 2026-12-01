import { createHash } from 'node:crypto';
import {
  mediaExtension,
  readMediaSource,
} from '@/lib/media-source.server';
import type {
  CloudinaryCredentials,
  CloudinaryUploadResult,
  MediaUploadKind,
} from '@/lib/media-upload';

const CLOUDINARY_API_ROOT = 'https://api.cloudinary.com';

function normalizedCredentials(config: Partial<CloudinaryCredentials>) {
  const cloudName = config.cloudName?.trim() ?? '';
  const apiKey = config.apiKey?.trim() ?? '';
  const apiSecret = config.apiSecret?.trim() ?? '';
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'Cloudinary Cloud Name, API Key, and API Secret are required',
    );
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(cloudName)) {
    throw new Error('Cloudinary Cloud Name contains unsupported characters');
  }
  return { cloudName, apiKey, apiSecret };
}

export function buildCloudinarySignature(
  timestamp: number,
  apiSecret: string,
) {
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new Error('Cloudinary timestamp must be a positive integer');
  }
  return createHash('sha1')
    .update(`timestamp=${timestamp}${apiSecret}`)
    .digest('hex');
}

export function cloudinaryResourceType(kind: MediaUploadKind) {
  return kind === 'image' ? 'image' : 'video';
}

export async function uploadCloudinaryMedia(input: {
  sourceUrl: string;
  kind: MediaUploadKind;
  config: Partial<CloudinaryCredentials>;
  fileName?: string;
  apiBaseUrl?: string;
  timestamp?: number;
}) {
  const config = normalizedCredentials(input.config);
  const maxBytes =
    input.kind === 'image' ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
  const media = await readMediaSource({
    sourceUrl: input.sourceUrl,
    kind: input.kind,
    maxBytes,
  });
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  const signature = buildCloudinarySignature(timestamp, config.apiSecret);
  const resourceType = cloudinaryResourceType(input.kind);
  const extension = mediaExtension({
    kind: input.kind,
    mimeType: media.mimeType,
  });
  const fileName = `${
    (input.fileName || `uw-${input.kind}`).replace(/\.[a-z0-9]+$/i, '') ||
    `uw-${input.kind}`
  }.${extension}`;
  const form = new FormData();
  form.append(
    'file',
    new Blob([Uint8Array.from(media.bytes)], { type: media.mimeType }),
    fileName,
  );
  form.append('api_key', config.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);
  form.append('resource_type', resourceType);

  const apiBaseUrl = (input.apiBaseUrl || CLOUDINARY_API_ROOT).replace(
    /\/+$/,
    '',
  );
  let endpoint: URL;
  try {
    endpoint = new URL(
      `${apiBaseUrl}/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
    );
  } catch {
    throw new Error('Cloudinary API base URL is invalid');
  }
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new Error('Cloudinary API base URL must use HTTP(S)');
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    body: form,
    cache: 'no-store',
  });
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    payload = { message: text.slice(0, 500) };
  }
  if (!response.ok) {
    throw new Error(
      String(
        payload.error && typeof payload.error === 'object'
          ? (payload.error as Record<string, unknown>).message
          : payload.message || text.slice(0, 300),
      ) || `Cloudinary upload failed with ${response.status}`,
    );
  }
  const url = String(
    payload.secure_url ?? payload.url ?? '',
  ).trim();
  if (!url) throw new Error('Cloudinary returned no media URL');
  return {
    url,
    publicId: String(payload.public_id ?? ''),
    resourceType,
    bytes: media.bytes.byteLength,
  } satisfies CloudinaryUploadResult;
}
