import { expect, test } from '@playwright/test';
import type { ModelConfig } from '@/lib/catalog';
import {
  imageResolutionOptions,
  normalizeGenerationSelection,
  videoDurationOptions,
  videoResolutionOptions,
} from '@/features/canvas/generation-capabilities';
import {
  audioProviderCapability,
  normalizeAudioGenerationCapabilities,
} from '@/features/canvas/audio-generation-capabilities';
import {
  threeDFormatOptions,
  threeDMeshOptions,
  threeDProviderCapability,
} from '@/features/canvas/three-d-generation-capabilities';
import {
  videoReferenceCapabilities,
  videoReferenceLimitError,
} from '@/features/canvas/video-reference-capabilities';

function model(patch: Partial<ModelConfig>): ModelConfig {
  return {
    id: 'model',
    provider: 'Provider',
    displayName: 'Model',
    modelName: 'model',
    type: 'Image',
    ...patch,
  };
}

test('derives image resolution capabilities and normalizes stale values', () => {
  const fallback = model({});
  const constrained = model({
    displayName: 'Seedream 5.0 Pro',
    resolutions: ['1K', '2K'],
  });
  const explicitAuto = model({
    displayName: 'Qwen Image',
    resolutions: ['Auto', '1K', '2K'],
  });

  expect(imageResolutionOptions(fallback)).toEqual([
    'Auto',
    '1K',
    '2K',
    '4K',
  ]);
  expect(imageResolutionOptions(constrained)).toEqual(['Auto', '1K', '2K']);
  expect(imageResolutionOptions(explicitAuto)).toEqual([
    'Auto',
    '1K',
    '2K',
  ]);
  expect(
    normalizeGenerationSelection(
      '4K',
      imageResolutionOptions(constrained),
      'Auto',
    ),
  ).toBe('Auto');
  expect(
    normalizeGenerationSelection(
      '2K',
      imageResolutionOptions(constrained),
      'Auto',
    ),
  ).toBe('2K');
});

test('derives video capability options and applies the first supported fallback', () => {
  const veoFast = model({
    displayName: 'Google Veo 3.1 Fast',
    type: 'Video',
    durations: ['8s'],
    resolutions: ['720P', '1080P'],
  });
  expect(videoDurationOptions(veoFast)).toEqual(['8s']);
  expect(videoResolutionOptions(veoFast)).toEqual(['720P', '1080P']);
  expect(
    normalizeGenerationSelection(
      '7s',
      videoDurationOptions(veoFast),
      '5s',
    ),
  ).toBe('8s');
  expect(
    normalizeGenerationSelection('4K', videoResolutionOptions(veoFast)),
  ).toBe('720P');
});

test('normalizes provider-specific audio controls', () => {
  const minimax = model({
    displayName: 'MiniMax Speech',
    provider: 'MiniMax TTS',
    modelName: 'speech-2.8-hd',
    type: 'Audio',
  });
  expect(audioProviderCapability(minimax)).toBe('minimax');
  expect(
    normalizeAudioGenerationCapabilities(minimax, {
      voice: 'unsupported',
      audioProviderVersion: '9',
      audioQuality: 'LOW',
      audioEmotion: 'unknown',
    }),
  ).toMatchObject({
    voice: 'male-qn-qingse',
    audioProviderVersion: '2.8',
    audioQuality: 'HD',
    audioEmotion: '默认',
  });
});

test('derives 3D provider capability controls', () => {
  const seed = model({
    displayName: 'Seed 3D 2.0',
    provider: 'Volcengine Seed 3D',
    type: '3D',
  });
  const hyper = model({
    displayName: 'Hyper3d Gen2',
    provider: '影眸科技',
    type: '3D',
  });
  const tripo = model({
    displayName: 'Tripo H3.1',
    provider: 'Tripo',
    type: '3D',
  });
  expect(threeDProviderCapability(seed)).toBe('seed3d');
  expect(threeDFormatOptions('seed3d')).toEqual(['glb', 'gltf']);
  expect(threeDMeshOptions('seed3d')).toHaveLength(3);
  expect(threeDProviderCapability(hyper)).toBe('hyper3d');
  expect(threeDFormatOptions('hyper3d')).toEqual(['glb']);
  expect(threeDProviderCapability(tripo)).toBe('tripo');
  expect(threeDFormatOptions('tripo')).toEqual([]);
  expect(threeDMeshOptions('tripo')).toEqual([]);
});

test('derives model-specific video reference media limits', () => {
  expect(videoReferenceCapabilities({ model: 'Seedance 2.5' })).toEqual({
    image: 30,
    video: 10,
    audio: 10,
  });
  expect(
    videoReferenceCapabilities({
      model: 'Seedance 2.5',
      framesMode: true,
    }),
  ).toEqual({ image: 2, video: 0, audio: 0 });
  expect(videoReferenceCapabilities({ model: 'MiniMax-H3' })).toEqual({
    image: 9,
    video: 3,
    audio: 3,
  });
  expect(
    videoReferenceCapabilities({
      model: 'veo3.1-pro',
      multiReference: true,
    }),
  ).toEqual({ image: 3, video: 0, audio: 0 });
  expect(
    videoReferenceCapabilities({ model: 'kling-v3-omni' }),
  ).toEqual({ image: 7, video: 1, audio: 0 });
  expect(
    videoReferenceCapabilities({
      model: 'kling-video-o3',
      klingMode: '4k',
    }),
  ).toEqual({ image: 2, video: 0, audio: 0 });
  expect(
    videoReferenceCapabilities({
      model: 'kling-video-o3',
      klingMode: '4k',
      klingReferenceMode: true,
    }),
  ).toEqual({ image: 7, video: 1, audio: 0 });
  expect(
    videoReferenceLimitError({
      capabilities: { image: 2, video: 0, audio: 0 },
      counts: { image: 1, audio: 1 },
    }),
  ).toBe('当前视频模型不支持音频参考');
  expect(
    videoReferenceLimitError({
      capabilities: { image: 2, video: 0, audio: 0 },
      counts: { image: 3 },
    }),
  ).toBe('当前视频模型最多支持 2 个图片参考');
});
