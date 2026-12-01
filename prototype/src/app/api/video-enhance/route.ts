import { NextResponse } from 'next/server';
import {
  normalizeRunningHubBaseUrl,
  postRunningHubJson,
  readRunningHubMediaSource,
  uploadRunningHubMedia,
} from '@/lib/runninghub-media.server';
import {
  buildVideoEnhanceRequest,
  extractVideoEnhanceResult,
  extractVideoEnhanceTaskId,
  type VideoEnhanceResolution,
  type VideoEnhanceVersion,
  type VideoEnhanceProvider,
} from '@/lib/video-enhance-provider';

type Body = {
  baseUrl?: string;
  apiKey?: string;
  sourceUrl?: string;
  modelName?: string;
  provider?: VideoEnhanceProvider;
  durationSec?: number;
  rhUpscaleModel?: 'max' | 'high' | 'medium' | 'low';
  outputFps?: string;
  version?: VideoEnhanceVersion;
  resolution?: VideoEnhanceResolution;
};

async function submitJson(input: {
  url: string;
  apiKey: string;
  body: Record<string, unknown>;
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
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Video enhancement provider returned invalid JSON');
  }
  if (!response.ok) {
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : {};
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

async function submitRhUpscale(input: {
  endpoint: string;
  apiKey: string;
  sourceUrl: string;
  durationSec: number;
  modelName?: string;
  resolution: VideoEnhanceResolution;
  upscaleModel: 'max' | 'high' | 'medium' | 'low';
  outputFps: string;
}) {
  const media = await readRunningHubMediaSource({
    sourceUrl: input.sourceUrl,
    maxBytes: 100 * 1024 * 1024,
  });
  if (media.mimeType && media.mimeType !== 'video/mp4') {
    throw new Error('RH Upscale only supports MP4 input');
  }
  if (
    !Number.isFinite(input.durationSec) ||
    input.durationSec <= 0 ||
    input.durationSec > 3600
  ) {
    throw new Error('RH Upscale requires a valid duration up to 3600 seconds');
  }
  const form = new FormData();
  form.append(
    'model',
    input.modelName || 'rhart-video/rh-upscale/enhance-frame',
  );
  form.append('seconds', String(Math.ceil(input.durationSec)));
  form.append(
    'metadata',
    JSON.stringify({
      upscale_model: input.upscaleModel,
      resolution: input.resolution,
      outputFps: input.outputFps,
    }),
  );
  form.append(
    'files',
    new Blob([Uint8Array.from(media.bytes)], { type: media.mimeType }),
    'rh-upscale-input.mp4',
  );
  const response = await fetch(input.endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${input.apiKey}` },
    body: form,
    cache: 'no-store',
  });
  const text = await response.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('RH Upscale returned invalid JSON');
  }
  if (!response.ok) {
    throw new Error(
      String(payload.errorMessage ?? payload.message ?? text),
    );
  }
  return payload;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const apiKey = body.apiKey?.trim() ?? '';
    const sourceUrl = body.sourceUrl?.trim() ?? '';
    const version = body.version ?? 'generative';
    const resolution = body.resolution ?? '1080p';
    if (!body.baseUrl || !apiKey || !sourceUrl) {
      return NextResponse.json(
        { error: 'baseUrl, apiKey and sourceUrl are required' },
        { status: 400 },
      );
    }
    if (!['720p', '1080p', '2k', '4k'].includes(resolution)) {
      return NextResponse.json(
        { error: 'Unsupported video enhancement resolution' },
        { status: 400 },
      );
    }

    const initial = buildVideoEnhanceRequest({
      baseUrl: body.baseUrl,
      sourceUrl,
      version,
      resolution,
      modelName: body.modelName,
      provider: body.provider,
    });
    let providerSourceUrl = sourceUrl;
    if (initial.requiresUpload) {
      const root = normalizeRunningHubBaseUrl(body.baseUrl);
      providerSourceUrl = await uploadRunningHubMedia({
        root,
        apiKey,
        sourceUrl,
        fileName: 'video-enhance-input',
        maxBytes: 100 * 1024 * 1024,
      });
    }

    const providerRequest = buildVideoEnhanceRequest({
      baseUrl: body.baseUrl,
      sourceUrl: providerSourceUrl,
      version,
      resolution,
      modelName: body.modelName,
      provider: body.provider,
    });
    const created =
      providerRequest.provider === 'rh-upscale'
        ? await submitRhUpscale({
            endpoint: providerRequest.endpoint,
            apiKey,
            sourceUrl,
            durationSec: body.durationSec ?? 0,
            modelName: body.modelName,
            resolution,
            upscaleModel: body.rhUpscaleModel ?? 'max',
            outputFps: body.outputFps ?? '1x',
          })
        : await submitJson({
            url: providerRequest.endpoint,
            apiKey,
            body: providerRequest.body,
          });
    const taskId = extractVideoEnhanceTaskId(created);
    if (!taskId) {
      throw new Error(
        'Video enhancement provider did not return a task ID',
      );
    }

    const localPoll =
      /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(
        providerRequest.pollRoot,
      );
    const pollIntervalMs = localPoll ? 50 : 3_000;
    for (let attempt = 0; attempt < 300; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, pollIntervalMs),
        );
      }
      let status: Record<string, unknown>;
      if (providerRequest.provider === 'runninghub') {
        status = await postRunningHubJson({
          url: `${providerRequest.pollRoot}/openapi/v2/query`,
          apiKey,
          body: { taskId },
        });
      } else {
        const response = await fetch(
          providerRequest.provider === 'rh-upscale'
            ? `${providerRequest.pollRoot}/v1/videos/${encodeURIComponent(taskId)}`
            : `${providerRequest.pollRoot}/tasks/${encodeURIComponent(taskId)}`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
            cache: 'no-store',
          },
        );
        const text = await response.text();
        try {
          status = JSON.parse(text) as Record<string, unknown>;
        } catch {
          throw new Error(
            'Video enhancement provider returned invalid task JSON',
          );
        }
        if (!response.ok) {
          throw new Error(
            String(status.errorMessage ?? status.message ?? text),
          );
        }
      }
      const result = extractVideoEnhanceResult(status);
      if (
        ['failed', 'error', 'canceled', 'cancelled'].includes(
          result.status,
        )
      ) {
        throw new Error(
          String(
            status.errorMessage ??
              status.message ??
              'Video enhancement task failed',
          ),
        );
      }
      if (
        result.outputUrl &&
        (providerRequest.provider === 'runninghub'
          ? result.status === 'success'
          : ['success', 'completed', 'succeeded'].includes(result.status))
      ) {
        return NextResponse.json({
          taskId,
          outputUrl: result.outputUrl,
          fileformat: result.fileformat,
          apiBaseUrl: providerRequest.pollRoot,
          version,
          resolution,
          provider: providerRequest.provider,
        });
      }
    }
    throw new Error('Video enhancement task polling timed out');
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
