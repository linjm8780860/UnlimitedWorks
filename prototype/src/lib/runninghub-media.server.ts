import { readMediaSource } from '@/lib/media-source.server';

export type RunningHubRecord = Record<string, unknown>;

export function runningHubRecord(value: unknown): RunningHubRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as RunningHubRecord)
    : {};
}

export function normalizeRunningHubBaseUrl(value: string) {
  const normalized = value.trim().replace(/\/+$/, '');
  if (/runninghub\.ai$/i.test(normalized)) return 'https://www.runninghub.ai';
  if (/runninghub\.cn$/i.test(normalized)) return 'https://www.runninghub.cn';
  if (/^https:\/\/www\.runninghub\.(ai|cn)$/i.test(normalized)) {
    return normalized;
  }
  if (/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(normalized)) {
    return normalized;
  }
  throw new Error('RunningHUB only supports CN, AI, or a local test host');
}

export async function uploadRunningHubMedia(input: {
  root: string;
  apiKey: string;
  sourceUrl: string;
  fileName: string;
  maxBytes?: number;
}) {
  const media = await readRunningHubMediaSource(input);
  const extension = media.mimeType.includes('webm')
    ? 'webm'
    : media.mimeType.includes('quicktime')
      ? 'mov'
      : media.mimeType.startsWith('video/')
        ? 'mp4'
        : media.mimeType.includes('wav')
          ? 'wav'
          : 'mp3';
  const form = new FormData();
  form.append(
    'file',
    new Blob([Uint8Array.from(media.bytes)], { type: media.mimeType }),
    input.fileName.replace(/\.[a-z0-9]+$/i, '') + `.${extension}`,
  );
  const response = await fetch(`${input.root}/openapi/v2/media/upload/binary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${input.apiKey}` },
    body: form,
    cache: 'no-store',
  });
  const text = await response.text();
  let payload: RunningHubRecord;
  try {
    payload = JSON.parse(text) as RunningHubRecord;
  } catch {
    throw new Error('RunningHUB upload returned invalid JSON');
  }
  if (!response.ok) {
    throw new Error(
      String(payload.message ?? payload.errorMessage ?? text),
    );
  }
  const data = runningHubRecord(payload.data);
  const downloadUrl = String(
    data.download_url ?? data.downloadUrl ?? payload.download_url ?? '',
  ).trim();
  if (!downloadUrl) throw new Error('RunningHUB upload returned no URL');
  return downloadUrl;
}

export async function readRunningHubMediaSource(input: {
  sourceUrl: string;
  maxBytes?: number;
}) {
  return readMediaSource({
    sourceUrl: input.sourceUrl,
    maxBytes: input.maxBytes ?? 100 * 1024 * 1024,
    allowPrivateHost: true,
  });
}

export async function postRunningHubJson(input: {
  url: string;
  apiKey: string;
  body: RunningHubRecord;
}) {
  const response = await fetch(input.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input.body),
    cache: 'no-store',
  });
  const text = await response.text();
  let payload: RunningHubRecord;
  try {
    payload = JSON.parse(text) as RunningHubRecord;
  } catch {
    throw new Error('RunningHUB returned invalid JSON');
  }
  if (!response.ok) {
    const data = runningHubRecord(payload.data);
    throw new Error(
      String(
        data.errorMessage ??
          payload.errorMessage ??
          payload.message ??
          text,
      ),
    );
  }
  return payload;
}
