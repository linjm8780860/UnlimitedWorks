import { NextResponse } from 'next/server';
import {
  buildGenerationCreateRequest,
  buildGenerationCancelRequest,
  buildGenerationStatusRequest,
  extractGenerationProviderError,
  extractGenerationTaskId,
  normalizeGenerationProviderStatusPayload,
  type GenerationProviderId,
} from '@/lib/generation-provider';

type RequestBody = {
  action?: 'create' | 'status' | 'cancel' | 'download';
  kind?: 'video' | '3d' | 'audio';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  prompt?: string;
  images?: string[];
  videos?: string[];
  audios?: string[];
  duration?: number;
  ratio?: string;
  resolution?: string;
  parameters?: Record<string, unknown>;
  provider?: GenerationProviderId;
  taskId?: string;
  fileUrl?: string;
};

async function upstreamJson(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await response.text();
    let payload: unknown = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { message: text };
    }
    if (!response.ok) {
      throw new Error(
        extractGenerationProviderError(payload) ||
          `Provider returned ${response.status}`,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Provider request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function providerMultipartBody(body: Record<string, unknown>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (item === undefined || item === null) continue;
      formData.append(
        key,
        typeof item === 'object' ? JSON.stringify(item) : String(item),
      );
    }
  }
  return formData;
}

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    if (body.action === 'cancel') {
      const baseUrl = body.baseUrl?.trim() ?? '';
      const apiKey = body.apiKey?.trim() ?? '';
      const taskId = body.taskId?.trim() ?? '';
      const kind = body.kind ?? 'video';
      const model = body.model?.trim() ?? '';
      if (!baseUrl || !apiKey || !taskId) {
        return NextResponse.json(
          { error: 'baseUrl, apiKey and taskId are required' },
          { status: 400 },
        );
      }
      if (!model && kind === 'video') {
        return NextResponse.json(
          { error: 'model is required to cancel a video generation task' },
          { status: 400 },
        );
      }
      const providerRequest = buildGenerationCancelRequest({
        provider: body.provider,
        kind,
        baseUrl,
        model,
        taskId,
      });
      if (!providerRequest) {
        return NextResponse.json(
          {
            error:
              'The selected provider does not expose a verified remote cancellation endpoint',
          },
          { status: 501 },
        );
      }
      await upstreamJson(providerRequest.url, {
        method: providerRequest.method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        ...(providerRequest.body
          ? { body: JSON.stringify(providerRequest.body) }
          : {}),
      });
      return NextResponse.json({
        taskId,
        provider: providerRequest.provider,
        cancelled: true,
      });
    }

    if (body.action === 'status') {
      const baseUrl = body.baseUrl?.trim() ?? '';
      const apiKey = body.apiKey?.trim() ?? '';
      const taskId = body.taskId?.trim() ?? '';
      if (!baseUrl || !apiKey || !taskId) {
        return NextResponse.json(
          { error: 'baseUrl, apiKey and taskId are required' },
          { status: 400 },
        );
      }
      const model = body.model?.trim() ?? '';
      if (!model && (body.kind ?? 'video') === 'video') {
        return NextResponse.json(
          { error: 'model is required to recover a generation task' },
          { status: 400 },
        );
      }
      const providerRequest = buildGenerationStatusRequest({
        provider: body.provider,
        kind: body.kind ?? 'video',
        baseUrl,
        model,
        taskId,
      });
      const payload = await upstreamJson(providerRequest.url, {
          method: providerRequest.method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          ...(providerRequest.body
            ? { body: JSON.stringify(providerRequest.body) }
            : {}),
        });
      const status = normalizeGenerationProviderStatusPayload(payload, {
        provider: providerRequest.provider,
      });
      return NextResponse.json({
        taskId,
        provider: providerRequest.provider,
        status: status.status,
        fileUrl: status.fileUrl,
        fileFormat: status.fileFormat,
        error: status.error,
        raw: payload,
      });
    }

    if (body.action === 'download') {
      const fileUrl = body.fileUrl?.trim() ?? '';
      if (!fileUrl) {
        return NextResponse.json({ error: 'fileUrl is required' }, { status: 400 });
      }
      const parsed = new URL(fileUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return NextResponse.json({ error: 'Unsupported file URL' }, { status: 400 });
      }
      const response = await fetch(fileUrl, { cache: 'no-store' });
      if (!response.ok) {
        return NextResponse.json(
          { error: `Asset download failed with ${response.status}` },
          { status: 502 },
        );
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.byteLength > 120 * 1024 * 1024) {
        return NextResponse.json(
          { error: 'Generated asset exceeds the 120MB browser transfer limit' },
          { status: 413 },
        );
      }
      const mimeType = response.headers.get('content-type') || 'application/octet-stream';
      return NextResponse.json({
        dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}`,
      });
    }

    if (body.action !== 'create') {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    const baseUrl = body.baseUrl?.trim() ?? '';
    const apiKey = body.apiKey?.trim() ?? '';
    const model = body.model?.trim() ?? '';
    const prompt = body.prompt?.trim() ?? '';
    const kind = body.kind ?? 'video';
    if (!baseUrl || !apiKey || !model || !prompt) {
      return NextResponse.json(
        { error: 'baseUrl, apiKey, model and prompt are required' },
        { status: 400 },
      );
    }
    const providerRequest = buildGenerationCreateRequest({
      provider: body.provider,
      kind,
      baseUrl,
      model,
      prompt,
      images: body.images,
      videos: body.videos,
      audios: body.audios,
      duration: body.duration,
      ratio: body.ratio,
      resolution: body.resolution,
      parameters: body.parameters,
    });
    const payload = await upstreamJson(
      providerRequest.url,
      providerRequest.bodyFormat === 'multipart'
        ? {
            method: providerRequest.method,
            headers: {
              Authorization: `Bearer ${apiKey}`,
            },
            body: providerMultipartBody(providerRequest.body ?? {}),
          }
        : {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(providerRequest.body ?? {}),
          },
    );
    const taskId = extractGenerationTaskId(payload);
    if (!taskId) {
      return NextResponse.json(
        { error: 'Provider did not return a task ID' },
        { status: 502 },
      );
    }
    const status = normalizeGenerationProviderStatusPayload(payload);
    return NextResponse.json({
      taskId,
      provider: providerRequest.provider,
      status: status.status,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
