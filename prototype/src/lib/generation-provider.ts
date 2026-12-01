import {
  klingSupportsMultiShot,
  normalizeKlingElementList,
  normalizeKlingMultiPrompt,
  validateKlingPromptPlan,
} from '@/lib/kling-video';
import {
  h3OutputResolution,
  h3VideoMode,
  h3VideoRatio,
  isH3VideoModel,
  validateH3VideoRequest,
} from '@/lib/h3-video';
import {
  isVeoVideoModel,
  normalizeRunningHubVeoChannel,
  runningHubVeoMode,
  runningHubVeoRoute,
  validateRunningHubVeoRequest,
} from '@/lib/veo-video';

export type GenerationProviderId =
  | 'bytedance'
  | 'apimart'
  | 'unified'
  | 'minimax'
  | 'kwjm'
  | 'runninghub';

export type GenerationProviderKind = 'video' | '3d' | 'audio';

export type GenerationProviderStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type GenerationProviderRequest = {
  provider?: GenerationProviderId;
  kind: GenerationProviderKind;
  baseUrl: string;
  model: string;
  prompt: string;
  images?: string[];
  videos?: string[];
  audios?: string[];
  duration?: number;
  ratio?: string;
  resolution?: string;
  parameters?: Record<string, unknown>;
};

export type GenerationProviderHttpRequest = {
  provider: GenerationProviderId;
  url: string;
  method: 'GET' | 'POST' | 'DELETE';
  body?: Record<string, unknown>;
  bodyFormat?: 'json' | 'multipart';
};

export type GenerationProviderCapabilities = {
  supportsRemoteCancellation: boolean;
  maxImages: number;
  maxVideos: number;
  maxAudios: number;
};

export type GenerationProviderPollingPolicy = {
  intervalMs: number;
  maxAttempts: number;
  transientFailureLimit: number;
};

const referencePollingMs = 5_000;
const referencePollingAttempts = 720;

export function generationProviderPollingPolicy(
  provider: GenerationProviderId,
): GenerationProviderPollingPolicy {
  return {
    intervalMs: referencePollingMs,
    maxAttempts: referencePollingAttempts,
    transientFailureLimit: provider === 'kwjm' ? 12 : 3,
  };
}

export function generationProviderCapabilities(
  provider: GenerationProviderId,
): GenerationProviderCapabilities {
  if (provider === 'bytedance') {
    return {
      supportsRemoteCancellation: true,
      maxImages: 10,
      maxVideos: 0,
      maxAudios: 0,
    };
  }
  if (provider === 'runninghub') {
    return {
      supportsRemoteCancellation: false,
      maxImages: 30,
      maxVideos: 10,
      maxAudios: 10,
    };
  }
  if (provider === 'minimax') {
    return {
      supportsRemoteCancellation: false,
      maxImages: 2,
      maxVideos: 0,
      maxAudios: 0,
    };
  }
  return {
    supportsRemoteCancellation: false,
    maxImages: 9,
    maxVideos: 3,
    maxAudios: 3,
  };
}

const apimartHosts = new Set([
  'apimart.ai',
  'apib.ai',
  'aiuxu.com',
  'aishuch.com',
  'platform.sgt.site',
]);

const generationProviderIds = new Set<GenerationProviderId>([
  'bytedance',
  'apimart',
  'unified',
  'minimax',
  'kwjm',
  'runninghub',
]);

export function isGenerationProviderId(
  value: unknown,
): value is GenerationProviderId {
  return (
    typeof value === 'string' &&
    generationProviderIds.has(value as GenerationProviderId)
  );
}

function parsedUrl(value: string) {
  try {
    const parsed = new URL(value.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Generation provider URL must use HTTP(S)');
    }
    return parsed;
  } catch {
    throw new Error('Generation provider URL must be a valid HTTP(S) URL');
  }
}

function rootWithPath(value: string) {
  const parsed = parsedUrl(value);
  parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/+$/, '');
}

function originRoot(value: string) {
  return parsedUrl(value).origin;
}

function isApimartHost(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    apimartHosts.has(normalized) ||
    normalized.endsWith('.apimart.ai') ||
    normalized.includes('aistarslab')
  );
}

function isMiniMaxHost(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'api.minimax.chat' ||
    normalized.endsWith('.minimax.chat') ||
    normalized.endsWith('.minimaxi.com') ||
    normalized === 'minimaxi.com'
  );
}

function isRunningHubHost(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'runninghub.ai' ||
    normalized.endsWith('.runninghub.ai') ||
    normalized === 'runninghub.cn' ||
    normalized.endsWith('.runninghub.cn')
  );
}

export function resolveGenerationProvider(
  input: Pick<GenerationProviderRequest, 'provider' | 'kind' | 'baseUrl' | 'model'>,
): GenerationProviderId {
  if (isGenerationProviderId(input.provider)) return input.provider;
  if (input.kind !== 'video') return 'bytedance';

  const hostname = parsedUrl(input.baseUrl).hostname.toLowerCase();
  const model = input.model.toLowerCase();
  if (hostname === 'ark.cn-beijing.volces.com') return 'bytedance';
  if (isApimartHost(hostname)) return 'apimart';
  if (hostname === 'kwjm.com') return 'kwjm';
  if (isRunningHubHost(hostname)) return 'runninghub';
  if (isMiniMaxHost(hostname)) return 'minimax';
  if (/seedance|seed3d|hyper3d|seed-audio/i.test(model)) {
    return 'bytedance';
  }
  return 'unified';
}

function videoContent(input: GenerationProviderRequest) {
  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: input.prompt },
  ];
  for (const [index, image] of (input.images ?? []).slice(0, 10).entries()) {
    if (!image.trim()) continue;
    content.push({
      type: 'image_url',
      image_url: { url: image },
      role: index === 0 ? 'first_frame' : 'reference_image',
    });
  }
  for (const video of (input.videos ?? []).slice(0, 10)) {
    if (!video.trim()) continue;
    content.push({
      type: 'video_url',
      video_url: { url: video },
      role: 'reference_video',
    });
  }
  for (const audio of (input.audios ?? []).slice(0, 10)) {
    if (!audio.trim()) continue;
    content.push({
      type: 'audio_url',
      audio_url: { url: audio },
      role: 'reference_audio',
    });
  }
  return content;
}

function bytedanceBody(input: GenerationProviderRequest) {
  return {
    ...externalProviderParameters(input),
    model: input.model,
    content: videoContent(input),
    ...(input.kind === 'video'
      ? {
          duration: input.duration ?? 5,
          ratio: input.ratio ?? '16:9',
          resolution: String(input.resolution ?? '720P').toLowerCase(),
          watermark: false,
        }
      : {}),
  };
}

function apimartBody(input: GenerationProviderRequest) {
  const images = (input.images ?? []).filter((image) => image.trim());
  const videos = (input.videos ?? []).filter((video) => video.trim());
  const audios = (input.audios ?? []).filter((audio) => audio.trim());
  if (isH3VideoModel(input.model)) {
    const duration = Math.trunc(input.duration ?? 5);
    const framesMode = input.parameters?.miniMaxH3FramesMode === true;
    const validationError = validateH3VideoRequest({
      prompt: input.prompt,
      duration,
      images,
      videos,
      audios,
      framesMode,
    });
    if (validationError) throw new Error(validationError);
    const mode = h3VideoMode({
      images,
      videos,
      audios,
      framesMode,
    });
    return {
      ...externalProviderParameters(input),
      model: input.model,
      prompt: input.prompt,
      duration,
      resolution: h3OutputResolution(input.resolution),
      ...(mode === 'image-to-video'
        ? {
            first_frame_image: images[0],
            ...(images[1] ? { last_frame_image: images[1] } : {}),
          }
        : {
            aspect_ratio: h3VideoRatio(
              input.ratio,
              mode,
              images.length + videos.length + audios.length > 0,
            ),
            ...(images.length ? { image_urls: images.slice(0, 9) } : {}),
            ...(videos.length ? { video_urls: videos.slice(0, 3) } : {}),
            ...(audios.length ? { audio_urls: audios.slice(0, 3) } : {}),
          }),
      watermark: false,
    };
  }
  const settings =
    input.parameters &&
    typeof input.parameters.rhSeedance25Settings === 'object'
      ? generationProviderRecord(input.parameters.rhSeedance25Settings)
      : {};
  const seedance25 = /seedance[-_.\s]*2[-_.\s]*5/i.test(input.model);
  const providerSettings =
    input.parameters &&
    typeof input.parameters.videoProviderSettings === 'object'
      ? generationProviderRecord(input.parameters.videoProviderSettings)
      : {};
  const kling = /kling/i.test(input.model);
  const klingMultiShot =
    kling &&
    providerSettings.multiShotEnabled === true &&
    klingSupportsMultiShot(input.model);
  const klingMultiPrompt = normalizeKlingMultiPrompt(
    providerSettings.multiPrompt,
  );
  const klingElementList = normalizeKlingElementList(
    providerSettings.elementList,
  );
  const duration = input.duration ?? 5;
  const promptPlanError =
    kling && klingSupportsMultiShot(input.model)
      ? validateKlingPromptPlan({
          model: input.model,
          provider: 'apimart',
          duration,
          multiShotEnabled: providerSettings.multiShotEnabled === true,
          shotType:
            providerSettings.shotType === 'intelligence'
              ? 'intelligence'
              : 'customize',
          multiPrompt: providerSettings.multiPrompt,
        })
      : null;
  if (promptPlanError) throw new Error(promptPlanError);
  const keepOriginalSound = providerSettings.keepOriginalSound !== false;
  return {
    ...externalProviderParameters(input),
    model: input.model,
    prompt: input.prompt,
    duration,
    aspect_ratio: input.ratio ?? '16:9',
    resolution: String(input.resolution ?? '720P').toLowerCase(),
    ...(images.length ? { image_urls: images.slice(0, 9) } : {}),
    ...(videos.length
      ? kling
        ? {
            video_list: videos.slice(0, 1).map((video) => ({
              url: video,
              refer_type: 'base',
              keep_original_sound: keepOriginalSound ? 'yes' : 'no',
            })),
          }
        : { video_urls: videos.slice(0, 3) }
      : {}),
    ...(audios.length && !kling
      ? { audio_urls: audios.slice(0, 3) }
      : {}),
    ...(seedance25
      ? {
          generate_audio: settings.generateAudio !== false,
          return_last_frame: settings.returnLastFrame === true,
          ...(settings.outputFormat === 'mov'
            ? { output_format: 'mov' as const }
            : {}),
          ...(Number.isFinite(Number(settings.seed)) &&
          Number(settings.seed) >= -1
            ? { seed: Math.trunc(Number(settings.seed)) }
            : {}),
        }
      : {}),
    ...(kling
      ? {
          mode:
            providerSettings.klingMode === '4k'
              ? '4k'
              : providerSettings.klingMode === 'pro'
                ? 'pro'
                : 'std',
          ...(typeof providerSettings.negativePrompt === 'string' &&
          providerSettings.negativePrompt.trim()
            ? {
                negative_prompt:
                  providerSettings.negativePrompt.trim().slice(0, 200),
              }
            : {}),
          cfg_scale: Number.isFinite(Number(providerSettings.klingCfgScale))
            ? Math.max(
                0,
                Math.min(1, Number(providerSettings.klingCfgScale)),
              )
            : 0.5,
          ...(/kling[-_.\s]*(?:v2[-_.\s]*6|v3|omni|o3|video[-_.\s]*o3)/i.test(
            input.model,
          )
            ? { audio: providerSettings.soundEnabled === true }
            : {}),
          ...(klingMultiShot
            ? {
                multi_shot: true,
                shot_type:
                  providerSettings.shotType === 'intelligence'
                    ? 'intelligence'
                    : 'customize',
                ...(klingMultiPrompt.length
                  ? { multi_prompt: klingMultiPrompt }
                  : {}),
              }
            : {}),
          ...(klingElementList.length
            ? { element_list: klingElementList }
            : {}),
        }
      : {}),
  };
}

function unifiedBody(input: GenerationProviderRequest) {
  const images = (input.images ?? []).filter((image) => image.trim());
  const videos = (input.videos ?? []).filter((video) => video.trim());
  const audios = (input.audios ?? []).filter((audio) => audio.trim());
  const model = input.model.toLowerCase();
  const settings =
    input.parameters &&
    typeof input.parameters.rhSeedance25Settings === 'object'
      ? generationProviderRecord(input.parameters.rhSeedance25Settings)
      : {};
  const providerSettings =
    input.parameters &&
    typeof input.parameters.videoProviderSettings === 'object'
      ? generationProviderRecord(input.parameters.videoProviderSettings)
      : {};
  if (model.includes('sora')) {
    return {
      ...externalProviderParameters(input),
      model: input.model,
      prompt: input.prompt,
      aspect_ratio: input.ratio ?? '16:9',
      duration: String(input.duration ?? 5),
      ...(providerSettings.soraHd === true ? { hd: true } : {}),
      ...(images.length ? { images: images.slice(0, 4) } : {}),
    };
  }
  if (model.includes('veo')) {
    const framesMode = providerSettings.veoFramesMode === true;
    const multiRef = providerSettings.veoMultiRef === true;
    return {
      ...externalProviderParameters(input),
      model: input.model,
      prompt: input.prompt,
      duration: input.duration ?? 8,
      aspect_ratio: input.ratio ?? '16:9',
      enable_upsample: String(input.resolution ?? '720P') === '1080P',
      enhance_prompt: /[\u4e00-\u9fff]/.test(input.prompt),
      ...(multiRef && images.length
        ? { images: images.slice(0, 3) }
        : framesMode && images.length
          ? {
              first_frame: images[0],
              ...(images[1] ? { last_frame: images[1] } : {}),
            }
          : images[0]
            ? { image: images[0] }
            : {}),
    };
  }
  if (model.includes('hailuo') || model.includes('minimax')) {
    return {
      ...externalProviderParameters(input),
      model: input.model,
      prompt: input.prompt,
      resolution: input.resolution ?? '1080P',
      duration: input.duration ?? 6,
      ...(images.length
        ? images.length === 1
          ? { first_frame_image: images[0] }
          : { images: images.slice(0, 2) }
        : {}),
    };
  }
  return {
    ...externalProviderParameters(input),
    model: input.model,
    prompt: input.prompt,
    ratio: input.ratio ?? '16:9',
    resolution: input.resolution ?? '1080P',
    duration: input.duration ?? 6,
    ...(images.length ? { images: images.slice(0, 7) } : {}),
    ...(videos.length ? { videos: videos.slice(0, 3) } : {}),
    ...(audios.length ? { audios: audios.slice(0, 3) } : {}),
    ...(/seedance[-_.\s]*2[-_.\s]*5/i.test(input.model)
      ? {
          generate_audio: settings.generateAudio !== false,
          return_last_frame: settings.returnLastFrame === true,
          output_format:
            settings.outputFormat === 'mov' ? 'mov' : 'mp4',
          ...(Number.isFinite(Number(settings.seed)) &&
          Number(settings.seed) >= -1
            ? { seed: Math.trunc(Number(settings.seed)) }
            : {}),
        }
      : {}),
  };
}

function unifiedH3Body(input: GenerationProviderRequest) {
  const images = (input.images ?? []).filter((image) => image.trim());
  const videos = (input.videos ?? []).filter((video) => video.trim());
  const audios = (input.audios ?? []).filter((audio) => audio.trim());
  const framesMode = input.parameters?.miniMaxH3FramesMode === true;
  const duration = input.duration ?? 5;
  const validationError = validateH3VideoRequest({
    prompt: input.prompt,
    duration,
    images,
    videos,
    audios,
    framesMode,
  });
  if (validationError) throw new Error(validationError);
  const mode = h3VideoMode({
    images,
    videos,
    audios,
    framesMode,
  });
  return {
    model: input.model || 'MiniMax-H3',
    prompt: input.prompt,
    seconds: String(duration),
    resolution: '2k',
    aspect_ratio: h3VideoRatio(
      input.ratio,
      mode,
      images.length + videos.length + audios.length > 0,
    ),
    ...(images.length ? { imageUrls: images.slice(0, 9) } : {}),
    ...(videos.length ? { videoUrls: videos.slice(0, 3) } : {}),
    ...(audios.length ? { audioUrls: audios.slice(0, 3) } : {}),
  };
}

function minimaxBody(input: GenerationProviderRequest) {
  const images = (input.images ?? []).filter((image) => image.trim());
  return {
    ...externalProviderParameters(input),
    model: input.model,
    prompt: input.prompt,
    resolution: input.resolution ?? '1080P',
    duration: input.duration ?? 6,
    ...(images.length
      ? images.length === 1
        ? { first_frame_image: images[0] }
        : { images: images.slice(0, 2) }
      : {}),
  };
}

function kwjmCreatePath(input: GenerationProviderRequest) {
  const model = input.model.toLowerCase();
  if (model.includes('seedance-1-5')) return '/v1/videos/generations';
  if (model.includes('kw-video-v2') || model.includes('seedance')) {
    return '/api/v3/contents/generations/tasks';
  }
  return '/v2/video_generation';
}

function runningHubRoot(baseUrl: string) {
  const parsed = parsedUrl(baseUrl);
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return `${parsed.origin}/openapi/v2`;
  }
  return hostname === 'runninghub.ai' || hostname.endsWith('.runninghub.ai')
    ? 'https://www.runninghub.ai/openapi/v2'
    : 'https://www.runninghub.cn/openapi/v2';
}

function runningHubVideoMode(input: GenerationProviderRequest) {
  const imageCount = (input.images ?? []).filter((image) =>
    image.trim(),
  ).length;
  if (imageCount === 0) return 'text-to-video';
  if (imageCount <= 2) return 'image-to-video';
  return 'multimodal-to-video';
}

function runningHubCreateRequest(input: GenerationProviderRequest) {
  const root = runningHubRoot(input.baseUrl);
  const model = input.model.toLowerCase();
  const images = (input.images ?? []).filter((image) => image.trim());
  const videos = (input.videos ?? []).filter((video) => video.trim());
  const audios = (input.audios ?? []).filter((audio) => audio.trim());
  let mode = runningHubVideoMode(input);
  const commonResolution = String(input.resolution ?? '720P');
  const commonDuration = input.duration ?? 6;
  if (/seedance[-_.\s]*2[-_.\s]*5/i.test(input.model)) {
    if (images.length > 30 || videos.length > 10 || audios.length > 10) {
      throw new Error(
        'RunningHUB Seedance 2.5 supports at most 30 images, 10 videos, and 10 audio references',
      );
    }
    const framesMode = input.parameters?.seedanceFramesMode === true;
    mode =
      framesMode && images.length > 0 && images.length <= 2
        ? 'image-to-video'
        : images.length + videos.length + audios.length > 0
          ? 'multimodal-video'
          : 'text-to-video';
    if (
      mode === 'image-to-video' &&
      (images.length < 1 || images.length > 2 || videos.length || audios.length)
    ) {
      throw new Error(
        'RunningHUB Seedance 2.5 frame mode requires 1-2 images and no video/audio references',
      );
    }
    const resolution = String(input.resolution ?? '720P').toLowerCase();
    if (!['480p', '720p', '1080p', '2k', '4k'].includes(resolution)) {
      throw new Error(
        'RunningHUB Seedance 2.5 resolution must be 480P, 720P, 1080P, 2K, or 4K',
      );
    }
    if (commonDuration < 4 || commonDuration > 30) {
      throw new Error(
        'RunningHUB Seedance 2.5 duration must be between 4 and 30 seconds',
      );
    }
    const settings =
      input.parameters &&
      typeof input.parameters.rhSeedance25Settings === 'object'
        ? generationProviderRecord(input.parameters.rhSeedance25Settings)
        : {};
    const ratio =
      mode === 'image-to-video'
        ? 'adaptive'
        : ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16', '21:9'].includes(
              String(input.ratio ?? '16:9'),
            )
          ? String(input.ratio ?? '16:9')
          : '16:9';
    const common = {
      prompt:
        mode === 'image-to-video'
          ? input.prompt.trim() || null
          : input.prompt.trim(),
      resolution,
      duration: String(commonDuration),
      generateAudio: settings.generateAudio !== false,
      ratio,
      returnLastFrame: settings.returnLastFrame === true,
      bitrateMode: settings.bitrateMode === 'high' ? 'high' : 'standard',
      seed: Number.isFinite(Number(settings.seed))
        ? Math.trunc(Number(settings.seed))
        : -1,
      outputFormat: settings.outputFormat === 'mov' ? 'mov' : 'mp4',
    };
    const body =
      mode === 'text-to-video'
        ? { ...common, webSearch: settings.webSearch === true }
        : mode === 'image-to-video'
          ? {
              ...common,
              firstFrameUrl: images[0],
              ...(images[1] ? { lastFrameUrl: images[1] } : {}),
              realPersonMode: settings.realPersonMode !== false,
              ...(settings.realPersonMode !== false
                ? { conversionSlots: ['all'] }
                : {}),
            }
          : {
              ...common,
              imageUrls: images,
              videoUrls: videos,
              audioUrls: audios,
              realPersonMode: settings.realPersonMode !== false,
              ...(settings.realPersonMode !== false
                ? { conversionSlots: ['all'] }
                : {}),
            };
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/bytedance/seedance-2.5-token/${mode}`,
      body,
    };
  }
  if (isVeoVideoModel(input.model)) {
    const providerSettings =
      input.parameters &&
      typeof input.parameters.videoProviderSettings === 'object'
        ? generationProviderRecord(input.parameters.videoProviderSettings)
        : {};
    const rhChannel = normalizeRunningHubVeoChannel(
      providerSettings.rhChannel,
    );
    const mode = runningHubVeoMode({
      model: input.model,
      rhChannel,
      imageCount: images.length,
      framesMode: providerSettings.veoFramesMode === true,
      multiReference: providerSettings.veoMultiRef === true,
    });
    const validationError = validateRunningHubVeoRequest({
      model: input.model,
      mode,
      imageCount: images.length,
    });
    if (validationError) throw new Error(validationError);
    const route = runningHubVeoRoute({
      model: input.model,
      rhChannel,
      mode,
    });
    const resolution = String(input.resolution ?? '720P').toLowerCase();
    const ratio = input.ratio ?? '16:9';
    const lite = /veo[-_.\s]*3[-_.\s]*1[-_.\s]*lite/i.test(input.model);
    const negativePrompt =
      typeof providerSettings.negativePrompt === 'string'
        ? providerSettings.negativePrompt.trim()
        : '';
    const seed = Number(providerSettings.seed);
    const liteExtras = {
      ...(negativePrompt ? { negativePrompt } : {}),
      ...(Number.isFinite(seed) && seed >= 0
        ? { seed: Math.trunc(seed) }
        : {}),
    };
    const body = lite
      ? mode === 'start-end-to-video'
        ? {
            prompt: input.prompt,
            firstImageUrl: images[0],
            ...(images[1] ? { lastImageUrl: images[1] } : {}),
            aspectRatio: ratio,
            resolution,
            ...liteExtras,
          }
        : mode === 'image-to-video'
          ? {
              prompt: input.prompt,
              imageUrl: images[0],
              aspectRatio: ratio,
              resolution,
              ...liteExtras,
            }
          : {
              prompt: input.prompt,
              aspectRatio: ratio,
              resolution,
              ...liteExtras,
            }
      : mode === 'reference-to-video'
        ? {
            prompt: input.prompt,
            imageUrls: images.slice(0, 3),
            negativePrompt: null,
            seed: null,
            aspectRatio: ratio,
            resolution,
            generateAudio: false,
          }
        : mode === 'start-end-to-video'
          ? {
              prompt: input.prompt,
              firstFrameUrl: images[0],
              ...(images[1] ? { lastFrameUrl: images[1] } : {}),
              aspectRatio: ratio,
              duration: '8',
              resolution,
            }
          : mode === 'image-to-video'
            ? {
                prompt: input.prompt,
                imageUrls: images.slice(0, 2),
                aspectRatio: ratio,
                duration: '8',
                resolution,
              }
            : {
                prompt: input.prompt,
                aspectRatio: ratio,
                duration: '8',
                resolution,
              };
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/${route.slug}/${route.action}`,
      body,
    };
  }
  if (/kling[-_.\s]*v2[-_.\s]*6/i.test(input.model)) {
    const providerSettings =
      input.parameters &&
      typeof input.parameters.videoProviderSettings === 'object'
        ? generationProviderRecord(input.parameters.videoProviderSettings)
        : {};
    const motionTransfer =
      providerSettings.motionTransferMode === true;
    const duration = Math.trunc(
      !Number.isFinite(Number(input.duration)) ||
        Number(input.duration) <= 0
        ? 5
        : Number(input.duration),
    );
    if (motionTransfer) {
      if (images.length !== 1 || videos.length !== 1) {
        throw new Error(
          'RunningHUB Kling 2.6 motion transfer requires exactly one image and one video',
        );
      }
      const mode =
        String(input.resolution ?? '1080P').toUpperCase() === '720P'
          ? 'std'
          : 'pro';
      const orientation =
        providerSettings.motionTransferOrientation === 'image'
          ? 'image'
          : 'video';
      const keepOriginalSound =
        providerSettings.keepOriginalSound !== false;
      return {
        provider: 'runninghub' as const,
        method: 'POST' as const,
        url: `${root}/run/ai-app/2051369386610573314`,
        body: {
          nodeInfoList: [
            {
              nodeId: '3',
              fieldName: 'image',
              fieldValue: images[0],
            },
            {
              nodeId: '5',
              fieldName: 'file',
              fieldValue: videos[0],
            },
            {
              nodeId: '11',
              fieldName: 'text',
              fieldValue: input.prompt.trim(),
            },
            {
              nodeId: '2',
              fieldName: 'mode',
              fieldValue: mode,
            },
            {
              nodeId: '2',
              fieldName: 'keep_original_sound',
              fieldValue: keepOriginalSound ? 'yes' : 'no',
            },
            {
              nodeId: '2',
              fieldName: 'character_orientation',
              fieldValue: orientation,
            },
          ],
          instanceType: 'default',
          usePersonalQueue: 'false',
        },
      };
    }
    if (providerSettings.klingMode === 'pro') {
      const negativePrompt =
        typeof providerSettings.negativePrompt === 'string' &&
        providerSettings.negativePrompt.trim()
          ? providerSettings.negativePrompt.trim().slice(0, 200)
          : null;
      return {
        provider: 'runninghub' as const,
        method: 'POST' as const,
        url: `${root}/kling-v2.6-pro/${
          images.length > 0 ? 'image-to-video' : 'text-to-video'
        }`,
        body: {
          prompt: input.prompt,
          negativePrompt,
          sound:
            providerSettings.soundEnabled === true ? 'true' : 'false',
          duration: String(duration),
          ...(images[0] ? { imageUrl: images[0] } : {}),
        },
      };
    }
  }
  if (model.includes('minimax-h3') || model.includes('hailuo-h3')) {
    const framesMode = input.parameters?.miniMaxH3FramesMode === true;
    const duration = input.duration ?? 5;
    const validationError = validateH3VideoRequest({
      prompt: input.prompt,
      duration,
      images,
      videos,
      audios,
      framesMode,
    });
    if (validationError) throw new Error(validationError);
    const h3Mode = h3VideoMode({
      images,
      videos,
      audios,
      framesMode,
    });
    mode = h3Mode;
    const resolution = h3OutputResolution(input.resolution);
    const ratio = h3VideoRatio(
      input.ratio,
      h3Mode,
      images.length + videos.length + audios.length > 0,
    );
    const body =
      mode === 'text-to-video'
        ? {
            prompt: input.prompt,
            resolution,
            duration: String(duration),
            ratio,
          }
        : mode === 'image-to-video'
          ? {
              prompt: input.prompt,
              firstFrameUrl: images[0],
              ...(images[1] ? { lastFrameUrl: images[1] } : {}),
              resolution,
              duration: String(duration),
            }
          : {
              prompt: input.prompt,
              imageUrls: images.slice(0, 9),
              videoUrls: videos.slice(0, 3),
              audioUrls: audios.slice(0, 3),
              resolution,
              duration: String(duration),
              ratio,
            };
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/minimax/hailuo-h3/${mode}`,
      body,
    };
  }
  if (model.includes('omni')) {
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/gemini-omni-flash/${mode}`,
      body: {
        prompt: input.prompt,
        resolution: String(input.resolution ?? '720P').toLowerCase(),
        aspectRatio: input.ratio === '9:16' ? '9:16' : '16:9',
        ...(mode === 'text-to-video'
          ? { duration: String(commonDuration) }
          : { imageUrls: images.slice(0, 3) }),
      },
    };
  }
  if (model.includes('grok')) {
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/rhart-video-g/${mode === 'text-to-video' ? mode : 'image-to-video'}`,
      body: {
        prompt: input.prompt,
        aspectRatio: input.ratio ?? '16:9',
        resolution: String(input.resolution ?? '720P').toLowerCase(),
        duration: commonDuration,
        ...(images.length ? { imageUrls: images.slice(0, 7) } : {}),
      },
    };
  }
  if (model.includes('wan')) {
    const wanMode =
      images.length > 2 ? 'reference-to-video' : 'image-to-video';
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/alibaba/${input.model}/${wanMode}`,
      body: {
        prompt: input.prompt,
        imageUrls: images.slice(0, 10),
        aspectRatio: input.ratio ?? '16:9',
        resolution: commonResolution,
        duration: String(commonDuration),
      },
    };
  }
  if (model.includes('kling') && /(?:^|[-_.\s])o3(?:$|[-_.\s])/i.test(model)) {
    const providerSettings =
      input.parameters &&
      typeof input.parameters.videoProviderSettings === 'object'
        ? generationProviderRecord(input.parameters.videoProviderSettings)
        : {};
    const duration = Math.max(
      3,
      Math.min(15, Math.trunc(input.duration ?? 5)),
    );
    const promptPlanError = validateKlingPromptPlan({
      model: input.model,
      provider: 'runninghub',
      duration,
      multiShotEnabled: providerSettings.multiShotEnabled === true,
      shotType:
        providerSettings.shotType === 'intelligence'
          ? 'intelligence'
          : 'customize',
      multiPrompt: providerSettings.multiPrompt,
    });
    if (promptPlanError) throw new Error(promptPlanError);
    const tier =
      providerSettings.klingMode === '4k'
        ? '4k'
        : providerSettings.klingMode === 'pro'
          ? 'pro'
          : 'std';
    const referenceMode =
      tier === '4k' &&
      (providerSettings.klingReferenceMode === true ||
        videos.length > 0 ||
        images.length > 2);
    const action =
      referenceMode
        ? 'reference-to-video'
        : images.length > 0
          ? 'image-to-video'
          : 'text-to-video';
    const multiPrompt = normalizeKlingMultiPrompt(
      providerSettings.multiPrompt,
    );
    const elementList = normalizeKlingElementList(
      providerSettings.elementList,
    );
    const body: Record<string, unknown> = {
      prompt: input.prompt,
      duration,
      sound: providerSettings.soundEnabled === true,
      shotType:
        providerSettings.shotType === 'intelligence'
          ? 'intelligence'
          : 'customize',
      ...(tier !== '4k'
        ? { multiShot: providerSettings.multiShotEnabled === true }
        : {}),
      ...(!images.length || referenceMode
        ? { aspectRatio: input.ratio ?? '16:9' }
        : {}),
      ...(multiPrompt.length ? { multiPrompt } : {}),
      ...(elementList.length ? { elementList } : {}),
    };
    if (referenceMode) {
      body.imageUrls = images.slice(0, videos.length > 0 ? 4 : 7);
      if (videos[0]) {
        body.videoUrl = videos[0];
        body.keepOriginalSound =
          providerSettings.keepOriginalSound !== false;
      }
    } else if (images.length > 0) {
      body.firstImageUrl = images[0];
      if (images[1]) body.lastImageUrl = images[1];
    }
    return {
      provider: 'runninghub' as const,
      method: 'POST' as const,
      url: `${root}/kling-video-o3-${tier}/${action}`,
      body,
    };
  }
  throw new Error(
    `RunningHUB video model ${input.model} does not have a verified adapter contract`,
  );
}

export function buildGenerationCreateRequest(
  input: GenerationProviderRequest,
): GenerationProviderHttpRequest {
  const provider = resolveGenerationProvider(input);
  if (provider === 'bytedance') {
    return {
      provider,
      method: 'POST',
      url: `${originRoot(input.baseUrl)}/api/v3/contents/generations/tasks`,
      body: bytedanceBody(input),
    };
  }
  if (provider === 'apimart') {
    return {
      provider,
      method: 'POST',
      url: `${rootWithPath(input.baseUrl)}/v1/videos/generations`,
      body: apimartBody(input),
    };
  }
  if (provider === 'minimax') {
    return {
      provider,
      method: 'POST',
      url: `${rootWithPath(input.baseUrl)
        .replace(/\/v1$/i, '')
        .replace(/\/minimax$/i, '')}/minimax/v1/video_generation`,
      body: minimaxBody(input),
    };
  }
  if (provider === 'kwjm') {
    return {
      provider,
      method: 'POST',
      url: `${originRoot(input.baseUrl)}${kwjmCreatePath(input)}`,
      body: bytedanceBody(input),
    };
  }
  if (provider === 'runninghub') {
    return runningHubCreateRequest(input);
  }
  if (provider === 'unified' && isH3VideoModel(input.model)) {
    return {
      provider,
      method: 'POST',
      url: `${rootWithPath(input.baseUrl)}/v1/videos`,
      body: unifiedH3Body(input),
      bodyFormat: 'multipart',
    };
  }
  return {
    provider,
    method: 'POST',
    url: `${rootWithPath(input.baseUrl)}/v2/videos/generations`,
    body: unifiedBody(input),
  };
}

export function buildGenerationStatusRequest(input: {
  provider?: GenerationProviderId;
  kind: GenerationProviderKind;
  baseUrl: string;
  model: string;
  taskId: string;
}): GenerationProviderHttpRequest {
  const provider = resolveGenerationProvider(input);
  const taskId = encodeURIComponent(input.taskId);
  if (provider === 'bytedance') {
    return {
      provider,
      method: 'GET',
      url: `${originRoot(input.baseUrl)}/api/v3/contents/generations/tasks/${taskId}`,
    };
  }
  if (provider === 'apimart') {
    return {
      provider,
      method: 'GET',
      url: `${rootWithPath(input.baseUrl)}/v1/tasks/${taskId}?language=zh`,
    };
  }
  if (provider === 'minimax') {
    return {
      provider,
      method: 'GET',
      url: `${rootWithPath(input.baseUrl)
        .replace(/\/v1$/i, '')
        .replace(/\/minimax$/i, '')}/minimax/v1/query/video_generation?task_id=${taskId}`,
    };
  }
  if (provider === 'kwjm') {
    const model = input.model.toLowerCase();
    const path = model.includes('seedance-1-5')
      ? `/v1/videos/generations/${taskId}`
      : model.includes('kw-video-v2') || model.includes('seedance')
        ? `/api/v3/contents/generations/tasks/${taskId}`
        : model.includes('wan')
          ? `/api/v1/tasks/${taskId}`
          : `/v2/query/video_generation/${taskId}`;
    return {
      provider,
      method: 'GET',
      url: `${originRoot(input.baseUrl)}${path}`,
    };
  }
  if (provider === 'runninghub') {
    return {
      provider,
      method: 'POST',
      url: `${runningHubRoot(input.baseUrl)}/query`,
      body: { taskId: input.taskId },
    };
  }
  if (provider === 'unified' && isH3VideoModel(input.model)) {
    return {
      provider,
      method: 'GET',
      url: `${rootWithPath(input.baseUrl)}/v1/videos/${taskId}`,
    };
  }
  return {
    provider,
    method: 'GET',
    url: `${rootWithPath(input.baseUrl)}/v2/videos/generations/${taskId}`,
  };
}

export function buildGenerationCancelRequest(input: {
  provider?: GenerationProviderId;
  kind: GenerationProviderKind;
  baseUrl: string;
  model: string;
  taskId: string;
}): GenerationProviderHttpRequest | null {
  const provider = resolveGenerationProvider(input);
  if (provider !== 'bytedance') return null;
  return {
    provider,
    method: 'DELETE',
    url: `${originRoot(input.baseUrl)}/api/v3/contents/generations/tasks/${encodeURIComponent(input.taskId)}`,
  };
}

export function generationProviderRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function externalProviderParameters(input: GenerationProviderRequest) {
  const {
    seedanceFramesMode: _seedanceFramesMode,
    miniMaxH3FramesMode: _miniMaxH3FramesMode,
    rhSeedance25Settings: _rhSeedance25Settings,
    videoProviderSettings: _videoProviderSettings,
    ...external
  } = input.parameters ?? {};
  return external;
}

function firstRecord(...values: unknown[]) {
  for (const value of values) {
    const record = generationProviderRecord(value);
    if (Object.keys(record).length > 0) return record;
  }
  return {};
}

export function extractGenerationTaskId(payload: unknown) {
  const root = generationProviderRecord(payload);
  const data = generationProviderRecord(root.data);
  const result = generationProviderRecord(root.result);
  return String(
    root.id ??
      root.task_id ??
      root.taskId ??
      root.jobId ??
      data.id ??
      data.task_id ??
      data.taskId ??
      result.id ??
      '',
  ).trim();
}

export function extractGenerationOutputUrl(payload: unknown) {
  const root = generationProviderRecord(payload);
  const data = generationProviderRecord(root.data);
  const result = generationProviderRecord(root.result);
  const dataResult = generationProviderRecord(data.result);
  const content = generationProviderRecord(root.content);
  const dataContent = generationProviderRecord(data.content);
  const videos = [
    root.videos,
    root.results,
    root.output,
    data.output,
    data.videos,
    data.results,
    result.videos,
    dataResult.videos,
  ];
  const direct = [
    root.video_url,
    root.videoUrl,
    root.url,
    root.output_url,
    root.result_url,
    root.resultUrl,
    data.video_url,
    data.videoUrl,
    data.url,
    data.output_url,
    data.result_url,
    data.resultUrl,
    result.video_url,
    result.url,
    content.file_url,
    content.video_url,
    content.videoUrl,
    content.url,
    dataContent.file_url,
    dataContent.video_url,
    dataContent.videoUrl,
    dataContent.url,
  ];
  for (const value of direct) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  const candidates: Array<{ url: string; outputType?: string }> = [];
  for (const value of videos) {
    if (typeof value === 'string' && value.trim()) {
      candidates.push({ url: value.trim() });
      continue;
    }
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) {
        candidates.push({ url: item.trim() });
        continue;
      }
      const record = generationProviderRecord(item);
      const url =
        record.url ??
        record.video_url ??
        record.videoUrl ??
        record.result_url ??
        record.resultUrl;
      if (typeof url === 'string' && url.trim()) {
        candidates.push({
          url: url.trim(),
          outputType:
            typeof record.outputType === 'string'
              ? record.outputType.toLowerCase()
              : undefined,
        });
      }
    }
  }
  const preferredVideo = candidates.find(
    (candidate) =>
      (candidate.outputType &&
        /^(mp4|mov|webm|mkv|m4v|avi|video)$/.test(
          candidate.outputType,
        )) ||
      /\.(mp4|mov|webm|mkv|m4v|avi)(?:[?#]|$)/i.test(candidate.url),
  );
  if (preferredVideo) return preferredVideo.url;
  if (candidates[0]) return candidates[0].url;
  return undefined;
}

export function extractGenerationProviderError(payload: unknown) {
  const root = generationProviderRecord(payload);
  const data = generationProviderRecord(root.data);
  const error = root.error ?? data.error;
  if (typeof error === 'string' && error.trim()) return error.trim();
  const errorRecord = generationProviderRecord(error);
  const message =
    errorRecord.message ??
    errorRecord.msg ??
    root.message ??
    root.msg ??
    data.message ??
    data.msg;
  return typeof message === 'string' && message.trim()
    ? message.trim()
    : undefined;
}

export function normalizeGenerationProviderStatus(
  value: unknown,
): GenerationProviderStatus {
  const status = String(value ?? '').trim().toLowerCase();
  if (['success', 'succeeded', 'completed', 'done', 'finished'].includes(status)) {
    return 'succeeded';
  }
  if (['failed', 'failure', 'error'].includes(status)) return 'failed';
  if (['cancelled', 'canceled'].includes(status)) return 'cancelled';
  if (status === 'expired') return 'expired';
  if (['queued', 'submitted', 'pending'].includes(status)) return 'queued';
  return 'running';
}

const kwjmKnownStatuses = new Set([
  'failed',
  'expired',
  'cancelled',
  'canceled',
  'succeeded',
  'completed',
  'success',
  'queued',
  'running',
  'pending',
  'processing',
]);

export function extractGenerationProviderRawStatus(payload: unknown) {
  const root = generationProviderRecord(payload);
  const data = generationProviderRecord(root.data);
  const result = generationProviderRecord(root.result);
  const nested = firstRecord(data.result, result.data);
  const value =
    root.status ??
    data.status ??
    result.status ??
    nested.status ??
    root.state ??
    data.state;
  return String(value ?? '').trim().toLowerCase() || undefined;
}

export function normalizeGenerationProviderStatusPayload(
  payload: unknown,
  options: { provider?: GenerationProviderId } = {},
) {
  const root = generationProviderRecord(payload);
  const data = generationProviderRecord(root.data);
  const rawStatus = extractGenerationProviderRawStatus(payload);
  if (
    options.provider === 'kwjm' &&
    (!rawStatus || !kwjmKnownStatuses.has(rawStatus))
  ) {
    throw new Error(
      `开物基模返回未知任务状态：${rawStatus || '空'}`,
    );
  }
  const fileUrl = extractGenerationOutputUrl(payload);
  return {
    status:
      fileUrl && !rawStatus
        ? ('succeeded' as const)
        : normalizeGenerationProviderStatus(rawStatus),
    fileUrl,
    fileFormat: String(
      root.fileformat ??
        root.file_format ??
        data.fileformat ??
        data.file_format ??
        '',
    ).trim() || undefined,
    error: extractGenerationProviderError(payload),
  };
}
