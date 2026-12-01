export type VideoReferenceKind = 'image' | 'video' | 'audio';

export type VideoReferenceCapabilities = Record<VideoReferenceKind, number>;

const labels: Record<VideoReferenceKind, string> = {
  image: '图片',
  video: '视频',
  audio: '音频',
};

export function videoReferenceCapabilities(input: {
  model: string;
  framesMode?: boolean;
  multiReference?: boolean;
  klingMode?: 'std' | 'pro' | '4k';
  klingReferenceMode?: boolean;
  motionTransferMode?: boolean;
}): VideoReferenceCapabilities {
  const model = String(input.model || '').toLowerCase();
  const framesMode = input.framesMode === true;
  if (framesMode) {
    if (
      /seedance|minimax[-_.\s]*h3|hailuo[-_.\s]*h3|veo/.test(model)
    ) {
      return { image: 2, video: 0, audio: 0 };
    }
  }
  if (/seedance[-_.\s]*2[-_.\s]*5/.test(model)) {
    return { image: 30, video: 10, audio: 10 };
  }
  if (/seedance/.test(model)) {
    return { image: 9, video: 3, audio: 3 };
  }
  if (/minimax[-_.\s]*h3|hailuo[-_.\s]*h3/.test(model)) {
    return { image: 9, video: 3, audio: 3 };
  }
  if (/veo/.test(model)) {
    return {
      image: input.multiReference ? 3 : 2,
      video: 0,
      audio: 0,
    };
  }
  if (/sora/.test(model)) {
    return { image: 4, video: 0, audio: 0 };
  }
  if (/kling/.test(model)) {
    if (/kling[-_.\s]*v2[-_.\s]*6/.test(model) && input.motionTransferMode) {
      return { image: 1, video: 1, audio: 0 };
    }
    if (/omni/.test(model)) return { image: 7, video: 1, audio: 0 };
    if (/(?:o3|video[-_.\s]*o3)/.test(model)) {
      return input.klingMode === '4k' && input.klingReferenceMode === true
        ? { image: 7, video: 1, audio: 0 }
        : { image: 2, video: 0, audio: 0 };
    }
    if (/turbo/.test(model)) return { image: 1, video: 0, audio: 0 };
    return { image: 2, video: 0, audio: 0 };
  }
  if (/grok/.test(model)) {
    return { image: 7, video: 1, audio: 0 };
  }
  if (/wan/.test(model)) {
    return { image: 10, video: 0, audio: 0 };
  }
  return { image: 9, video: 3, audio: 3 };
}

export function videoReferenceLimitError(input: {
  capabilities: VideoReferenceCapabilities;
  counts: Partial<VideoReferenceCapabilities>;
}) {
  for (const kind of ['image', 'video', 'audio'] as const) {
    const count = input.counts[kind] ?? 0;
    const limit = input.capabilities[kind];
    if (limit === 0 && count > 0) {
      return `当前视频模型不支持${labels[kind]}参考`;
    }
    if (count > limit) {
      return `当前视频模型最多支持 ${limit} 个${labels[kind]}参考`;
    }
  }
  return null;
}
