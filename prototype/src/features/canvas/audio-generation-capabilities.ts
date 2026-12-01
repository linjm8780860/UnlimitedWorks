import type { ModelConfig } from '@/lib/catalog';
import type { CanvasNode } from '@/lib/types';

export type AudioProviderCapability =
  | 'suno'
  | 'minimax'
  | 'doubao'
  | 'mimo'
  | 'separation'
  | 'generic';

export function audioProviderCapability(
  model?: ModelConfig,
): AudioProviderCapability {
  const identity = `${model?.provider ?? ''} ${model?.modelName ?? ''}`;
  if (/suno/i.test(identity)) return 'suno';
  if (/minimax|speech-\d/i.test(identity)) return 'minimax';
  if (/doubao|seed-audio|volcengine/i.test(identity)) return 'doubao';
  if (/mimo|xiaomi/i.test(identity)) return 'mimo';
  if (/separation|extract-vocal|extract-background/i.test(identity)) {
    return 'separation';
  }
  return 'generic';
}

export const minimaxAudioOptions = {
  versions: ['2.8'],
  qualities: ['HD', 'Standard'],
  emotions: ['默认', '开心', '悲伤', '愤怒', '中性'],
  voices: [
    ['male-qn-qingse', '青涩青年'],
    ['female-shaonv', '少女音色'],
    ['presenter_male', '男主持'],
    ['presenter_female', '女主持'],
    ['English_expressive_narrator', 'English Narrator'],
    ['English_Graceful_Lady', 'English Grace'],
  ] as const,
};

export const mimoStyleOptions = [
  'MiMo-默认',
  '基础情绪',
  '温柔',
  '高冷',
  '活泼',
  '严肃',
  '磁性',
  '清亮',
  '空灵',
  '夹子音',
  '御姐音',
  '正太音',
  '大叔音',
  '东北话',
  '四川话',
  '河南话',
  '粤语',
  '唱歌',
];

export function normalizeAudioGenerationCapabilities(
  model: ModelConfig | undefined,
  generation: CanvasNode['generation'],
): CanvasNode['generation'] {
  const capability = audioProviderCapability(model);
  if (capability === 'minimax') {
    const voiceIds: string[] = minimaxAudioOptions.voices.map(([id]) => id);
    return {
      ...generation,
      audioProviderVersion:
        generation?.audioProviderVersion &&
        minimaxAudioOptions.versions.includes(
          generation.audioProviderVersion,
        )
          ? generation.audioProviderVersion
          : minimaxAudioOptions.versions[0],
      audioQuality:
        generation?.audioQuality &&
        minimaxAudioOptions.qualities.includes(generation.audioQuality)
          ? generation.audioQuality
          : minimaxAudioOptions.qualities[0],
      audioEmotion:
        generation?.audioEmotion &&
        minimaxAudioOptions.emotions.includes(generation.audioEmotion)
          ? generation.audioEmotion
          : minimaxAudioOptions.emotions[0],
      voice:
        generation?.voice && voiceIds.includes(generation.voice)
          ? generation.voice
          : voiceIds[0],
    };
  }
  if (capability === 'doubao') {
    return {
      ...generation,
      voice: generation?.voice || '默认',
    };
  }
  if (capability === 'mimo') {
    return {
      ...generation,
      voice: generation?.voice || 'MiMo-默认',
      audioStylePreset:
        generation?.audioStylePreset &&
        mimoStyleOptions.includes(generation.audioStylePreset)
          ? generation.audioStylePreset
          : mimoStyleOptions[0],
    };
  }
  return generation;
}
