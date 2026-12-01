export type VideoEnhanceVersion =
  | 'fast'
  | 'generative'
  | 'standard'
  | 'professional';

export type VideoEnhanceResolution = '720p' | '1080p' | '2k' | '4k';
export type VideoEnhanceProvider =
  | 'runninghub'
  | 'volcengine-mediakit'
  | 'kwjm'
  | 'rh-upscale';

export type VideoEnhanceResult = {
  taskId: string;
  outputUrl: string;
  fileformat: string;
  apiBaseUrl: string;
  version: VideoEnhanceVersion;
  resolution: VideoEnhanceResolution;
  provider?: VideoEnhanceProvider;
};

export async function enhanceVideoWithProvider(input: {
  baseUrl: string;
  apiKey: string;
  sourceUrl: string;
  modelName?: string;
  version?: VideoEnhanceVersion;
  resolution?: VideoEnhanceResolution;
  provider?: VideoEnhanceProvider;
  durationSec?: number;
  rhUpscaleModel?: 'max' | 'high' | 'medium' | 'low';
  outputFps?: string;
  signal?: AbortSignal;
}) {
  const response = await fetch('/api/video-enhance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      sourceUrl: input.sourceUrl,
      ...(input.modelName ? { modelName: input.modelName } : {}),
      version: input.version ?? 'generative',
      resolution: input.resolution ?? '1080p',
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.durationSec ? { durationSec: input.durationSec } : {}),
      ...(input.rhUpscaleModel
        ? { rhUpscaleModel: input.rhUpscaleModel }
        : {}),
      ...(input.outputFps ? { outputFps: input.outputFps } : {}),
    }),
    signal: input.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as Partial<
    VideoEnhanceResult
  > & { error?: string };
  if (!response.ok || !payload.outputUrl) {
    throw new Error(
      payload.error ||
        `RunningHUB video enhancement failed with ${response.status}`,
    );
  }
  return {
    taskId: payload.taskId ?? '',
    outputUrl: payload.outputUrl,
    fileformat: payload.fileformat || 'mp4',
    apiBaseUrl: payload.apiBaseUrl || input.baseUrl,
    version: payload.version ?? input.version ?? 'generative',
    resolution: payload.resolution ?? input.resolution ?? '1080p',
    ...(payload.provider ? { provider: payload.provider } : {}),
  } satisfies VideoEnhanceResult;
}
