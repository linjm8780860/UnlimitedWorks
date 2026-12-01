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

export type VideoEnhanceRequest = {
  provider: VideoEnhanceProvider;
  endpoint: string;
  pollRoot: string;
  body: Record<string, unknown>;
  requiresUpload: boolean;
  transport: 'json' | 'multipart-video';
};

function parseBaseUrl(value: string) {
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Video enhancement Base URL must use HTTP(S)');
  }
  return url;
}

export function resolveVideoEnhanceProvider(
  value: string,
  providerOverride?: VideoEnhanceProvider,
) {
  const url = parseBaseUrl(value);
  const hostname = url.hostname.toLowerCase();
  if (
    providerOverride &&
    /^(?:127\.0\.0\.1|localhost)$/i.test(hostname)
  ) {
    return {
      provider: providerOverride,
      origin: url.origin,
    };
  }
  if (
    hostname === 'runninghub.ai' ||
    hostname.endsWith('.runninghub.ai') ||
    hostname === 'runninghub.cn' ||
    hostname.endsWith('.runninghub.cn')
  ) {
    return {
      provider: 'runninghub' as const,
      origin: url.origin,
    };
  }
  if (hostname === 'mediakit.cn-beijing.volces.com') {
    if (!['', '/', '/api/v1', '/api/v1/'].includes(url.pathname)) {
      throw new Error(
        'Volcengine AI MediaKit Base URL only supports the site root or /api/v1',
      );
    }
    return {
      provider: 'volcengine-mediakit' as const,
      origin: url.origin,
    };
  }
  if (hostname === 'kwjm.com') {
    return {
      provider: 'kwjm' as const,
      origin: url.origin,
    };
  }
  if (hostname === 'api.yukirito.com') {
    return {
      provider: 'rh-upscale' as const,
      origin: url.origin,
    };
  }
  throw new Error(
    '视频画质增强仅支持火山 AI MediaKit、RunningHUB 与开物基模 BaseURL',
  );
}

export function buildVideoEnhanceRequest(input: {
  baseUrl: string;
  sourceUrl: string;
  version: VideoEnhanceVersion;
  resolution: VideoEnhanceResolution;
  modelName?: string;
  provider?: VideoEnhanceProvider;
}): VideoEnhanceRequest {
  const resolved = resolveVideoEnhanceProvider(
    input.baseUrl,
    input.provider,
  );
  if (resolved.provider === 'rh-upscale') {
    const expectedModel = 'rhart-video/rh-upscale/enhance-frame';
    if (input.modelName && input.modelName !== expectedModel) {
      throw new Error('当前渠道的 RH Upscale Model Name 配置不匹配');
    }
    return {
      provider: resolved.provider,
      endpoint: `${resolved.origin}/v1/videos`,
      pollRoot: resolved.origin,
      requiresUpload: false,
      transport: 'multipart-video',
      body: {},
    };
  }
  if (resolved.provider === 'kwjm' && input.version !== 'generative') {
    throw new Error('开物基模视频画质增强仅支持生成式版本');
  }
  if (resolved.provider === 'kwjm') {
    const endpoint = `${resolved.origin}/v3/tools/enhance-video-generative`;
    const expectedModel = 'doubao-video-enhance';
    if (input.modelName && input.modelName !== expectedModel) {
      throw new Error('当前渠道的视频画质增强 Model Name 配置不匹配');
    }
    return {
      provider: resolved.provider,
      endpoint,
      pollRoot: `${resolved.origin}/api/v1`,
      requiresUpload: false,
      transport: 'json',
      body: {
        model: expectedModel,
        video_url: input.sourceUrl,
        resolution: input.resolution,
      },
    };
  }
  if (resolved.provider === 'volcengine-mediakit') {
    const expectedModel = 'enhance-video';
    if (input.modelName && input.modelName !== expectedModel) {
      throw new Error('当前渠道的视频画质增强 Model Name 配置不匹配');
    }
    const tool =
      input.version === 'fast'
        ? 'enhance-video-fast'
        : input.version === 'generative'
          ? 'enhance-video-generative'
          : 'enhance-video';
    return {
      provider: resolved.provider,
      endpoint: `${resolved.origin}/api/v1/tools/${tool}`,
      pollRoot: `${resolved.origin}/api/v1`,
      requiresUpload: false,
      transport: 'json',
      body: {
        video_url: input.sourceUrl,
        resolution: input.resolution,
      },
    };
  }
  const expectedModel = 'volc-enhance/video';
  if (input.modelName && input.modelName !== expectedModel) {
    throw new Error('当前渠道的视频画质增强 Model Name 配置不匹配');
  }
  const tool =
    input.version === 'fast'
      ? 'volc-enhance-fast/video'
      : input.version === 'generative'
        ? 'volc-enhance-generative/video'
        : 'volc-enhance/video';
  return {
    provider: resolved.provider,
    endpoint: `${resolved.origin}/openapi/v2/${tool}`,
    pollRoot: resolved.origin,
    requiresUpload: true,
    transport: 'json',
    body: {
      videoUrl: input.sourceUrl,
      resolution: input.resolution,
    },
  };
}

export function extractVideoEnhanceTaskId(value: unknown) {
  if (!value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  const data =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : {};
  return String(
    record.taskId ??
      record.task_id ??
      record.id ??
      data.taskId ??
      data.task_id ??
      '',
  ).trim();
}

export function extractVideoEnhanceResult(value: unknown) {
  if (!value || typeof value !== 'object') {
    return { status: '', outputUrl: '', fileformat: 'mp4' };
  }
  const record = value as Record<string, unknown>;
  const data =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : {};
  const results = Array.isArray(record.results)
    ? record.results
    : Array.isArray(data.results)
      ? data.results
      : [];
  const first =
    results[0] && typeof results[0] === 'object'
      ? (results[0] as Record<string, unknown>)
      : {};
  const result =
    record.result && typeof record.result === 'object'
      ? (record.result as Record<string, unknown>)
      : {};
  const dataResult =
    data.result && typeof data.result === 'object'
      ? (data.result as Record<string, unknown>)
      : {};
  const output =
    data.output && typeof data.output === 'object'
      ? (data.output as Record<string, unknown>)
      : {};
  const outputs = Array.isArray(data.outputs) ? data.outputs : [];
  const firstOutput =
    outputs[0] && typeof outputs[0] === 'object'
      ? (outputs[0] as Record<string, unknown>)
      : {};
  return {
    status: String(record.status ?? data.status ?? '').toLowerCase(),
    outputUrl: String(
      first.url ??
        result.video_url ??
        dataResult.video_url ??
        output.url ??
        firstOutput.url ??
        data.url ??
        data.video_url ??
        data.videoUrl ??
        '',
    ).trim(),
    fileformat:
      String(first.outputType ?? data.fileformat ?? '')
        .trim()
        .replace(/^\./, '')
        .toLowerCase() || 'mp4',
  };
}
