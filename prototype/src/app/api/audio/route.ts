import { NextResponse } from 'next/server';
import { normalizeAudioEndpoint } from '@/lib/api';

type RequestBody = {
  action?: 'generate' | 'suno-create' | 'suno-status';
  provider?: 'auto' | 'minimax' | 'openai' | 'suno';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  prompt?: string;
  title?: string;
  style?: string;
  custom?: boolean;
  version?: string;
  mode?: 'single' | 'custom';
  quality?: string;
  emotion?: string;
  stylePreset?: string;
  voice?: string;
  instrumental?: boolean;
  taskId?: string;
};

function normalizeRoot(value: string) {
  const parsed = new URL(value.trim());
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Audio provider URL must use HTTP(S)');
  }
  const path = parsed.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
  return `${parsed.origin}${path}`;
}

function minimaxEndpoint(baseUrl: string, resource: string) {
  const host = new URL(baseUrl).hostname.toLowerCase();
  const providerPath = ['comfly.', 't8star.', 'bltcy.ai', 'apilio.ai'].some(
    (part) => host.includes(part),
  )
    ? 'minimax'
    : '';
  return `${normalizeRoot(baseUrl)}/${providerPath ? `${providerPath}/` : ''}v1/${resource}`;
}

function providerError(payload: unknown, fallback?: string) {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;
  const base = record.base_resp;
  if (base && typeof base === 'object') {
    const message = (base as Record<string, unknown>).status_msg;
    if (typeof message === 'string' && message.trim()) return message;
  }
  const error = record.error;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string') return message;
  }
  if (typeof record.message === 'string') return record.message;
  return fallback;
}

async function parseResponse(response: Response) {
  const text = await response.text();
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(text || `Provider returned invalid JSON (${response.status})`);
  }
}

function normalizeTaskStatus(value: unknown) {
  const status = String(value ?? '').toLowerCase();
  if (['complete', 'completed', 'success', 'succeeded'].includes(status)) {
    return 'succeeded';
  }
  if (['failure', 'failed', 'error', 'cancelled', 'canceled'].includes(status)) {
    return 'failed';
  }
  if (['submitted', 'queued', 'pending'].includes(status)) return 'queued';
  return 'running';
}

async function handleSuno(body: RequestBody) {
  const baseUrl = body.baseUrl?.trim() ?? '';
  const apiKey = body.apiKey?.trim() ?? '';
  if (!baseUrl || !apiKey) throw new Error('baseUrl and apiKey are required');
  const root = normalizeRoot(baseUrl);

  if (body.action === 'suno-create') {
    const prompt = body.prompt?.trim() ?? '';
    if (!prompt) throw new Error('prompt is required');
    const response = await fetch(`${root}/v1/music/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'suno',
        prompt,
        custom: Boolean(body.custom),
        title: body.title?.trim() || undefined,
        style: body.style?.trim() || undefined,
        version: body.version?.trim() || undefined,
        mode: body.mode,
        instrumental: Boolean(body.instrumental),
      }),
      cache: 'no-store',
    });
    const payload = await parseResponse(response);
    if (!response.ok) {
      throw new Error(
        providerError(payload, `Suno returned ${response.status}`),
      );
    }
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload;
    const taskId = String(
      data.taskId ?? data.task_id ?? data.id ?? payload.taskId ?? '',
    );
    if (!taskId) throw new Error('Suno did not return a task ID');
    return NextResponse.json({
      taskId,
      status: normalizeTaskStatus(data.status),
    });
  }

  if (body.action === 'suno-status') {
    const taskId = body.taskId?.trim() ?? '';
    if (!taskId) throw new Error('taskId is required');
    const response = await fetch(
      `${root}/v1/music/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      },
    );
    const payload = await parseResponse(response);
    if (!response.ok) {
      throw new Error(
        providerError(payload, `Suno returned ${response.status}`),
      );
    }
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload;
    const result =
      data.result && typeof data.result === 'object'
        ? (data.result as Record<string, unknown>)
        : {};
    const music = Array.isArray(result.music)
      ? result.music
      : Array.isArray(data.music)
        ? data.music
        : [];
    const tracks = music
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === 'object'),
      )
      .map((item) => ({
        audioUrl: String(item.audio_url ?? item.url ?? '').trim(),
        coverUrl: String(item.image_url ?? item.image_large_url ?? '').trim(),
        title: String(item.title ?? '').trim(),
        duration: Number(item.duration ?? 0) || 0,
      }))
      .filter((item) => item.audioUrl);
    return NextResponse.json({
      taskId,
      status: normalizeTaskStatus(data.status),
      audioUrls: tracks.map((track) => track.audioUrl),
      coverUrl: tracks[0]?.coverUrl || undefined,
      title: tracks[0]?.title || undefined,
      duration: tracks[0]?.duration || undefined,
      error: providerError(payload),
    });
  }

  throw new Error('Unknown Suno action');
}

function hexAudioToDataUrl(value: string, format: string) {
  const compact = value.replace(/\s+/g, '');
  if (!compact || compact.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(compact)) {
    throw new Error('MiniMax returned invalid audio data');
  }
  const mimeType =
    format === 'flac'
      ? 'audio/flac'
      : format === 'wav'
        ? 'audio/wav'
        : 'audio/mpeg';
  return `data:${mimeType};base64,${Buffer.from(compact, 'hex').toString('base64')}`;
}

async function handleMiniMax(body: RequestBody) {
  const baseUrl = body.baseUrl?.trim() ?? '';
  const apiKey = body.apiKey?.trim() ?? '';
  const model = body.model?.trim() || 'speech-2.8-hd';
  const prompt = body.prompt?.trim() ?? '';
  if (!baseUrl || !apiKey || !prompt) {
    throw new Error('baseUrl, apiKey and prompt are required');
  }
  const response = await fetch(minimaxEndpoint(baseUrl, 't2a_v2'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      text: prompt,
      stream: false,
      output_format: 'url',
      voice_setting: {
        voice_id: body.voice || 'male-qn-qingse',
        speed: 1,
        vol: 1,
        pitch: 0,
        emotion:
          body.emotion && body.emotion !== '默认'
            ? body.emotion
            : 'happy',
      },
      audio_setting: {
        sample_rate: 32000,
        bitrate: 128000,
        format: 'mp3',
        channel: 1,
      },
      language_boost: 'Chinese',
    }),
    cache: 'no-store',
  });
  const payload = await parseResponse(response);
  const baseStatus = Number(
    (payload.base_resp as Record<string, unknown> | undefined)?.status_code ?? 0,
  );
  if (!response.ok || baseStatus !== 0) {
    throw new Error(
      providerError(payload, `MiniMax returned ${response.status}`),
    );
  }
  const data =
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : {};
  const audio = String(data.audio ?? '').trim();
  if (!audio) throw new Error('MiniMax returned no audio');
  return NextResponse.json({
    audioUrl:
      /^https?:\/\//i.test(audio) || audio.startsWith('data:audio/')
        ? audio
        : hexAudioToDataUrl(audio, 'mp3'),
  });
}

async function handleOpenAiAudio(body: RequestBody) {
  const endpoint = normalizeAudioEndpoint(body.baseUrl ?? '');
  const apiKey = body.apiKey?.trim();
  const model = body.model?.trim();
  const prompt = body.prompt?.trim();
  if (!endpoint || !apiKey || !model || !prompt) {
    throw new Error('baseUrl, apiKey, model and prompt are required');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: prompt,
        voice: body.voice || 'alloy',
        quality: body.quality,
        emotion: body.emotion,
        version: body.version,
        style: body.stylePreset,
        response_format: 'mp3',
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      const text = await response.text();
      let message = text;
      try {
        message = providerError(JSON.parse(text), text) || text;
      } catch {
        // Preserve non-JSON provider text.
      }
      return NextResponse.json(
        { error: message || `Audio provider returned ${response.status}` },
        { status: response.status },
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength === 0) {
      return NextResponse.json(
        { error: 'Provider returned empty audio' },
        { status: 502 },
      );
    }
    if (bytes.byteLength > 60 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Generated audio exceeds 60MB' },
        { status: 413 },
      );
    }
    const mimeType = response.headers.get('content-type') || 'audio/mpeg';
    return NextResponse.json({
      audioUrl: `data:${mimeType};base64,${bytes.toString('base64')}`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Audio request timed out'
            : error instanceof Error
              ? error.message
              : 'Audio request failed',
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  try {
    const provider =
      body.provider === 'suno'
        ? 'suno'
        : body.provider === 'minimax' ||
            /^speech-\d/i.test(body.model ?? '')
          ? 'minimax'
          : body.provider === 'openai'
            ? 'openai'
            : 'auto';
    if (provider === 'suno') return await handleSuno(body);
    if (provider === 'minimax') return await handleMiniMax(body);
    return await handleOpenAiAudio(body);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
