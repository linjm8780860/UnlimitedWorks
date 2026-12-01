import { NextResponse } from 'next/server';

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

function decodeAudioDataUrl(value: unknown) {
  if (typeof value !== 'string') throw new Error('audioDataUrl is required');
  const match = value.match(
    /^data:(audio\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    throw new Error('audioDataUrl must contain a supported base64 audio payload');
  }
  const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (bytes.length === 0) throw new Error('Audio payload is empty');
  if (bytes.length > MAX_AUDIO_BYTES) {
    throw new Error('Audio payload exceeds the 25 MiB limit');
  }
  return { bytes, mimeType: match[1] };
}

function normalizeTranscript(value: unknown) {
  if (typeof value === 'string') return value.trim() || null;
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const data =
    source.data && typeof source.data === 'object'
      ? (source.data as Record<string, unknown>)
      : undefined;
  for (const candidate of [
    source.text,
    source.result,
    source.transcript,
    data?.text,
    data?.result,
    data?.transcript,
  ]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

export async function POST(request: Request) {
  let body: {
    audioDataUrl?: string;
    endpoint?: string;
    apiKey?: string;
    language?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const endpoint = body.endpoint?.trim() ?? '';
  if (!endpoint) {
    return NextResponse.json(
      { error: '请先在语音输入插件中配置转写服务地址。' },
      { status: 400 },
    );
  }
  let target: URL;
  try {
    target = new URL(endpoint);
  } catch {
    return NextResponse.json({ error: '转写服务地址无效' }, { status: 400 });
  }
  if (!['http:', 'https:'].includes(target.protocol)) {
    return NextResponse.json(
      { error: 'Transcription endpoint must use HTTP(S)' },
      { status: 400 },
    );
  }
  let decoded: ReturnType<typeof decodeAudioDataUrl>;
  try {
    decoded = decodeAudioDataUrl(body.audioDataUrl);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
  const extension = decoded.mimeType.includes('wav')
    ? 'wav'
    : decoded.mimeType.includes('mpeg')
      ? 'mp3'
      : decoded.mimeType.includes('ogg')
        ? 'ogg'
        : 'webm';
  const form = new FormData();
  form.append(
    'audio',
    new Blob([decoded.bytes], { type: decoded.mimeType }),
    `recording.${extension}`,
  );
  form.append('language', body.language?.trim() || 'auto');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(target, {
      method: 'POST',
      headers: body.apiKey?.trim()
        ? { Authorization: `Bearer ${body.apiKey.trim()}` }
        : undefined,
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: `Transcription provider returned ${response.status}` },
        { status: 502 },
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = await response.text();
    }
    const text = normalizeTranscript(payload);
    if (!text) {
      return NextResponse.json(
        { error: 'Transcription provider returned no recognizable text' },
        { status: 502 },
      );
    }
    return NextResponse.json({
      text,
      language: body.language?.trim() || 'auto',
      provider: target.hostname,
      bytes: decoded.bytes.length,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Transcription provider timed out after 30 seconds'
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
