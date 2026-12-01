import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import {
  buildGenerationCancelRequest,
  buildGenerationCreateRequest,
  buildGenerationStatusRequest,
  extractGenerationOutputUrl,
  extractGenerationTaskId,
  generationProviderCapabilities,
  generationProviderPollingPolicy,
  normalizeGenerationProviderStatusPayload,
  resolveGenerationProvider,
} from '@/lib/generation-provider';

const common = {
  kind: 'video' as const,
  prompt: 'A precise camera move',
  images: ['data:image/png;base64,cG5n'],
  duration: 6,
  ratio: '16:9',
  resolution: '1080P',
};

test('builds the reference ByteDance, APIMart, unified, MiniMax, and KWJM contracts', () => {
  expect(
    resolveGenerationProvider({
      ...common,
      baseUrl: 'https://ark.cn-beijing.volces.com',
      model: 'doubao-seedance-2-0-260128',
    }),
  ).toBe('bytedance');
  const bytedance = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ark.cn-beijing.volces.com',
    model: 'doubao-seedance-2-0-260128',
  });
  expect(bytedance).toMatchObject({
    provider: 'bytedance',
    url: 'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks',
    body: {
      model: 'doubao-seedance-2-0-260128',
      duration: 6,
      ratio: '16:9',
      resolution: '1080p',
    },
  });

  const apimart = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://apimart.ai',
    model: 'doubao-seedance-2.5',
  });
  expect(apimart).toMatchObject({
    provider: 'apimart',
    url: 'https://apimart.ai/v1/videos/generations',
    body: {
      model: 'doubao-seedance-2.5',
      prompt: 'A precise camera move',
      duration: 6,
      aspect_ratio: '16:9',
      resolution: '1080p',
      image_urls: ['data:image/png;base64,cG5n'],
    },
  });
  expect(
    buildGenerationStatusRequest({
      ...common,
      baseUrl: 'https://apimart.ai',
      model: 'doubao-seedance-2.5',
      taskId: 'task/apimart',
    }),
  ).toMatchObject({
    provider: 'apimart',
    url: 'https://apimart.ai/v1/tasks/task%2Fapimart?language=zh',
  });
  expect(
    buildGenerationCancelRequest({
      baseUrl: 'https://ark.cn-beijing.volces.com',
      kind: 'video',
      model: 'doubao-seedance-2-0-260128',
      taskId: 'cancel/task',
    }),
  ).toMatchObject({
    provider: 'bytedance',
    method: 'DELETE',
    url: 'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/cancel%2Ftask',
  });
  expect(
    buildGenerationCancelRequest({
      baseUrl: 'https://apimart.ai',
      kind: 'video',
      model: 'doubao-seedance-2.5',
      taskId: 'unsupported',
    }),
  ).toBeNull();

  const unified = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ai.comfly.org',
    model: 'grok-video-3',
  });
  expect(unified).toMatchObject({
    provider: 'unified',
    url: 'https://ai.comfly.org/v2/videos/generations',
    body: {
      model: 'grok-video-3',
      ratio: '16:9',
      resolution: '1080P',
      duration: 6,
    },
  });
  const sora = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ai.comfly.org',
    model: 'sora-2',
    parameters: {
      videoProviderSettings: { soraHd: true },
    },
  });
  expect(sora).toMatchObject({
    provider: 'unified',
    body: {
      model: 'sora-2',
      hd: true,
    },
  });
  expect(sora.body).not.toHaveProperty('videoProviderSettings');

  const veoFrames = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ai.comfly.org',
    model: 'veo3.1',
    images: [
      'https://files.example/first.png',
      'https://files.example/last.png',
    ],
    parameters: {
      videoProviderSettings: {
        veoFramesMode: true,
        veoMultiRef: false,
      },
    },
  });
  expect(veoFrames.body).toMatchObject({
    first_frame: 'https://files.example/first.png',
    last_frame: 'https://files.example/last.png',
    enhance_prompt: false,
  });
  const veoMulti = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ai.comfly.org',
    model: 'veo3.1',
    images: [
      'https://files.example/one.png',
      'https://files.example/two.png',
    ],
    parameters: {
      videoProviderSettings: {
        veoFramesMode: false,
        veoMultiRef: true,
      },
    },
  });
  expect(veoMulti.body).toMatchObject({
    images: [
      'https://files.example/one.png',
      'https://files.example/two.png',
    ],
  });
  const runningHubVeoLite = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'veo3.1-lite',
    images: [
      'https://files.example/veo-first.png',
      'https://files.example/veo-last.png',
    ],
    duration: 8,
    ratio: '16:9',
    resolution: '1080P',
    parameters: {
      videoProviderSettings: {
        rhChannel: 'official-ultra',
        veoFramesMode: true,
        negativePrompt: 'text overlays, flicker',
        seed: 42,
      },
    },
  });
  expect(runningHubVeoLite).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/rhart-video-v3.1-lite-official/start-end-to-video',
    body: {
      prompt: 'A precise camera move',
      firstImageUrl: 'https://files.example/veo-first.png',
      lastImageUrl: 'https://files.example/veo-last.png',
      aspectRatio: '16:9',
      resolution: '1080p',
      negativePrompt: 'text overlays, flicker',
      seed: 42,
    },
  });
  expect(() =>
    buildGenerationCreateRequest({
      ...common,
      baseUrl: 'https://www.runninghub.cn',
      model: 'veo3.1-lite',
      images: ['https://files.example/reference.png'],
      parameters: {
        videoProviderSettings: {
          veoMultiRef: true,
        },
      },
    }),
  ).toThrow(/does not support multi-reference video/);
  const runningHubVeoReference = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'veo3.1-fast',
    images: [
      'https://files.example/veo-one.png',
      'https://files.example/veo-two.png',
      'https://files.example/veo-three.png',
    ],
    parameters: {
      videoProviderSettings: {
        rhChannel: 'standard',
        veoMultiRef: true,
      },
    },
  });
  expect(runningHubVeoReference).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/rhart-video-v3.1-pro-official/reference-to-video',
    body: {
      imageUrls: [
        'https://files.example/veo-one.png',
        'https://files.example/veo-two.png',
        'https://files.example/veo-three.png',
      ],
      negativePrompt: null,
      seed: null,
      generateAudio: false,
    },
  });
  const runningHubVeoOfficial = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'veo3.1-fast',
    images: [],
    parameters: {
      videoProviderSettings: {
        rhChannel: 'official',
      },
    },
  });
  expect(runningHubVeoOfficial).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/rhart-video-v3.1-fast-official/text-to-video',
    body: {
      duration: '8',
      aspectRatio: '16:9',
      resolution: '1080p',
    },
  });
  const kling = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://apimart.ai',
    model: 'kling-v3',
    videos: ['https://files.example/motion.mp4'],
    parameters: {
      videoProviderSettings: {
        klingMode: 'pro',
        negativePrompt: 'blurry, duplicate limbs',
        klingCfgScale: 0.72,
        soundEnabled: true,
        multiShotEnabled: true,
        shotType: 'customize',
        multiPrompt: [
          { prompt: 'Wide establishing shot', duration: 2 },
          { prompt: 'Close-up reaction', duration: 4 },
        ],
        elementList: [{ element_id: 'element-hero' }],
        keepOriginalSound: false,
      },
    },
  });
  expect(kling.body).toMatchObject({
    model: 'kling-v3',
    mode: 'pro',
    negative_prompt: 'blurry, duplicate limbs',
    cfg_scale: 0.72,
    audio: true,
    multi_shot: true,
    shot_type: 'customize',
    multi_prompt: [
      { prompt: 'Wide establishing shot', duration: 2 },
      { prompt: 'Close-up reaction', duration: 4 },
    ],
    element_list: [{ element_id: 'element-hero' }],
    video_list: [
      {
        url: 'https://files.example/motion.mp4',
        refer_type: 'base',
        keep_original_sound: 'no',
      },
    ],
  });
  expect(() =>
    buildGenerationCreateRequest({
      ...common,
      baseUrl: 'https://apimart.ai',
      model: 'kling-v3',
      parameters: {
        videoProviderSettings: {
          multiShotEnabled: true,
          shotType: 'customize',
          multiPrompt: [
            { prompt: 'Short shot', duration: 2 },
            { prompt: 'Still short', duration: 3 },
          ],
        },
      },
    }),
  ).toThrow(/must total 6 seconds/);

  const runningHubKling = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'kling-video-o3',
    images: [
      'https://files.example/first.png',
      'https://files.example/last.png',
    ],
    videos: ['https://files.example/reference.mp4'],
    parameters: {
      videoProviderSettings: {
        klingMode: '4k',
        klingReferenceMode: true,
        soundEnabled: true,
        multiShotEnabled: true,
        shotType: 'intelligence',
        multiPrompt: [
          { prompt: 'Reference-driven shot', duration: 3 },
          { prompt: 'Action continuation', duration: 3 },
        ],
        elementList: [{ element_id: 'element-hero' }],
        keepOriginalSound: true,
      },
    },
  });
  expect(runningHubKling).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/kling-video-o3-4k/reference-to-video',
    body: {
      duration: 6,
      sound: true,
      shotType: 'intelligence',
      aspectRatio: '16:9',
      multiPrompt: [
        { prompt: 'Reference-driven shot', duration: 3 },
        { prompt: 'Action continuation', duration: 3 },
      ],
      elementList: [{ element_id: 'element-hero' }],
      imageUrls: [
        'https://files.example/first.png',
        'https://files.example/last.png',
      ],
      videoUrl: 'https://files.example/reference.mp4',
      keepOriginalSound: true,
    },
  });

  const runningHubKlingMotion = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'kling-v2-6',
    images: ['https://files.example/person.png'],
    videos: ['https://files.example/motion.mp4'],
    duration: 10,
    ratio: '16:9',
    resolution: '720P',
    parameters: {
      videoProviderSettings: {
        motionTransferMode: true,
        motionTransferOrientation: 'image',
        keepOriginalSound: false,
      },
    },
  });
  expect(runningHubKlingMotion).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/run/ai-app/2051369386610573314',
    body: {
      nodeInfoList: [
        {
          nodeId: '3',
          fieldName: 'image',
          fieldValue: 'https://files.example/person.png',
        },
        {
          nodeId: '5',
          fieldName: 'file',
          fieldValue: 'https://files.example/motion.mp4',
        },
        {
          nodeId: '11',
          fieldName: 'text',
          fieldValue: 'A precise camera move',
        },
        {
          nodeId: '2',
          fieldName: 'mode',
          fieldValue: 'std',
        },
        {
          nodeId: '2',
          fieldName: 'keep_original_sound',
          fieldValue: 'no',
        },
        {
          nodeId: '2',
          fieldName: 'character_orientation',
          fieldValue: 'image',
        },
      ],
      instanceType: 'default',
      usePersonalQueue: 'false',
    },
  });
  const runningHubKling26Pro = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.cn',
    model: 'kling-v2-6',
    images: ['https://files.example/person.png'],
    duration: 10,
    parameters: {
      videoProviderSettings: {
        klingMode: 'pro',
        negativePrompt: 'blurry',
        soundEnabled: true,
      },
    },
  });
  expect(runningHubKling26Pro).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.cn/openapi/v2/kling-v2.6-pro/image-to-video',
    body: {
      prompt: 'A precise camera move',
      negativePrompt: 'blurry',
      sound: 'true',
      duration: '10',
      imageUrl: 'https://files.example/person.png',
    },
  });

  const apimartH3 = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://apimart.ai',
    model: 'MiniMax-H3',
    images: [
      'https://files.example/reference-one.png',
      'https://files.example/reference-two.png',
    ],
    videos: ['https://files.example/reference.mp4'],
    audios: ['https://files.example/reference.mp3'],
    duration: 6,
    ratio: 'Auto',
    resolution: '1080P',
  });
  expect(apimartH3).toMatchObject({
    provider: 'apimart',
    url: 'https://apimart.ai/v1/videos/generations',
    body: {
      model: 'MiniMax-H3',
      duration: 6,
      resolution: '2K',
      aspect_ratio: 'adaptive',
      image_urls: [
        'https://files.example/reference-one.png',
        'https://files.example/reference-two.png',
      ],
      video_urls: ['https://files.example/reference.mp4'],
      audio_urls: ['https://files.example/reference.mp3'],
      watermark: false,
    },
  });
  const apimartH3Frames = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://apimart.ai',
    model: 'MiniMax-H3',
    images: [
      'https://files.example/first.png',
      'https://files.example/last.png',
    ],
    videos: [],
    audios: [],
    duration: 5,
    parameters: {
      miniMaxH3FramesMode: true,
    },
  });
  expect(apimartH3Frames.body).toMatchObject({
    first_frame_image: 'https://files.example/first.png',
    last_frame_image: 'https://files.example/last.png',
    resolution: '2K',
  });
  expect(apimartH3Frames.body).not.toHaveProperty('aspect_ratio');
  expect(() =>
    buildGenerationCreateRequest({
      ...common,
      baseUrl: 'https://apimart.ai',
      model: 'MiniMax-H3',
      duration: 4,
    }),
  ).toThrow(/between 5 and 15 seconds/);

  const unifiedH3 = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://ai.comfly.org',
    model: 'MiniMax-H3',
    images: ['https://files.example/image.png'],
    videos: ['https://files.example/video.mp4'],
    audios: ['https://files.example/audio.mp3'],
    duration: 8,
    ratio: '9:16',
    resolution: '768P',
  });
  expect(unifiedH3).toMatchObject({
    provider: 'unified',
    url: 'https://ai.comfly.org/v1/videos',
    bodyFormat: 'multipart',
    body: {
      model: 'MiniMax-H3',
      seconds: '8',
      resolution: '2k',
      aspect_ratio: '9:16',
      imageUrls: ['https://files.example/image.png'],
      videoUrls: ['https://files.example/video.mp4'],
      audioUrls: ['https://files.example/audio.mp3'],
    },
  });
  expect(
    buildGenerationStatusRequest({
      provider: 'unified',
      kind: 'video',
      baseUrl: 'https://ai.comfly.org',
      model: 'MiniMax-H3',
      taskId: 'task/h3',
    }),
  ).toMatchObject({
    provider: 'unified',
    method: 'GET',
    url: 'https://ai.comfly.org/v1/videos/task%2Fh3',
  });

  const minimax = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://api.minimax.chat',
    model: 'MiniMax-Hailuo-2.3',
  });
  expect(minimax).toMatchObject({
    provider: 'minimax',
    url: 'https://api.minimax.chat/minimax/v1/video_generation',
    body: {
      model: 'MiniMax-Hailuo-2.3',
      resolution: '1080P',
      duration: 6,
      first_frame_image: 'data:image/png;base64,cG5n',
    },
  });
  expect(
    buildGenerationStatusRequest({
      baseUrl: 'https://api.minimax.chat',
      kind: 'video',
      model: 'MiniMax-Hailuo-2.3',
      taskId: 'mini-max',
    }).url,
  ).toBe(
    'https://api.minimax.chat/minimax/v1/query/video_generation?task_id=mini-max',
  );

  expect(
    buildGenerationCreateRequest({
      ...common,
      baseUrl: 'https://kwjm.com',
      model: 'kw-video-v2.5',
    }),
  ).toMatchObject({
    provider: 'kwjm',
    url: 'https://kwjm.com/api/v3/contents/generations/tasks',
  });

  const runningHub = buildGenerationCreateRequest({
    ...common,
    baseUrl: 'https://www.runninghub.ai',
    model: 'MiniMax-H3',
  });
  expect(runningHub).toMatchObject({
    provider: 'runninghub',
    method: 'POST',
    url: 'https://www.runninghub.ai/openapi/v2/minimax/hailuo-h3/multimodal-to-video',
    body: {
      prompt: 'A precise camera move',
      imageUrls: ['data:image/png;base64,cG5n'],
      resolution: '2K',
      duration: '6',
    },
  });
  expect(
    buildGenerationStatusRequest({
      baseUrl: 'https://www.runninghub.cn',
      kind: 'video',
      model: 'MiniMax-H3',
      taskId: 'rh-task',
    }),
  ).toMatchObject({
    provider: 'runninghub',
    method: 'POST',
    url: 'https://www.runninghub.cn/openapi/v2/query',
    body: { taskId: 'rh-task' },
  });

  const runningHubSeedance = buildGenerationCreateRequest({
    kind: 'video',
    prompt: 'Blend the references into one continuous shot',
    baseUrl: 'https://www.runninghub.cn',
    model: 'seedance-2.5',
    images: ['https://files.example/reference.png'],
    videos: ['https://files.example/reference.mp4'],
    audios: ['https://files.example/reference.mp3'],
    duration: 8,
    ratio: '21:9',
    resolution: '2K',
    parameters: {
      rhSeedance25Settings: {
        generateAudio: true,
        returnLastFrame: true,
        bitrateMode: 'high',
        seed: 42,
        outputFormat: 'mov',
      },
    },
  });
  expect(runningHubSeedance).toMatchObject({
    provider: 'runninghub',
    method: 'POST',
    url: 'https://www.runninghub.cn/openapi/v2/bytedance/seedance-2.5-token/multimodal-video',
    body: {
      prompt: 'Blend the references into one continuous shot',
      resolution: '2k',
      duration: '8',
      generateAudio: true,
      ratio: '21:9',
      returnLastFrame: true,
      bitrateMode: 'high',
      seed: 42,
      outputFormat: 'mov',
      imageUrls: ['https://files.example/reference.png'],
      videoUrls: ['https://files.example/reference.mp4'],
      audioUrls: ['https://files.example/reference.mp3'],
      realPersonMode: true,
      conversionSlots: ['all'],
    },
  });
  const runningHubH3Frames = buildGenerationCreateRequest({
    kind: 'video',
    prompt: 'Move smoothly between the two frames',
    baseUrl: 'https://www.runninghub.ai',
    model: 'MiniMax-H3',
    images: [
      'https://files.example/first.png',
      'https://files.example/last.png',
    ],
    duration: 8,
    ratio: '16:9',
    resolution: '2K',
    parameters: {
      miniMaxH3FramesMode: true,
    },
  });
  expect(runningHubH3Frames).toMatchObject({
    provider: 'runninghub',
    url: 'https://www.runninghub.ai/openapi/v2/minimax/hailuo-h3/image-to-video',
    body: {
      prompt: 'Move smoothly between the two frames',
      firstFrameUrl: 'https://files.example/first.png',
      lastFrameUrl: 'https://files.example/last.png',
      resolution: '2K',
      duration: '8',
    },
  });
});

test('normalizes provider task IDs, statuses, output URLs, and errors', () => {
  expect(generationProviderCapabilities('bytedance')).toMatchObject({
    supportsRemoteCancellation: true,
    maxImages: 10,
  });
  expect(generationProviderCapabilities('runninghub')).toMatchObject({
    supportsRemoteCancellation: false,
    maxImages: 30,
    maxVideos: 10,
    maxAudios: 10,
  });
  expect(generationProviderCapabilities('apimart')).toMatchObject({
    supportsRemoteCancellation: false,
    maxImages: 9,
    maxVideos: 3,
    maxAudios: 3,
  });
  expect(
    extractGenerationTaskId({
      data: { task_id: 'provider-task' },
    }),
  ).toBe('provider-task');
  expect(
    extractGenerationOutputUrl({
      data: {
        result: {
          videos: [{ video_url: 'https://files.example/video.mp4' }],
        },
      },
    }),
  ).toBe('https://files.example/video.mp4');
  expect(
    extractGenerationOutputUrl({
      data: {
        status: 'succeeded',
        content: {
          file_url: 'https://files.example/bytedance-output.mp4',
        },
      },
    }),
  ).toBe('https://files.example/bytedance-output.mp4');
  expect(
    extractGenerationOutputUrl({
      status: 'SUCCESS',
      results: [{ url: 'https://files.example/runninghub-output.mp4' }],
    }),
  ).toBe('https://files.example/runninghub-output.mp4');
  expect(
    extractGenerationOutputUrl({
      status: 'SUCCESS',
      results: [
        {
          url: 'https://files.example/last-frame.png',
          outputType: 'png',
        },
        {
          url: 'https://files.example/final-video.mov',
          outputType: 'mov',
        },
      ],
    }),
  ).toBe('https://files.example/final-video.mov');
  expect(
    normalizeGenerationProviderStatusPayload({
      data: { status: 'SUCCEEDED' },
    }),
  ).toMatchObject({ status: 'succeeded' });
  expect(
    normalizeGenerationProviderStatusPayload({
      status: 'queued',
    }),
  ).toMatchObject({ status: 'queued' });
  expect(
    normalizeGenerationProviderStatusPayload({
      data: {
        status: 'failed',
        error: { message: 'quota exhausted' },
      },
    }),
  ).toMatchObject({
    status: 'failed',
    error: 'quota exhausted',
  });
  expect(generationProviderPollingPolicy('kwjm')).toEqual({
    intervalMs: 5_000,
    maxAttempts: 720,
    transientFailureLimit: 12,
  });
  expect(generationProviderPollingPolicy('bytedance')).toEqual({
    intervalMs: 5_000,
    maxAttempts: 720,
    transientFailureLimit: 3,
  });
  expect(
    normalizeGenerationProviderStatusPayload({ status: 'mystery' }),
  ).toMatchObject({ status: 'running' });
  expect(() =>
    normalizeGenerationProviderStatusPayload(
      { status: 'mystery' },
      { provider: 'kwjm' },
    ),
  ).toThrow('开物基模返回未知任务状态：mystery');
  expect(() =>
    normalizeGenerationProviderStatusPayload(
      {
        content: {
          video_url: 'https://files.example/kwjm-video.mp4',
        },
      },
      { provider: 'kwjm' },
    ),
  ).toThrow('开物基模返回未知任务状态：空');
});

test('cancels a ByteDance task remotely and rejects unsupported providers', async ({
  page,
}) => {
  const calls: Array<{ method: string; path: string }> = [];
  const server = createServer(async (request, response) => {
    calls.push({
      method: request.method ?? '',
      path: request.url ?? '',
    });
    for await (const _chunk of request) {
      // Consume the request before the cancellation response.
    }
    if (
      request.method === 'DELETE' &&
      request.url ===
        '/api/v3/contents/generations/tasks/cancel-task-1'
    ) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ id: 'cancel-task-1' }));
      return;
    }
    response.writeHead(404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const cancelled = await page.request.post('/api/generation/task', {
      data: {
        action: 'cancel',
        provider: 'bytedance',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'doubao-seedance-2-0-260128',
        taskId: 'cancel-task-1',
      },
    });
    expect(cancelled.status()).toBe(200);
    await expect(cancelled.json()).resolves.toMatchObject({
      taskId: 'cancel-task-1',
      provider: 'bytedance',
      cancelled: true,
    });
    expect(calls).toEqual([
      {
        method: 'DELETE',
        path: '/api/v3/contents/generations/tasks/cancel-task-1',
      },
    ]);

    const unsupported = await page.request.post('/api/generation/task', {
      data: {
        action: 'cancel',
        provider: 'apimart',
        kind: 'video',
        baseUrl: 'https://apimart.ai',
        apiKey: 'provider-key',
        model: 'doubao-seedance-2.5',
        taskId: 'unsupported',
      },
    });
    expect(unsupported.status()).toBe(501);
    await expect(unsupported.json()).resolves.toMatchObject({
      error:
        'The selected provider does not expose a verified remote cancellation endpoint',
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('rejects unknown KWJM task status at the provider API boundary', async ({
  page,
}) => {
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) {
      // Consume the polling request before returning the invalid status.
    }
    if (
      request.method === 'GET' &&
      request.url ===
        '/api/v3/contents/generations/tasks/unknown-status-task'
    ) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ status: 'mystery' }));
      return;
    }
    response.writeHead(404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock KWJM server failed to start');
    }
    const response = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'kwjm',
        kind: 'video',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'provider-key',
        model: 'kw-video-v2',
        taskId: 'unknown-status-task',
      },
    });
    expect(response.status()).toBe(502);
    await expect(response.json()).resolves.toMatchObject({
      error: '开物基模返回未知任务状态：mystery',
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('creates and recovers an APIMart-compatible video task through the API route', async ({
  page,
}) => {
  const calls: Array<{ path: string; body?: Record<string, unknown> }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      path: request.url ?? '',
      ...(raw
        ? { body: JSON.parse(raw) as Record<string, unknown> }
        : {}),
    });
    response.setHeader('content-type', 'application/json');
    if (request.url === '/v1/videos/generations') {
      response.end(JSON.stringify({ data: { task_id: 'apimart-task-1' } }));
      return;
    }
    if (request.url === '/v1/tasks/apimart-task-1?language=zh') {
      response.end(
        JSON.stringify({
          data: {
            status: 'succeeded',
            result: {
              videos: [{ url: 'https://files.example/apimart-output.mp4' }],
            },
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'apimart',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'doubao-seedance-2.5',
        prompt: 'Create an APIMart video',
        images: ['https://files.example/frame.png'],
        videos: ['https://files.example/reference.mp4'],
        audios: ['https://files.example/reference.mp3'],
        duration: 8,
        ratio: '9:16',
        resolution: '720P',
        parameters: {
          rhSeedance25Settings: {
            generateAudio: false,
            returnLastFrame: true,
            outputFormat: 'mov',
            seed: 99,
          },
        },
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'apimart-task-1',
      provider: 'apimart',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'apimart',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'doubao-seedance-2.5',
        taskId: 'apimart-task-1',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      provider: 'apimart',
      status: 'succeeded',
      fileUrl: 'https://files.example/apimart-output.mp4',
    });
    expect(calls.map((call) => call.path)).toEqual([
      '/v1/videos/generations',
      '/v1/tasks/apimart-task-1?language=zh',
    ]);
    expect(calls[0].body).toMatchObject({
      model: 'doubao-seedance-2.5',
      prompt: 'Create an APIMart video',
      duration: 8,
      aspect_ratio: '9:16',
      resolution: '720p',
      image_urls: ['https://files.example/frame.png'],
      video_urls: ['https://files.example/reference.mp4'],
      audio_urls: ['https://files.example/reference.mp3'],
      generate_audio: false,
      return_last_frame: true,
      output_format: 'mov',
      seed: 99,
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('creates and recovers a unified v2 video task through the API route', async ({
  page,
}) => {
  const calls: Array<{ path: string; body?: Record<string, unknown> }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      path: request.url ?? '',
      ...(raw ? { body: JSON.parse(raw) as Record<string, unknown> } : {}),
    });
    response.setHeader('content-type', 'application/json');
    if (request.url === '/v2/videos/generations') {
      response.end(JSON.stringify({ task_id: 'unified-task-1' }));
      return;
    }
    if (request.url === '/v2/videos/generations/unified-task-1') {
      response.end(
        JSON.stringify({
          status: 'completed',
          data: {
            output: 'https://files.example/unified-output.mp4',
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'unified',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'grok-video-3',
        prompt: 'Create a unified provider video',
        images: ['data:image/png;base64,cG5n'],
        duration: 10,
        ratio: '16:9',
        resolution: '720P',
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'unified-task-1',
      provider: 'unified',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'unified',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'grok-video-3',
        taskId: 'unified-task-1',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      provider: 'unified',
      status: 'succeeded',
      fileUrl: 'https://files.example/unified-output.mp4',
    });
    expect(calls[0].body).toMatchObject({
      model: 'grok-video-3',
      prompt: 'Create a unified provider video',
      ratio: '16:9',
      resolution: '720P',
      duration: 10,
      images: ['data:image/png;base64,cG5n'],
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('submits and recovers the multipart MiniMax H3 gateway contract', async ({
  page,
}) => {
  const calls: Array<{
    method: string;
    path: string;
    contentType: string;
    raw: string;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      method: request.method ?? '',
      path: request.url ?? '',
      contentType: String(request.headers['content-type'] ?? ''),
      raw,
    });
    response.setHeader('content-type', 'application/json');
    if (request.method === 'POST' && request.url === '/v1/videos') {
      response.end(JSON.stringify({ task_id: 'h3-gateway-task' }));
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/v1/videos/h3-gateway-task'
    ) {
      response.end(
        JSON.stringify({
          data: {
            status: 'SUCCEEDED',
            resultUrl: 'https://files.example/h3-output.mp4',
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'unified',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'MiniMax-H3',
        prompt: 'Create a multishot H3 product film',
        images: [
          'https://files.example/h3-one.png',
          'https://files.example/h3-two.png',
        ],
        videos: ['https://files.example/h3-reference.mp4'],
        audios: ['https://files.example/h3-reference.mp3'],
        duration: 6,
        ratio: 'Auto',
        resolution: '768P',
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'h3-gateway-task',
      provider: 'unified',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'unified',
        kind: 'video',
        baseUrl,
        apiKey: 'provider-key',
        model: 'MiniMax-H3',
        taskId: 'h3-gateway-task',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      provider: 'unified',
      status: 'succeeded',
      fileUrl: 'https://files.example/h3-output.mp4',
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /v1/videos',
      'GET /v1/videos/h3-gateway-task',
    ]);
    expect(calls[0].contentType).toContain('multipart/form-data');
    expect(calls[0].raw).toContain('name="model"');
    expect(calls[0].raw).toContain('MiniMax-H3');
    expect(calls[0].raw).toContain('name="seconds"');
    expect(calls[0].raw).toContain('name="resolution"');
    expect(calls[0].raw).toContain('2k');
    expect(calls[0].raw.match(/name="imageUrls"/g)).toHaveLength(2);
    expect(calls[0].raw).toContain('https://files.example/h3-reference.mp4');
    expect(calls[0].raw).toContain('https://files.example/h3-reference.mp3');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('runs a RunningHUB Veo Lite frame task through the API route', async ({
  page,
}) => {
  const calls: Array<{
    method: string;
    path: string;
    body?: Record<string, unknown>;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      method: request.method ?? '',
      path: request.url ?? '',
      ...(raw ? { body: JSON.parse(raw) as Record<string, unknown> } : {}),
    });
    response.setHeader('content-type', 'application/json');
    if (
      request.method === 'POST' &&
      request.url ===
        '/openapi/v2/rhart-video-v3.1-lite-official/start-end-to-video'
    ) {
      response.end(JSON.stringify({ data: { taskId: 'rh-veo-task' } }));
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/query'
    ) {
      response.end(
        JSON.stringify({
          status: 'SUCCESS',
          results: [{ url: 'https://files.example/rh-veo-output.mp4' }],
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runninghub-key',
        model: 'veo3.1-lite',
        prompt: 'Animate the two product frames',
        images: [
          'https://files.example/veo-first.png',
          'https://files.example/veo-last.png',
        ],
        duration: 8,
        ratio: '16:9',
        resolution: '1080P',
        parameters: {
          videoProviderSettings: {
            rhChannel: 'official-ultra',
            veoFramesMode: true,
            negativePrompt: 'flicker, warped labels',
            seed: 17,
          },
        },
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'rh-veo-task',
      provider: 'runninghub',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runninghub-key',
        model: 'veo3.1-lite',
        taskId: 'rh-veo-task',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      provider: 'runninghub',
      status: 'succeeded',
      fileUrl: 'https://files.example/rh-veo-output.mp4',
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /openapi/v2/rhart-video-v3.1-lite-official/start-end-to-video',
      'POST /openapi/v2/query',
    ]);
    expect(calls[0].body).toMatchObject({
      firstImageUrl: 'https://files.example/veo-first.png',
      lastImageUrl: 'https://files.example/veo-last.png',
      negativePrompt: 'flicker, warped labels',
      seed: 17,
      resolution: '1080p',
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('creates and recovers a RunningHUB Grok video task with POST polling', async ({
  page,
}) => {
  const calls: Array<{
    method: string;
    path: string;
    body?: Record<string, unknown>;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      method: request.method ?? '',
      path: request.url ?? '',
      ...(raw ? { body: JSON.parse(raw) as Record<string, unknown> } : {}),
    });
    response.setHeader('content-type', 'application/json');
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/rhart-video-g/image-to-video'
    ) {
      response.end(JSON.stringify({ data: { taskId: 'rh-video-task' } }));
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/query'
    ) {
      response.end(
        JSON.stringify({
          status: 'SUCCESS',
          results: [{ url: 'https://files.example/rh-output.mp4' }],
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runner-key',
        model: 'grok-video-3',
        prompt: 'Create a RunningHUB video',
        images: ['https://files.example/frame.png'],
        duration: 6,
        ratio: '16:9',
        resolution: '720P',
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'rh-video-task',
      provider: 'runninghub',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runner-key',
        model: 'grok-video-3',
        taskId: 'rh-video-task',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      provider: 'runninghub',
      status: 'succeeded',
      fileUrl: 'https://files.example/rh-output.mp4',
    });
    expect(calls).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/openapi/v2/rhart-video-g/image-to-video',
      }),
      expect.objectContaining({
        method: 'POST',
        path: '/openapi/v2/query',
        body: { taskId: 'rh-video-task' },
      }),
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('submits and recovers the RunningHUB Seedance 2.5 multimodal contract', async ({
  page,
}) => {
  const calls: Array<{ path: string; body?: Record<string, unknown> }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    calls.push({
      path: request.url ?? '',
      ...(raw ? { body: JSON.parse(raw) as Record<string, unknown> } : {}),
    });
    response.setHeader('content-type', 'application/json');
    if (
      request.url ===
      '/openapi/v2/bytedance/seedance-2.5-token/multimodal-video'
    ) {
      response.end(JSON.stringify({ taskId: 'seedance-25-task' }));
      return;
    }
    if (request.url === '/openapi/v2/query') {
      response.end(
        JSON.stringify({
          status: 'SUCCESS',
          results: [
            {
              url: 'https://files.example/seedance-last-frame.png',
              outputType: 'png',
            },
            {
              url: 'https://files.example/seedance-result.mov',
              outputType: 'mov',
            },
          ],
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock RunningHUB server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const created = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runner-key',
        model: 'seedance-2.5',
        prompt: 'Use every reference coherently',
        images: ['https://files.example/frame.png'],
        videos: ['https://files.example/motion.mp4'],
        audios: ['https://files.example/music.mp3'],
        duration: 9,
        ratio: '16:9',
        resolution: '1080P',
        parameters: {
          rhSeedance25Settings: {
            generateAudio: true,
            returnLastFrame: true,
            outputFormat: 'mov',
          },
        },
      },
    });
    expect(created.status()).toBe(200);
    await expect(created.json()).resolves.toMatchObject({
      taskId: 'seedance-25-task',
      provider: 'runninghub',
    });
    const status = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        provider: 'runninghub',
        kind: 'video',
        baseUrl,
        apiKey: 'runner-key',
        model: 'seedance-2.5',
        taskId: 'seedance-25-task',
      },
    });
    expect(status.status()).toBe(200);
    await expect(status.json()).resolves.toMatchObject({
      status: 'succeeded',
      fileUrl: 'https://files.example/seedance-result.mov',
    });
    expect(calls[0]).toMatchObject({
      path: '/openapi/v2/bytedance/seedance-2.5-token/multimodal-video',
      body: {
        prompt: 'Use every reference coherently',
        resolution: '1080p',
        duration: '9',
        generateAudio: true,
        ratio: '16:9',
        returnLastFrame: true,
        outputFormat: 'mov',
        imageUrls: ['https://files.example/frame.png'],
        videoUrls: ['https://files.example/motion.mp4'],
        audioUrls: ['https://files.example/music.mp3'],
      },
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('uploads Canvas media through the RunningHUB binary endpoint', async ({
  page,
}) => {
  let uploadBytes = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    uploadBytes = Buffer.concat(chunks).byteLength;
    const address = server.address();
    if (!address || typeof address === 'string') {
      response.writeHead(500);
      response.end();
      return;
    }
    response.setHeader('content-type', 'application/json');
    if (request.url === '/openapi/v2/media/upload/binary') {
      response.end(
        JSON.stringify({
          data: {
            download_url: `http://127.0.0.1:${address.port}/uploaded-frame.png`,
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock RunningHUB server failed to start');
    }
    const response = await page.request.post('/api/media/runninghub', {
      data: {
        sourceUrl: `data:image/png;base64,${Buffer.from(
          'runninghub-frame',
        ).toString('base64')}`,
        kind: 'image',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'runner-key',
        fileName: 'canvas-frame',
      },
    });
    expect(response.status()).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      upload: {
        url: `http://127.0.0.1:${address.port}/uploaded-frame.png`,
      },
    });
    expect(uploadBytes).toBeGreaterThan(0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
